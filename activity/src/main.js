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
	error: null
};
let sdk = null;
let accessToken = null;
async function initDiscord() {
	const clientId = import.meta.env.VITE_CLIENT_ID;
	if (!clientId) {
		state.error = 'VITE_CLIENT_ID not set.';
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
		return !!(await res.json()).isAdmin;
	} catch {
		return false;
	}
}
async function loadGames() {
	try {
		state.games = (await (await fetch('/api/games')).json()).games || [];
	} catch {
		state.error = 'Could not load game catalog.';
	}
}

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
	const action = async () => {
		if (game.type === 'hosted') {
			window.location.href = game.path;
			return;
		}
		if (!sdk) {
			alert('Discord SDK not ready. Relaunch the Activity.');
			return;
		}
		try {
			// 官方唯一支持的打开外部链接方式：会弹确认框，然后跳转系统浏览器
			await sdk.commands.openExternalLink({
				url: game.url
			});
		} catch (e) {
			alert('Could not open: ' + e.message);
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
	}, ...(game.tags || []).map(t => el('span', {
		class: 'tag'
	}, t)))), el('div', {
		class: 'card-play'
	}, game.type === 'hosted' ? 'Play here' : 'Play ↗'));
}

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
	if (state.loading) main.appendChild(el('div', {
		class: 'empty'
	}, 'Loading games…'));
	else if (state.error) main.appendChild(el('div', {
		class: 'empty error'
	}, state.error));
	else if (!state.games.length) main.appendChild(el('div', {
		class: 'empty'
	}, 'No games yet.'));
	else {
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
	}, '•'), el('span', {}, 'External games open in browser')));
}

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
	}, 'Reminders & posts'))), el('div', {
		class: 'header-actions'
	}, el('button', {
		class: 'btn btn-ghost',
		onclick: backToArcade,
		type: 'button'
	}, '← Arcade'))));
	app.appendChild(el('main', {
		class: 'main'
	}, el('div', {
		class: 'panel'
	}, el('h2', {}, 'Event reminders'), el('p', {
		class: 'muted'
	}, 'Create, edit, and toggle reminders.'), el('div', {
		class: 'panel-actions'
	}, el('button', {
		class: 'btn btn-primary',
		type: 'button',
		onclick: () => alert('Reminder creation UI goes here.')
	}, '＋ New reminder')))));
}

function backToArcade() {
	state.loading = false;
	render();
}
(async function boot() {
	render();
	await initDiscord();
	state.isAdmin = await checkAdmin();
	await loadGames();
	state.loading = false;
	render();
})();
