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
const STARTED_AT = Date.now();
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
		}
	});
	if (!r.ok) throw new Error('Discord authentication failed. Relaunch the Activity.');
	return r.json();
}
async function isGuildAdmin(userId, guildId) {
	if (!guildId) throw new Error('Missing guildId.');
	if ((process.env.OWNER_USER_ID && process.env.OWNER_USER_ID === userId) || (process.env.ERRORADMINUSERID && process.env.ERRORADMINUSERID === userId)) return true;
	const r = await fetch(`https://discord.com/api/v10/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(userId)}`, {
		headers: {
			Authorization: `Bot ${process.env.DISCORDTOKEN}`
		}
	});
	if (!r.ok) throw new Error('Not in guild.');
	const member = await r.json();
	const perms = BigInt(member.permissions || '0');
	return (perms & BigInt(8)) !== BigInt(0) || (perms & BigInt(32)) !== BigInt(0);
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
		'Cache-Control': 'no-store'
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
	if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(distRoot, 'index.html');
	res.writeHead(200, {
		'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
		'Cache-Control': file.endsWith('index.html') ? 'no-cache' : 'public,max-age=3600',
	});
	fs.createReadStream(file).pipe(res);
}
async function requireAdmin(req) {
	const p = JSON.parse((await readBody(req)) || '{}');
	if (typeof p.accessToken !== 'string' || typeof p.guildId !== 'string') throw new Error('Missing params.');
	const user = await getDiscordUser(p.accessToken);
	if (!(await isGuildAdmin(user.id, p.guildId))) throw new Error('Admin only.');
	return {
		p,
		user
	};
}

function withCountdowns(r) {
	const reminders = require('./lib/reminders');
	let nextEventAt = null;
	try {
		const next = reminders.getNextOccurrence(r, new Date());
		if (next) nextEventAt = next.toISOString();
	} catch {}
	let nextFireAt = null;
	if (nextEventAt) {
		const eventMs = new Date(nextEventAt).getTime();
		const now = Date.now();
		const candidates = (r.offsets || []).map((o) => eventMs - o * 60 * 1000).filter((t) => t > now);
		nextFireAt = candidates.length ? new Date(Math.min(...candidates)).toISOString() : nextEventAt;
	}
	return {
		...r,
		nextEventAt,
		nextFireAt
	};
}

function attachActivityServer(server) {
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
			try {
				const m = JSON.parse(raw.toString());
				if (m && m.type === 'ping') ws.send(JSON.stringify({
					type: 'pong',
					t: Date.now()
				}));
			} catch {}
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
		if (url.pathname === '/health') {
			try {
				const reminders = require('./lib/reminders');
				const data = reminders.listReminders ? null : null;
				// Detailed health without loading per-guild reminder lists
				let count = 0;
				try {
					const all = JSON.parse(fs.readFileSync(reminders.remindersPath, 'utf8'));
					count = Array.isArray(all.reminders) ? all.reminders.length : 0;
				} catch {}
				res.writeHead(200, {
					'Content-Type': 'application/json',
					'Cache-Control': 'no-store'
				});
				res.end(JSON.stringify({
					ok: true,
					remindersPath: reminders.remindersPath,
					reminderCount: count,
					uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
				}));
			} catch (e) {
				res.writeHead(200, {
					'Content-Type': 'application/json',
					'Cache-Control': 'no-store'
				});
				res.end(JSON.stringify({
					ok: true,
					error: e.message
				}));
			}
			return;
		}
		if (url.pathname === '/api/games' && req.method === 'GET') {
			return json(res, 200, {
				ok: true,
				games: GAMES
			});
		}
		if (url.pathname === '/api/activity/token' && req.method === 'POST') {
			try {
				const p = JSON.parse((await readBody(req)) || '{}');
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
		if (url.pathname === '/api/leaderboard' && req.method === 'POST') {
			try {
				const p = JSON.parse((await readBody(req)) || '{}');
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
		if (url.pathname === '/api/event/verify' && req.method === 'POST') {
			try {
				const p = JSON.parse((await readBody(req)) || '{}');
				if (typeof p.accessToken !== 'string' || typeof p.guildId !== 'string') throw new Error('Missing params.');
				const user = await getDiscordUser(p.accessToken);
				const isAdmin = await isGuildAdmin(user.id, p.guildId);
				return json(res, 200, {
					ok: true,
					isAdmin,
					userId: user.id,
					username: user.global_name || user.username
				});
			} catch (e) {
				return json(res, 403, {
					ok: false,
					error: e.message
				});
			}
		}
		if (url.pathname === '/api/guild/channels' && req.method === 'POST') {
			try {
				const {
					p
				} = await requireAdmin(req);
				const r = await fetch(`https://discord.com/api/v10/guilds/${encodeURIComponent(p.guildId)}/channels`, {
					headers: {
						Authorization: `Bot ${process.env.DISCORDTOKEN}`
					}
				});
				if (!r.ok) throw new Error('Could not fetch channels.');
				const channels = await r.json();
				const text = channels.filter((c) => c.type === 0 || c.type === 5).map((c) => ({
					id: c.id,
					name: c.name,
					parentId: c.parent_id || null,
					position: c.position
				})).sort((a, b) => a.position - b.position);
				return json(res, 200, {
					ok: true,
					channels: text
				});
			} catch (e) {
				return json(res, 403, {
					ok: false,
					error: e.message
				});
			}
		}
		if (url.pathname === '/api/guild/roles' && req.method === 'POST') {
			try {
				const {
					p
				} = await requireAdmin(req);
				const r = await fetch(`https://discord.com/api/v10/guilds/${encodeURIComponent(p.guildId)}/roles`, {
					headers: {
						Authorization: `Bot ${process.env.DISCORDTOKEN}`
					}
				});
				if (!r.ok) throw new Error('Could not fetch roles.');
				const roles = await r.json();
				const list = roles.filter((x) => !x.managed).map((x) => ({
					id: x.id,
					name: x.name,
					position: x.position,
					color: x.color
				})).sort((a, b) => b.position - a.position);
				return json(res, 200, {
					ok: true,
					roles: list
				});
			} catch (e) {
				return json(res, 403, {
					ok: false,
					error: e.message
				});
			}
		}
		if (url.pathname === '/api/event/presets' && req.method === 'POST') {
			try {
				await requireAdmin(req);
				return json(res, 200, {
					ok: true,
					presets: require('./lib/reminders').PRESET_EVENTS
				});
			} catch (e) {
				return json(res, 403, {
					ok: false,
					error: e.message
				});
			}
		}
		if (url.pathname === '/api/event/list' && req.method === 'POST') {
			try {
				const {
					p
				} = await requireAdmin(req);
				const list = require('./lib/reminders').listReminders(p.guildId).map(withCountdowns);
				return json(res, 200, {
					ok: true,
					reminders: list
				});
			} catch (e) {
				return json(res, 403, {
					ok: false,
					error: e.message
				});
			}
		}
		if (url.pathname === '/api/event/create' && req.method === 'POST') {
			try {
				const {
					p,
					user
				} = await requireAdmin(req);
				const reminders = require('./lib/reminders');
				const name = String(p.name || '').trim();
				const channelId = String(p.channelId || '').trim();
				const time = String(p.time || '').trim();
				const type = String(p.type || 'daily');
				const note = String(p.note || '').slice(0, 1000);
				const emoji = String(p.emoji || '📅').slice(0, 8);
				const mention = typeof p.mention === 'string' && p.mention ? p.mention : '@everyone';
				const offsets = (Array.isArray(p.offsets) ? p.offsets : String(p.offsets || '').split(',')).map((n) => parseInt(n, 10)).filter((n) => Number.isInteger(n) && n >= 0);
				if (!name || !channelId || !/^\d{2}:\d{2}$/.test(time)) throw new Error('Invalid name, channel, or time.');
				if (!['once', 'daily', 'every_x_days', 'weekly', 'monthly'].includes(type)) throw new Error('Invalid schedule type.');
				if (!offsets.length) throw new Error('At least one offset is required.');
				let startDate = null;
				if (p.startDate !== undefined && p.startDate !== null && p.startDate !== '') {
					const s = String(p.startDate).trim();
					if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error('Start date must be YYYY-MM-DD.');
					startDate = s;
				}
				const [hour, minute] = time.split(':').map((n) => parseInt(n, 10));
				const opts = {
					guildId: p.guildId,
					name,
					emoji,
					note,
					type,
					hour,
					minute,
					channelId,
					mention,
					offsets,
					createdBy: user.id,
					startDate
				};
				if (type === 'once') {
					if (!p.date || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) throw new Error('Date required for one-time events.');
					opts.date = p.date;
				}
				if (type === 'every_x_days') {
					const n = parseInt(p.intervalDays, 10);
					if (!Number.isInteger(n) || n < 1) throw new Error('Interval days must be >= 1.');
					opts.intervalDays = n;
				}
				if (type === 'weekly') {
					const wd = Array.isArray(p.weekdays) ? p.weekdays.map(Number) : [];
					if (!wd.length || wd.some((d) => d < 0 || d > 6)) throw new Error('Weekdays must be 0-6.');
					opts.weekdays = wd;
				}
				if (type === 'monthly') {
					const md = parseInt(p.monthDay, 10);
					if (!Number.isInteger(md) || md < 1 || md > 31) throw new Error('Month day must be 1-31.');
					opts.monthDay = md;
				}
				const reminder = reminders.createReminder(opts);
				return json(res, 200, {
					ok: true,
					reminder: withCountdowns(reminder)
				});
			} catch (e) {
				return json(res, 400, {
					ok: false,
					error: e.message
				});
			}
		}
		if (url.pathname === '/api/event/update' && req.method === 'POST') {
			try {
				const {
					p
				} = await requireAdmin(req);
				if (typeof p.id !== 'string') throw new Error('Missing reminder id.');
				const reminders = require('./lib/reminders');
				const existing = reminders.getReminder(p.id);
				if (!existing || existing.guildId !== p.guildId) throw new Error('Reminder not found.');
				const patch = {};
				for (const k of ['name', 'emoji', 'note', 'channelId', 'type', 'date', 'intervalDays', 'weekdays', 'monthDay', 'mention', 'enabled']) {
					if (p[k] !== undefined) patch[k] = p[k];
				}
				if (p.time && /^\d{2}:\d{2}$/.test(p.time)) {
					const [h, m] = p.time.split(':').map(Number);
					patch.hour = h;
					patch.minute = m;
				}
				if (p.offsets !== undefined) {
					const arr = (Array.isArray(p.offsets) ? p.offsets : String(p.offsets).split(',')).map((n) => parseInt(n, 10)).filter((n) => Number.isInteger(n) && n >= 0);
					if (arr.length) patch.offsets = arr;
				}
				if (p.startDate !== undefined) {
					if (p.startDate === null || p.startDate === '') patch.startDate = null;
					else {
						const s = String(p.startDate).trim();
						if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error('Start date must be YYYY-MM-DD.');
						patch.startDate = s;
					}
				}
				const updated = reminders.updateReminder(p.id, patch);
				return json(res, 200, {
					ok: true,
					reminder: withCountdowns(updated)
				});
			} catch (e) {
				return json(res, 400, {
					ok: false,
					error: e.message
				});
			}
		}
		if (url.pathname === '/api/event/toggle' && req.method === 'POST') {
			try {
				const {
					p
				} = await requireAdmin(req);
				if (typeof p.id !== 'string' || typeof p.enabled !== 'boolean') throw new Error('Missing params.');
				const reminders = require('./lib/reminders');
				const existing = reminders.getReminder(p.id);
				if (!existing || existing.guildId !== p.guildId) throw new Error('Reminder not found.');
				const ok = reminders.setEnabled(p.id, p.enabled);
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
		if (url.pathname === '/api/event/delete' && req.method === 'POST') {
			try {
				const {
					p
				} = await requireAdmin(req);
				if (typeof p.id !== 'string') throw new Error('Missing reminder id.');
				const reminders = require('./lib/reminders');
				const existing = reminders.getReminder(p.id);
				if (!existing || existing.guildId !== p.guildId) throw new Error('Reminder not found.');
				const ok = reminders.deleteReminder(p.id);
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
		if (url.pathname === '/api/event/test' && req.method === 'POST') {
			try {
				const {
					p
				} = await requireAdmin(req);
				if (typeof p.id !== 'string') throw new Error('Missing reminder id.');
				const reminders = require('./lib/reminders');
				const existing = reminders.getReminder(p.id);
				if (!existing || existing.guildId !== p.guildId) throw new Error('Reminder not found.');
				const {
					reminderMessage
				} = require('./lib/eventembed');
				const {
					Client,
					GatewayIntentBits
				} = require('discord.js');
				const next = reminders.getNextOccurrence(existing, new Date()) || new Date(Date.now() + 3600000);
				// Use the already-running discord client via a lightweight path:
				const client = require('./lib/discordclient').getClient ? require('./lib/discordclient').getClient() : null;
				if (!client) throw new Error('Discord client not available for test.');
				const ch = await client.channels.fetch(existing.channelId);
				if (!ch || !ch.isTextBased()) throw new Error('Channel not found or not text-based.');
				const msg = await ch.send({
					content: `(test) ${reminderMessage(existing, next)}`
				});
				setTimeout(() => {
					msg.delete().catch(() => {});
				}, 30000);
				return json(res, 200, {
					ok: true,
					messageId: msg.id
				});
			} catch (e) {
				return json(res, 400, {
					ok: false,
					error: e.message
				});
			}
		}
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
