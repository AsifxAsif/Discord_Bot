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
let sdk = null;
let accessToken = null;
/* ---------- In-page toast (replaces alert()) ---------- */
function toast(message, kind = 'info') {
	let host = document.getElementById('toast-host');
	if (!host) {
		host = document.createElement('div');
		host.id = 'toast-host';
		host.className = 'toast-host';
		document.body.appendChild(host);
	}
	const node = document.createElement('div');
	node.className = `toast toast-${kind}`;
	node.textContent = message;
	host.appendChild(node);
	setTimeout(() => node.classList.add('toast-show'), 10);
	setTimeout(() => {
		node.classList.remove('toast-show');
		setTimeout(() => node.remove(), 250);
	}, 4000);
}
/* ---------- Discord SDK ---------- */
async function initDiscord() {
	const clientId = import.meta.env.VITE_CLIENT_ID;
	if (!clientId) {
		state.error = 'VITE_CLIENT_ID is not set.';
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
		console.warn('Discord auth unavailable:', e.message);
		toast('Discord sign-in unavailable — some features are limited.', 'warn');
	}
}
async function checkAdmin() {
	if (!accessToken || !sdk || !sdk.guildId) return false;
	try {
		const res = await fetch('/api/event/verify', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				accessToken,
				guildId: sdk.guildId
			}),
		});
		const data = await res.json();
		return !!data.isAdmin;
	} catch {
		return false;
	}
}
async function loadGames() {
	try {
		const res = await fetch('/api/games');
		const data = await res.json();
		state.games = data.games || [];
	} catch {
		state.error = 'Could not load the game catalog.';
	}
}
/* ---------- DOM helper ---------- */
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
/* ---------- Game card ---------- */
function gameCard(game) {
	const action = async () => {
		if (game.type === 'hosted') {
			window.location.href = game.path;
			return;
		}
		if (!sdk) {
			toast('Discord SDK not ready. Relaunch the Activity.', 'warn');
			return;
		}
		try {
			await sdk.commands.openExternalLink({
				url: game.url
			});
		} catch (e) {
			toast('Could not open link: ' + e.message, 'error');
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
/* ---------- Render ---------- */
function render() {
	app.innerHTML = '';
	app.appendChild(el('header', {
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
		type: 'button'
	}, '🗓️ Event Desk') : null)));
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
	app.appendChild(el('footer', {
		class: 'footer'
	}, el('span', {}, 'Kingshot Arcade'), el('span', {
		class: 'dot'
	}, '•'), el('span', {}, 'External games open in your browser')));
}
/* ---------- Event Desk ---------- */
function openEventDesk() {
	if (!state.isAdmin) return;
	app.innerHTML = '';
	app.appendChild(el('header', {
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
	}, '← Arcade'))));
	const main = el('main', {
		class: 'main'
	});
	main.appendChild(el('div', {
		class: 'panel'
	}, el('h2', {}, 'Event reminders'), el('p', {
		class: 'muted'
	}, 'Create, edit, and toggle reminders.'), el('div', {
		class: 'panel-actions'
	}, el('button', {
		class: 'btn btn-primary',
		type: 'button',
		onclick: () => showReminderForm(),
	}, '＋ New reminder'))));
	const formHost = el('div', {
		id: 'reminder-form-host'
	});
	main.appendChild(formHost);
	app.appendChild(main);
}

function showReminderForm() {
	const host = document.getElementById('reminder-form-host');
	if (!host) return;
	host.innerHTML = '';
	host.appendChild(el('div', {
		class: 'panel form-panel'
	}, el('h2', {}, 'New reminder'), el('label', {
		class: 'field'
	}, el('span', {}, 'Event name'), el('input', {
		type: 'text',
		id: 'ev-name',
		placeholder: 'Arena',
		maxlength: '100'
	})), el('label', {
		class: 'field'
	}, el('span', {}, 'Time (UTC, HH:MM)'), el('input', {
		type: 'text',
		id: 'ev-time',
		placeholder: '20:00'
	})), el('label', {
		class: 'field'
	}, el('span', {}, 'Offsets (minutes, comma-separated)'), el('input', {
		type: 'text',
		id: 'ev-offsets',
		placeholder: '60,10'
	})), el('label', {
		class: 'field'
	}, el('span', {}, 'Channel ID'), el('input', {
		type: 'text',
		id: 'ev-channel',
		placeholder: '123456789012345678'
	})), el('div', {
		class: 'panel-actions'
	}, el('button', {
		class: 'btn btn-primary',
		type: 'button',
		onclick: submitReminder
	}, 'Save reminder'), el('button', {
		class: 'btn btn-ghost',
		type: 'button',
		onclick: () => {
			host.innerHTML = '';
		},
	}, 'Cancel'))));
}
async function submitReminder() {
	const get = (id) => (document.getElementById(id)?.value || '').trim();
	const name = get('ev-name');
	const time = get('ev-time');
	const offsets = get('ev-offsets');
	const channelId = get('ev-channel');
	if (!name || !time || !offsets || !channelId) {
		toast('Please fill in all fields.', 'warn');
		return;
	}
	if (!/^\d{2}:\d{2}$/.test(time)) {
		toast('Time must be HH:MM in UTC.', 'warn');
		return;
	}
	if (!/^\d+$/.test(channelId)) {
		toast('Channel ID must be numeric.', 'warn');
		return;
	}
	try {
		const res = await fetch('/api/event/create', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				accessToken,
				guildId: sdk?.guildId,
				name,
				time,
				offsets,
				channelId,
			}),
		});
		const data = await res.json();
		if (!res.ok || !data.ok) throw new Error(data.error || 'Could not save reminder.');
		toast('Reminder saved.', 'ok');
		document.getElementById('reminder-form-host').innerHTML = '';
	} catch (e) {
		toast(e.message, 'error');
	}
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
