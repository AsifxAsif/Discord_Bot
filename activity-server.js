const fs = require('fs');
const path = require('path');
const {
	WebSocketServer
} = require('ws');
const {
	GAMES
} = require('./games/catalog');
const ROOT = __dirname;
const DIST = path.join(ROOT, 'activity', 'dist');
const MAX_MESSAGE_BYTES = 4096;
const MIME = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.webp': 'image/webp',
	'.ico': 'image/x-icon',
	'.wasm': 'application/wasm',
};
async function getDiscordUser(token) {
	const r = await fetch('https://discord.com/api/users/@me', {
		headers: {
			Authorization: `Bearer ${token}`
		},
	});
	if (!r.ok) throw new Error('Discord authentication failed. Relaunch the Activity.');
	return r.json();
}
async function isGuildAdmin(userId, guildId) {
	if (!guildId) throw new Error('Missing guildId.');
	// Owner / error-admin bypass (no guild lookup needed)
	if (
		(process.env.OWNER_USER_ID && process.env.OWNER_USER_ID === userId) || (process.env.ERRORADMINUSERID && process.env.ERRORADMINUSERID === userId)) {
		return true;
	}
	const r = await fetch(`https://discord.com/api/v10/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(userId)}`, {
		headers: {
			Authorization: `Bot ${process.env.DISCORDTOKEN}`
		}
	});
	if (!r.ok) throw new Error('Not in guild.');
	const member = await r.json();
	const perms = BigInt(member.permissions || '0');
	const ADMIN = BigInt(8);
	const MANAGE_GUILD = BigInt(32);
	return (perms & ADMIN) !== BigInt(0) || (perms & MANAGE_GUILD) !== BigInt(0);
}
async function exchangeCode(code) {
	const id = process.env.CLIENTID;
	const secret = process.env.DISCORD_CLIENT_SECRET;
	if (!id || !secret) throw new Error('Missing CLIENTID or DISCORD_CLIENT_SECRET in .env.');
	const body = new URLSearchParams({
		client_id: id,
		client_secret: secret,
		grant_type: 'authorization_code',
		code,
	});
	const r = await fetch('https://discord.com/api/oauth2/token', {
		method: 'POST',
		headers: {
			'Content-Type': 'application/x-www-form-urlencoded'
		},
		body,
	});
	const d = await r.json().catch(() => ({}));
	if (!r.ok || !d.access_token) {
		throw new Error(d.error_description || d.error || 'Could not exchange Discord authorization code.');
	}
	return d;
}

function readBody(req, limit = 10000) {
	return new Promise((resolve, reject) => {
		let raw = '';
		req.on('data', (c) => {
			raw += c;
			if (raw.length > limit) {
				req.destroy();
				reject(new Error('Payload too large.'));
			}
		});
		req.on('end', () => resolve(raw));
		req.on('error', reject);
	});
}

function json(res, status, obj) {
	res.writeHead(status, {
		'Content-Type': 'application/json',
		'Cache-Control': 'no-store',
	});
	res.end(JSON.stringify(obj));
}

function serveStatic(req, res) {
	if (!fs.existsSync(path.join(DIST, 'index.html'))) {
		res.writeHead(503, {
			'Content-Type': 'text/plain'
		});
		res.end('Activity is not built. Run npm run build.');
		return;
	}
	let pathname;
	try {
		pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
	} catch {
		res.writeHead(400);
		res.end('Bad request');
		return;
	}
	const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
	let file = path.resolve(DIST, relative);
	const distRoot = path.resolve(DIST);
	if (!file.startsWith(`${distRoot}${path.sep}`) && file !== path.join(distRoot, 'index.html')) {
		res.writeHead(403);
		res.end('Forbidden');
		return;
	}
	if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
		file = path.join(distRoot, 'index.html');
	}
	res.writeHead(200, {
		'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
		'Cache-Control': file.endsWith('index.html') ? 'no-cache' : 'public,max-age=3600',
	});
	fs.createReadStream(file).pipe(res);
}

function attachActivityServer(server) {
	// WebSocket kept for future use (lobbies, presence). No built-in games anymore.
	const wss = new WebSocketServer({
		noServer: true,
		maxPayload: MAX_MESSAGE_BYTES
	});
	wss.on('connection', (ws) => {
		ws.isAlive = true;
		ws.on('pong', () => {
			ws.isAlive = true;
		});
		ws.on('message', (raw) => {
			// echo-free; presence only. Real game logic runs on the external game's own server.
			try {
				const m = JSON.parse(raw.toString());
				if (m && m.type === 'ping') ws.send(JSON.stringify({
					type: 'pong',
					t: Date.now()
				}));
			} catch {
				/* ignore malformed */
			}
		});
	});
	const heartbeat = setInterval(() => {
		for (const ws of wss.clients) {
			if (!ws.isAlive) {
				ws.terminate();
				continue;
			}
			ws.isAlive = false;
			ws.ping();
		}
	}, 30000);
	heartbeat.unref();
	server.on('request', async (req, res) => {
		const url = new URL(req.url, 'http://localhost');
		// --- Health ---
		if (url.pathname === '/health') {
			res.writeHead(200, {
				'Content-Type': 'text/plain'
			});
			res.end('OK');
			return;
		}
		// --- Game catalog (public; no auth needed to render cards) ---
		if (url.pathname === '/api/games' && req.method === 'GET') {
			// Never leak server-only fields; catalog is safe to expose.
			return json(res, 200, {
				ok: true,
				games: GAMES
			});
		}
		// --- OAuth code exchange ---
		if (url.pathname === '/api/activity/token' && req.method === 'POST') {
			try {
				const raw = await readBody(req);
				const p = JSON.parse(raw || '{}');
				if (typeof p.code !== 'string' || p.code.length > 4096) throw new Error('Invalid authorization code.');
				const t = await exchangeCode(p.code);
				return json(res, 200, {
					access_token: t.access_token
				});
			} catch (e) {
				return json(res, 400, {
					error: e.message
				});
			}
		}
		// --- Leaderboard (legacy stats store, kept) ---
		if (url.pathname === '/api/leaderboard' && req.method === 'POST') {
			try {
				const raw = await readBody(req);
				const p = JSON.parse(raw || '{}');
				if (typeof p.accessToken !== 'string') throw new Error('Missing access token.');
				await getDiscordUser(p.accessToken);
				const stats = require('./lib/gamestats');
				const leaderboard = stats.leaderboard(20).map((u) => ({
					id: u.id,
					username: u.username || 'Unknown',
					points: u.points,
					wins: u.wins,
					losses: u.losses,
					draws: u.draws,
				}));
				return json(res, 200, {
					ok: true,
					leaderboard
				});
			} catch (e) {
				return json(res, 403, {
					ok: false,
					error: e.message
				});
			}
		}
		// --- Verify admin (used by frontend to hide/show Event Desk) ---
		if (url.pathname === '/api/event/verify' && req.method === 'POST') {
			try {
				const raw = await readBody(req);
				const p = JSON.parse(raw || '{}');
				if (typeof p.accessToken !== 'string' || typeof p.guildId !== 'string') {
					throw new Error('Missing params.');
				}
				const user = await getDiscordUser(p.accessToken);
				const isAdmin = await isGuildAdmin(user.id, p.guildId);
				return json(res, 200, {
					ok: true,
					isAdmin,
					userId: user.id,
					username: user.global_name || user.username,
				});
			} catch (e) {
				return json(res, 403, {
					ok: false,
					error: e.message
				});
			}
		}
		// --- Event list / delete / toggle (admin only) ---
		if (url.pathname === '/api/event/list' && req.method === 'POST') {
			try {
				const raw = await readBody(req);
				const p = JSON.parse(raw || '{}');
				if (typeof p.accessToken !== 'string' || typeof p.guildId !== 'string') {
					throw new Error('Missing params.');
				}
				const user = await getDiscordUser(p.accessToken);
				if (!(await isGuildAdmin(user.id, p.guildId))) throw new Error('Admin only.');
				const blogs = require('./lib/blogs');
				return json(res, 200, {
					ok: true,
					blogs: blogs.listBlogs(p.guildId)
				});
			} catch (e) {
				return json(res, 403, {
					ok: false,
					error: e.message
				});
			}
		}
		if (url.pathname === '/api/event/delete' && req.method === 'POST') {
			try {
				const raw = await readBody(req);
				const p = JSON.parse(raw || '{}');
				if (typeof p.accessToken !== 'string' || typeof p.guildId !== 'string' || typeof p.id !== 'string') {
					throw new Error('Missing params.');
				}
				const user = await getDiscordUser(p.accessToken);
				if (!(await isGuildAdmin(user.id, p.guildId))) throw new Error('Admin only.');
				const blogs = require('./lib/blogs');
				const ok = blogs.deleteBlog(p.id);
				return json(res, 200, {
					ok
				});
			} catch (e) {
				return json(res, 403, {
					ok: false,
					error: e.message
				});
			}
		}
		if (url.pathname === '/api/event/toggle' && req.method === 'POST') {
			try {
				const raw = await readBody(req);
				const p = JSON.parse(raw || '{}');
				if (typeof p.accessToken !== 'string' || typeof p.guildId !== 'string' || typeof p.id !== 'string' || typeof p.enabled !== 'boolean') {
					throw new Error('Missing params.');
				}
				const user = await getDiscordUser(p.accessToken);
				if (!(await isGuildAdmin(user.id, p.guildId))) throw new Error('Admin only.');
				const blogs = require('./lib/blogs');
				const ok = blogs.setBlogEnabled(p.id, p.enabled);
				return json(res, 200, {
					ok
				});
			} catch (e) {
				return json(res, 403, {
					ok: false,
					error: e.message
				});
			}
		}
		// --- Create event reminder (admin only) ---
		if (url.pathname === '/api/event/create' && req.method === 'POST') {
			try {
				const raw = await readBody(req);
				const p = JSON.parse(raw || '{}');
				if (typeof p.accessToken !== 'string' || typeof p.guildId !== 'string' || typeof p.name !== 'string' || typeof p.time !== 'string' || typeof p.offsets !== 'string' || typeof p.channelId !== 'string') {
					throw new Error('Missing params.');
				}
				const user = await getDiscordUser(p.accessToken);
				if (!(await isGuildAdmin(user.id, p.guildId))) throw new Error('Admin only.');
				if (!/^\d{2}:\d{2}$/.test(p.time)) throw new Error('Time must be HH:MM UTC.');
				const offsets = p.offsets.split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => Number.isInteger(n) && n > 0);
				if (!offsets.length) throw new Error('At least one valid offset is required.');
				const reminders = require('./lib/reminders');
				// Adjust the call to match your lib/reminders API.
				const created = reminders.createReminder ? reminders.createReminder({
					guildId: p.guildId,
					channelId: p.channelId,
					name: p.name,
					time: p.time,
					offsets,
					createdBy: user.id,
				}) : null;
				return json(res, 200, {
					ok: true,
					reminder: created
				});
			} catch (e) {
				return json(res, 400, {
					ok: false,
					error: e.message
				});
			}
		}
		// --- Static / SPA fallback ---
		if (req.method === 'GET') return serveStatic(req, res);
		res.writeHead(404);
		res.end('Not found');
	});
	server.on('upgrade', (req, socket, head) => {
		if (new URL(req.url, 'http://localhost').pathname !== '/ws') {
			socket.destroy();
			return;
		}
		wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
	});
	return {
		wss
	};
}
module.exports = {
	attachActivityServer
};
