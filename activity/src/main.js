import './style.css';
import {
	DiscordSDK
} from '@discord/embedded-app-sdk';
const app = document.getElementById('app');
const state = {
	games: [],
	isAdmin: false,
	user: null,
	loading: true,
	error: null,
};
/* ---------- Discord SDK ---------- */
let sdk = null;
let accessToken = null;
async function initDiscord() {
	const clientId = import.meta.env.VITE_CLIENT_ID;
	if (!clientId) {
		state.error = 'VITE_CLIENT_ID is not set. The Activity cannot authenticate.';
		state.loading = false;
		render();
		return;
	}
	try {
		sdk = new DiscordSDK(clientId);
		await sdk.ready();
		const {
			code
		} = await sdk.commands.authorize({
			client_id: clientId,
			response_type: 'code',
			state: '',
			prompt: 'none',
			scope: ['identify', 'guilds'],
		});
		const res = await fetch('/api/activity/token', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				code
			}),
		});
		const data = await res.json();
		if (!res.ok || !data.access_token) throw new Error(data.error || 'Token exchange failed.');
		accessToken = data.access_token;
		const auth = await sdk.commands.authenticate({
			access_token: accessToken
		});
		state.user = auth.user || null;
	} catch (e) {
		// Non-fatal: the Arcade still works for browsing; Event Desk stays hidden.
		console.warn('Discord auth unavailable:', e.message);
	}
}
async function checkAdmin() {
	if (!accessToken || !sdk) return false;
	try {
		const guildId = sdk.guildId;
		if (!guildId) return false;
		const res = await fetch('/api/event/verify', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				accessToken,
				guildId
			}),
		});
		const data = await res.json();
		return !!data.isAdmin;
	} catch {
		return false;
	}
}
/* ---------- Data ---------- */
async function loadGames() {
	try {
		const res = await fetch('/api/games');
		const data = await res.json();
		state.games = data.games || [];
	} catch (e) {
		state.error = 'Could not load the game catalog.';
	}
}
/* ---------- Rendering ---------- */
function el(tag, attrs = {}, ...children) {
	const node = document.createElement(tag);
	for (const [k, v] of Object.entries(attrs)) {
		if (k === 'class') node.className = v;
		else if (k === 'onclick') node.addEventListener('click', v);
		else if (v !== false && v != null) node.setAttribute(k, v);
	}
	for (const c of children.flat()) {
		if (c == null) continue;
		node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
	}
	return node;
}

function gameCard(game) {
	const action = () => {
		if (game.type === 'hosted') {
			// Open inside the Activity via a full-page route.
			window.location.href = game.path;
		} else {
			// External: open in a new browser tab (leaves Discord — expected).
			window.open(game.url, '_blank', 'noopener,noreferrer');
		}
	};
	return el('button', {
		class: 'card',
		onclick: action,
		type: 'button'
	}, el('div', {
		class: 'card-icon'
	}, game.icon || '🎮'), el('div', {
		class: 'card-body'
	}, el('h3', {
		class: 'card-title'
	}, game.name), el('p', {
		class: 'card-desc'
	}, game.description || ''), el('div', {
		class: 'card-tags'
	}, ...(game.tags || []).map((t) => el('span', {
		class: 'tag'
	}, t)))), el('div', {
		class: 'card-play'
	}, el('span', {}, game.type === 'hosted' ? 'Play here' : 'Play ↗')));
}

function render() {
	app.innerHTML = '';
	// Header
	const header = el('header', {
		class: 'header'
	}, el('div', {
		class: 'brand'
	}, el('div', {
		class: 'brand-mark'
	}, '⚔️'), el('div', {}, el('h1', {}, 'Kingshot Arcade'), el('p', {
		class: 'brand-sub'
	}, 'Browser games, one lobby'))), el('div', {
		class: 'header-actions'
	}, state.isAdmin ? el('button', {
		class: 'btn btn-ghost',
		onclick: openEventDesk,
		type: 'button',
	}, '🗓️ Event Desk') : null));
	app.appendChild(header);
	// Main
	const main = el('main', {
		class: 'main'
	});
	if (state.loading) {
		main.appendChild(el('div', {
			class: 'empty'
		}, 'Loading games…'));
	} else if (state.error) {
		main.appendChild(el('div', {
			class: 'empty error'
		}, state.error));
	} else if (!state.games.length) {
		main.appendChild(el('div', {
			class: 'empty'
		}, 'No games in the catalog yet.'));
	} else {
		main.appendChild(el('p', {
			class: 'section-label'
		}, 'All games'));
		const grid = el('div', {
			class: 'grid'
		});
		for (const g of state.games) grid.appendChild(gameCard(g));
		main.appendChild(grid);
	}
	app.appendChild(main);
	// Footer
	app.appendChild(el('footer', {
		class: 'footer'
	}, el('span', {}, 'Kingshot Arcade'), el('span', {
		class: 'dot'
	}, '•'), el('span', {}, 'External games open in your browser')));
}
/* ---------- Event Desk (admin-only) ---------- */
function openEventDesk() {
	if (!state.isAdmin) return;
	// Full-page section swap, still inside the same Activity shell.
	app.innerHTML = '';
	const header = el('header', {
		class: 'header'
	}, el('div', {
		class: 'brand'
	}, el('div', {
		class: 'brand-mark'
	}, '🗓️'), el('div', {}, el('h1', {}, 'Event Desk'), el('p', {
		class: 'brand-sub'
	}, 'Reminders & scheduled posts'))), el('div', {
		class: 'header-actions'
	}, el('button', {
		class: 'btn btn-ghost',
		onclick: backToArcade,
		type: 'button'
	}, '← Arcade')));
	app.appendChild(header);
	const main = el('main', {
		class: 'main'
	});
	main.appendChild(el('div', {
		class: 'panel'
	}, el('h2', {}, 'Event reminders'), el('p', {
		class: 'muted'
	}, 'Create, edit, and toggle reminders from the panel below.'), el('div', {
		class: 'panel-actions'
	}, el('button', {
		class: 'btn btn-primary',
		type: 'button'
	}, '＋ New reminder'))));
	app.appendChild(main);
}

function backToArcade() {
	state.loading = false;
	render();
}
/* ---------- Boot ---------- */
(async function boot() {
	render();
	await initDiscord();
	state.isAdmin = await checkAdmin();
	await loadGames();
	state.loading = false;
	render();
})();
