import './style.css';
import {
	DiscordSDK
} from '@discord/embedded-app-sdk';
const app = document.getElementById('app');
const LAST_VIEW_KEY = 'ks_activity_last_view';
const state = {
	view: 'arcade',
	games: [],
	isAdmin: false,
	user: null,
	loading: true,
	error: null,
	presets: [],
	channels: [],
	roles: [],
	reminders: [],
	editingId: null,
	busy: false,
};
let sdk = null;
let accessToken = null;
let countdownTimer = null;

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
async function api(path, body) {
	const res = await fetch(path, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json'
		},
		body: JSON.stringify({
			accessToken,
			guildId: sdk?.guildId,
			...body
		}),
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok || data.ok === false) throw new Error(data.error || 'Request failed.');
	return data;
}
async function checkAdmin() {
	if (!accessToken || !sdk || !sdk.guildId) return false;
	try {
		return !!(await api('/api/event/verify')).isAdmin;
	} catch {
		return false;
	}
}
async function loadGames() {
	try {
		state.games = (await (await fetch('/api/games')).json()).games || [];
	} catch {
		state.error = 'Could not load the game catalog.';
	}
}
async function loadEventDeskData() {
	if (!state.isAdmin) return;
	try {
		const [presets, channels, roles, reminders] = await Promise.all([
			api('/api/event/presets'),
			api('/api/guild/channels'),
			api('/api/guild/roles').catch(() => ({
				roles: []
			})),
			api('/api/event/list'),
		]);
		state.presets = presets.presets || [];
		state.channels = channels.channels || [];
		state.roles = roles.roles || [];
		state.reminders = reminders.reminders || [];
	} catch (e) {
		toast(e.message, 'error');
	}
}

function el(tag, attrs = {}, ...children) {
	const node = document.createElement(tag);
	for (const [k, v] of Object.entries(attrs)) {
		if (k === 'class') node.className = v;
		else if (k === 'value' && (tag === 'input' || tag === 'textarea')) node.value = v ?? '';
		else if (k === 'checked') node.checked = !!v;
		else if (k === 'selected') node.selected = !!v;
		else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
		else if (v !== false && v != null) node.setAttribute(k, v);
	}
	for (const c of children.flat()) {
		if (c == null || c === false) continue;
		node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
	}
	return node;
}

function fmtCountdown(ms) {
	if (ms <= 0) return 'now';
	const s = Math.floor(ms / 1000);
	const d = Math.floor(s / 86400);
	const h = Math.floor((s % 86400) / 3600);
	const m = Math.floor((s % 3600) / 60);
	const sec = s % 60;
	if (d > 0) return `${d}d ${h}h`;
	if (h > 0) return `${h}h ${m}m`;
	if (m > 0) return `${m}m ${sec}s`;
	return `${sec}s`;
}

function startCountdownTicker() {
	stopCountdownTicker();
	countdownTimer = setInterval(() => {
		document.querySelectorAll('[data-countdown]').forEach((node) => {
			const iso = node.getAttribute('data-countdown');
			if (!iso) {
				node.textContent = '—';
				return;
			}
			const ms = new Date(iso).getTime() - Date.now();
			node.textContent = ms <= 0 ? 'now' : fmtCountdown(ms);
		});
	}, 1000);
}

function stopCountdownTicker() {
	if (countdownTimer) {
		clearInterval(countdownTimer);
		countdownTimer = null;
	}
}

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
	}, game.type === 'hosted' ? 'Play here' : 'Play ↗'));
}

function renderArcade() {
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
	}, 'No games in the catalog yet.'));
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
	return main;
}

function field(label, input) {
	return el('label', {
		class: 'field'
	}, el('span', {}, label), input);
}

function reminderForm() {
	const isEdit = !!state.editingId;
	const editing = isEdit ? state.reminders.find((r) => r.id === state.editingId) : null;
	const nameSel = el('select', {
		id: 'ev-name'
	}, ...state.presets.map((p) => el('option', {
		value: p,
		selected: editing?.name === p
	}, p)));
	const channelSel = el('select', {
		id: 'ev-channel'
	}, el('option', {
		value: ''
	}, 'Select a channel…'), ...state.channels.map((c) => el('option', {
		value: c.id,
		selected: editing?.channelId === c.id
	}, '#' + c.name)));
	// Mention selector
	const mentionOptions = [{
		value: '@everyone',
		label: '@everyone'
	}, {
		value: '@here',
		label: '@here'
	}, {
		value: '',
		label: 'No mention'
	}, ...state.roles.map((r) => ({
		value: r.id,
		label: '@' + r.name
	})), ];
	const mentionSel = el('select', {
		id: 'ev-mention'
	}, ...mentionOptions.map((m) => el('option', {
		value: m.value,
		selected: (editing?.mention || '@everyone') === m.value,
	}, m.label)));
	const timeDefault = editing ? `${String(editing.hour).padStart(2, '0')}:${String(editing.minute).padStart(2, '0')}` : '20:00';
	const timeInput = el('input', {
		type: 'text',
		id: 'ev-time',
		placeholder: '20:00',
		value: timeDefault
	});
	const offsetsDefault = editing ? (editing.offsets || []).join(',') : '60,10';
	const offsetsInput = el('input', {
		type: 'text',
		id: 'ev-offsets',
		placeholder: '60,10',
		value: offsetsDefault
	});
	const startDateInput = el('input', {
		type: 'text',
		id: 'ev-startdate',
		placeholder: 'YYYY-MM-DD (optional)',
		value: editing?.startDate || '',
	});
	const noteInput = el('textarea', {
		id: 'ev-note',
		rows: '3',
		placeholder: 'Event description / rules shown in the reminder'
	}, editing?.note || '');
	const emojiInput = el('input', {
		type: 'text',
		id: 'ev-emoji',
		maxlength: '8',
		placeholder: '📅',
		value: editing?.emoji || '📅'
	});
	const typeSel = el('select', {
		id: 'ev-type'
	}, ...[
		['daily', 'Daily'],
		['once', 'One-time'],
		['every_x_days', 'Every X days'],
		['weekly', 'Weekly'],
		['monthly', 'Monthly']
	].map(([v, l]) => el('option', {
		value: v,
		selected: editing?.type === v
	}, l)));
	const extraHost = el('div', {
		class: 'extra-fields'
	});
	const renderExtra = () => {
		extraHost.innerHTML = '';
		const t = typeSel.value;
		if (t === 'once') {
			extraHost.appendChild(field('Date (YYYY-MM-DD)', el('input', {
				type: 'text',
				id: 'ev-date',
				placeholder: '2026-01-31',
				value: editing?.date || ''
			})));
		} else if (t === 'every_x_days') {
			extraHost.appendChild(field('Every N days', el('input', {
				type: 'number',
				id: 'ev-interval',
				min: '1',
				value: editing?.intervalDays || 2
			})));
		} else if (t === 'weekly') {
			extraHost.appendChild(field('Weekdays (0=Sun … 6=Sat, comma-separated)', el('input', {
				type: 'text',
				id: 'ev-weekdays',
				placeholder: '1,3,5',
				value: (editing?.weekdays || []).join(',')
			})));
		} else if (t === 'monthly') {
			extraHost.appendChild(field('Day of month (1-31)', el('input', {
				type: 'number',
				id: 'ev-monthday',
				min: '1',
				max: '31',
				value: editing?.monthDay || 1
			})));
		}
	};
	typeSel.addEventListener('change', renderExtra);
	const submitLabel = isEdit ? 'Save changes' : 'Create reminder';
	const form = el('div', {
		class: 'panel form-panel'
	}, el('h2', {}, isEdit ? 'Edit reminder' : 'New reminder'), field('Event', nameSel), field('Channel (reminder posts here)', channelSel), field('Mention', mentionSel), field('Schedule type', typeSel), extraHost, field('Time (UTC, HH:MM)', timeInput), field('Offsets in minutes (comma-separated)', offsetsInput), field('Start date (optional, YYYY-MM-DD)', startDateInput), field('Emoji', emojiInput), field('Description / note', noteInput), el('div', {
		class: 'panel-actions'
	}, el('button', {
		class: 'btn btn-primary',
		type: 'button',
		onclick: () => submitReminder({
			nameSel,
			channelSel,
			mentionSel,
			typeSel,
			timeInput,
			offsetsInput,
			startDateInput,
			noteInput,
			emojiInput
		}),
	}, submitLabel), isEdit ? el('button', {
		class: 'btn btn-ghost',
		type: 'button',
		onclick: cancelEdit
	}, 'Cancel') : null));
	setTimeout(renderExtra, 0);
	return form;
}

function cancelEdit() {
	state.editingId = null;
	render();
}
async function submitReminder(refs) {
	if (state.busy) return;
	const payload = {
		name: refs.nameSel.value,
		channelId: refs.channelSel.value,
		mention: refs.mentionSel.value,
		type: refs.typeSel.value,
		time: refs.timeInput.value.trim(),
		offsets: refs.offsetsInput.value.trim(),
		startDate: refs.startDateInput.value.trim(),
		note: refs.noteInput.value.trim(),
		emoji: refs.emojiInput.value.trim() || '📅',
	};
	if (!payload.channelId) return toast('Choose a channel.', 'warn');
	if (!/^\d{2}:\d{2}$/.test(payload.time)) return toast('Time must be HH:MM (UTC).', 'warn');
	if (payload.startDate && !/^\d{4}-\d{2}-\d{2}$/.test(payload.startDate)) return toast('Start date must be YYYY-MM-DD.', 'warn');
	const t = payload.type;
	if (t === 'once') payload.date = document.getElementById('ev-date')?.value.trim();
	if (t === 'every_x_days') payload.intervalDays = parseInt(document.getElementById('ev-interval')?.value, 10);
	if (t === 'weekly') {
		payload.weekdays = (document.getElementById('ev-weekdays')?.value || '').split(',').map((n) => parseInt(n, 10)).filter((n) => Number.isInteger(n));
	}
	if (t === 'monthly') payload.monthDay = parseInt(document.getElementById('ev-monthday')?.value, 10);
	state.busy = true;
	try {
		if (state.editingId) {
			await api('/api/event/update', {
				id: state.editingId,
				...payload
			});
			toast('Reminder updated.', 'ok');
		} else {
			await api('/api/event/create', payload);
			toast('Reminder created.', 'ok');
		}
		state.editingId = null;
		await loadEventDeskData();
		render();
	} catch (e) {
		toast(e.message, 'error');
	} finally {
		state.busy = false;
	}
}

function reminderRow(r) {
	const channelName = state.channels.find((c) => c.id === r.channelId)?.name || r.channelId;
	const countdown = el('span', {
		class: 'countdown',
		'data-countdown': r.nextFireAt || '',
	}, r.nextFireAt ? fmtCountdown(new Date(r.nextFireAt).getTime() - Date.now()) : '—');
	return el('tr', {}, el('td', {}, r.name), el('td', {}, '#' + channelName), el('td', {}, `${String(r.hour).padStart(2, '0')}:${String(r.minute).padStart(2, '0')} UTC`), el('td', {}, r.type), el('td', {}, (r.offsets || []).join(', ') + 'm'), el('td', {}, r.startDate || '—'), el('td', {}, countdown), el('td', {}, r.enabled ? el('span', {
		class: 'badge badge-on'
	}, 'On') : el('span', {
		class: 'badge badge-off'
	}, 'Off')), el('td', {
		class: 'row-actions'
	}, el('button', {
		class: 'btn btn-sm',
		type: 'button',
		onclick: () => startEdit(r.id)
	}, 'Edit'), el('button', {
		class: 'btn btn-sm',
		type: 'button',
		onclick: () => testReminder(r)
	}, 'Test'), el('button', {
		class: 'btn btn-sm',
		type: 'button',
		onclick: () => toggleReminder(r)
	}, r.enabled ? 'Disable' : 'Enable'), el('button', {
		class: 'btn btn-sm btn-danger',
		type: 'button',
		onclick: () => deleteReminder(r)
	}, 'Delete')));
}

function startEdit(id) {
	state.editingId = id;
	render();
	document.querySelector('.form-panel')?.scrollIntoView({
		behavior: 'smooth',
		block: 'start'
	});
}
async function testReminder(r) {
	try {
		await api('/api/event/test', {
			id: r.id
		});
		toast('Test reminder sent (auto-deletes in 30s).', 'ok');
	} catch (e) {
		toast(e.message, 'error');
	}
}
async function toggleReminder(r) {
	try {
		await api('/api/event/toggle', {
			id: r.id,
			enabled: !r.enabled
		});
		await loadEventDeskData();
		render();
	} catch (e) {
		toast(e.message, 'error');
	}
}
async function deleteReminder(r) {
	try {
		await api('/api/event/delete', {
			id: r.id
		});
		toast('Reminder deleted.', 'ok');
		if (state.editingId === r.id) state.editingId = null;
		await loadEventDeskData();
		render();
	} catch (e) {
		toast(e.message, 'error');
	}
}

function renderEventDesk() {
	const main = el('main', {
		class: 'main'
	});
	main.appendChild(reminderForm());
	const table = el('table', {
		class: 'reminder-table'
	}, el('thead', {}, el('tr', {}, el('th', {}, 'Event'), el('th', {}, 'Channel'), el('th', {}, 'Time'), el('th', {}, 'Type'), el('th', {}, 'Offsets'), el('th', {}, 'Start'), el('th', {}, 'Next reminder'), el('th', {}, 'Status'), el('th', {}, 'Actions'))), el('tbody', {}, ...(state.reminders.length ? state.reminders.map(reminderRow) : [el('tr', {}, el('td', {
		colspan: '9',
		class: 'muted'
	}, 'No reminders yet.'))])));
	main.appendChild(el('div', {
		class: 'panel'
	}, el('h2', {}, 'Existing reminders'), table));
	return main;
}

function render() {
	app.innerHTML = '';
	const header = el('header', {
		class: 'header'
	}, el('div', {
		class: 'brand'
	}, el('div', {
		class: 'brand-mark'
	}, state.view === 'eventdesk' ? '🗓️' : '⚔️'), el('div', {}, el('h1', {}, state.view === 'eventdesk' ? 'Event Desk' : 'Kingshot Arcade'), el('p', {
		class: 'brand-sub'
	}, state.view === 'eventdesk' ? 'Reminders & scheduled posts' : 'Browser games, one lobby'))), el('div', {
		class: 'header-actions'
	}, state.isAdmin && state.view === 'arcade' ? el('button', {
		class: 'btn btn-ghost',
		type: 'button',
		onclick: openEventDesk
	}, '🗓️ Event Desk') : null, state.view === 'eventdesk' ? el('button', {
		class: 'btn btn-ghost',
		type: 'button',
		onclick: backToArcade
	}, '← Arcade') : null));
	app.appendChild(header);
	app.appendChild(state.view === 'eventdesk' ? renderEventDesk() : renderArcade());
	app.appendChild(el('footer', {
		class: 'footer'
	}, el('span', {}, 'Kingshot Arcade'), el('span', {
		class: 'dot'
	}, '•'), el('span', {}, state.view === 'eventdesk' ? 'Reminders post to the selected channel' : 'External games open in your browser')));
	if (state.view === 'eventdesk') startCountdownTicker();
	else stopCountdownTicker();
}
async function openEventDesk() {
	if (!state.isAdmin) return;
	state.view = 'eventdesk';
	try {
		localStorage.setItem(LAST_VIEW_KEY, 'eventdesk');
	} catch {}
	render();
	await loadEventDeskData();
	render();
}

function backToArcade() {
	state.view = 'arcade';
	state.editingId = null;
	try {
		localStorage.setItem(LAST_VIEW_KEY, 'arcade');
	} catch {}
	render();
}
(async function boot() {
	const params = new URLSearchParams(location.search);
	const wanted = params.get('view') || (() => {
		try {
			return localStorage.getItem(LAST_VIEW_KEY);
		} catch {
			return null;
		}
	})();
	state.view = wanted === 'eventdesk' ? 'eventdesk' : 'arcade';
	render();
	await initDiscord();
	state.isAdmin = await checkAdmin();
	if (state.view === 'eventdesk' && !state.isAdmin) state.view = 'arcade';
	await loadGames();
	if (state.view === 'eventdesk') await loadEventDeskData();
	state.loading = false;
	render();
})();
