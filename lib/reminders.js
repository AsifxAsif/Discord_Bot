/**
 * Event Reminder System - UTC based
 * Supports: one-time, daily, every X days, weekly, monthly
 * Tracks the messages it posts so older ones can be auto-removed.
 */
const fs = require('fs');
const path = require('path');
const {
	getNextOccurrence
} = require('./schedule');
const configuredRemindersDir = process.env.REMINDERSDIR;
const configuredDataDir = process.env.DATADIR;
const configuredDir = configuredRemindersDir || configuredDataDir;
const dataDir = configuredDir && !(process.platform === 'win32' && configuredDir.startsWith('/')) ? path.resolve(configuredDir) : process.platform === 'win32' ? path.join(__dirname, '..', 'data') : path.join('/tmp', 'kingshot-bot');
const remindersPath = path.join(dataDir, 'reminders.json');
const PRESET_EVENTS = ['Bear Trap 1', 'Bear Trap 2', 'Arena', 'Swordland Legion 1', 'Swordland Legion 2', 'Viking Vengeance 1', 'Viking Vengeance 2', 'Castle Battle', 'Tri-Alliance Legion 1', 'Tri-Alliance Legion 2', 'KVK', 'Cesares', 'Strongest Governor', 'Alliance Brawl', 'Custom', ];

function readJsonSafe(file) {
	try {
		return JSON.parse(fs.readFileSync(file, 'utf8'));
	} catch {
		return null;
	}
}

function isActiveEmpty() {
	if (!fs.existsSync(remindersPath)) return true;
	const d = readJsonSafe(remindersPath);
	return !d || !Array.isArray(d.reminders) || d.reminders.length === 0;
}
/** Write a dated backup of the active file and prune anything older than 7 days. */
function backupOnBoot() {
	try {
		if (!fs.existsSync(dataDir)) return;
		if (!fs.existsSync(remindersPath)) return;
		const active = readJsonSafe(remindersPath);
		if (!active || !Array.isArray(active.reminders) || !active.reminders.length) return;
		const stamp = new Date().toISOString().slice(0, 10);
		const backupPath = path.join(dataDir, `reminders.backup-${stamp}.json`);
		if (!fs.existsSync(backupPath)) {
			fs.writeFileSync(backupPath, JSON.stringify(active, null, 2));
		}
		const cutoff = Date.now() - 7 * 86400000;
		for (const f of fs.readdirSync(dataDir)) {
			if (!/^reminders\.backup-\d{4}-\d{2}-\d{2}\.json$/.test(f)) continue;
			const full = path.join(dataDir, f);
			const m = f.match(/reminders\.backup-(\d{4}-\d{2}-\d{2})\.json/);
			if (!m) continue;
			const t = new Date(`${m[1]}T00:00:00Z`).getTime();
			if (t < cutoff) {
				try {
					fs.unlinkSync(full);
				} catch {}
			}
		}
	} catch (e) {
		console.error('[reminders] backup error:', e.message);
	}
}

function ensure() {
	if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, {
		recursive: true
	});
	if (isActiveEmpty()) {
		const legacyCandidates = [...(process.platform !== 'win32' ? [path.join('/tmp', 'reminders.json')] : []),
			path.join('/tmp', 'kingshot-bot', 'reminders.json'),
			path.join(process.cwd(), 'data', 'reminders.json'),
			path.join(process.cwd(), 'data', 'kingshot-bot', 'reminders.json'),
			path.join(__dirname, '..', 'data', 'reminders.json'),
			path.join(__dirname, '..', 'data', 'kingshot-bot', 'reminders.json'),
		];
		for (const legacy of legacyCandidates) {
			if (legacy === remindersPath || !fs.existsSync(legacy)) continue;
			const parsed = readJsonSafe(legacy);
			if (parsed && Array.isArray(parsed.reminders) && parsed.reminders.length) {
				fs.writeFileSync(remindersPath, JSON.stringify(parsed, null, 2));
				console.log(`[reminders] Migrated ${parsed.reminders.length} reminder(s) from ${legacy}`);
				return;
			}
		}
		// Fall back to newest dated backup if available
		try {
			const backups = fs.readdirSync(dataDir).filter((f) => /^reminders\.backup-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse();
			for (const f of backups) {
				const parsed = readJsonSafe(path.join(dataDir, f));
				if (parsed && Array.isArray(parsed.reminders) && parsed.reminders.length) {
					fs.writeFileSync(remindersPath, JSON.stringify(parsed, null, 2));
					console.log(`[reminders] Restored from backup ${f}`);
					return;
				}
			}
		} catch {}
		if (!fs.existsSync(remindersPath)) {
			fs.writeFileSync(remindersPath, JSON.stringify({
				reminders: []
			}, null, 2));
		}
	}
}
// Create a backup once per process start.
try {
	backupOnBoot();
} catch {}

function load() {
	ensure();
	return JSON.parse(fs.readFileSync(remindersPath, 'utf8'));
}

function save(data) {
	ensure();
	fs.writeFileSync(remindersPath, JSON.stringify(data, null, 2));
}

function generateId() {
	return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function createReminder(opts) {
	const data = load();
	const reminder = {
		id: generateId(),
		guildId: opts.guildId,
		name: opts.name,
		emoji: opts.emoji || '📅',
		note: opts.note || '',
		type: opts.type,
		hour: opts.hour,
		minute: opts.minute,
		date: opts.date || null,
		intervalDays: opts.intervalDays || null,
		weekdays: opts.weekdays || null,
		monthDay: opts.monthDay || null,
		startDate: opts.startDate || null,
		channelId: opts.channelId,
		mention: opts.mention || '@everyone',
		offsets: opts.offsets || [60, 10],
		enabled: true,
		createdBy: opts.createdBy,
		createdAt: new Date().toISOString(),
		lastFired: {},
		sent: [],
	};
	data.reminders.push(reminder);
	save(data);
	return reminder;
}

function listReminders(guildId) {
	return load().reminders.filter((r) => r.guildId === guildId);
}

function getReminder(id) {
	return load().reminders.find((r) => r.id === id) || null;
}

function updateReminder(id, patch) {
	const data = load();
	const r = data.reminders.find((x) => x.id === id);
	if (!r) return null;
	const allowed = ['name', 'emoji', 'note', 'hour', 'minute', 'offsets', 'channelId', 'mention', 'type', 'date', 'intervalDays', 'weekdays', 'monthDay', 'startDate', 'enabled', ];
	for (const key of allowed) {
		if (Object.prototype.hasOwnProperty.call(patch, key)) r[key] = patch[key];
	}
	r.updatedAt = new Date().toISOString();
	save(data);
	return r;
}

function deleteReminder(id) {
	const data = load();
	const before = data.reminders.length;
	data.reminders = data.reminders.filter((r) => r.id !== id);
	save(data);
	return before !== data.reminders.length;
}

function setEnabled(id, enabled) {
	const data = load();
	const r = data.reminders.find((x) => x.id === id);
	if (!r) return false;
	r.enabled = !!enabled;
	save(data);
	return true;
}

function updateLastFired(id, offset, iso) {
	const data = load();
	const r = data.reminders.find((x) => x.id === id);
	if (!r) return;
	r.lastFired = r.lastFired || {};
	r.lastFired[String(offset)] = iso;
	save(data);
}

function addSent(id, entry) {
	const data = load();
	const r = data.reminders.find((x) => x.id === id);
	if (!r) return;
	r.sent = r.sent || [];
	r.sent.push(entry);
	save(data);
}

function takeSuperseded(id, eventMs, offset) {
	const data = load();
	const r = data.reminders.find((x) => x.id === id);
	if (!r || !Array.isArray(r.sent)) return [];
	const old = r.sent.filter((s) => s.eventMs === eventMs && s.offset > offset);
	if (!old.length) return [];
	r.sent = r.sent.filter((s) => !old.includes(s));
	save(data);
	return old;
}

function takeDueDeletions(nowMs = Date.now()) {
	const data = load();
	const out = [];
	let changed = false;
	for (const r of data.reminders) {
		if (!Array.isArray(r.sent) || !r.sent.length) continue;
		const keep = [];
		for (const s of r.sent) {
			const deleteAt = s.offset > 0 ? s.eventMs : s.eventMs + 10 * 60 * 1000;
			if (nowMs >= deleteAt) {
				out.push({
					reminderId: r.id,
					...s
				});
				changed = true;
			} else keep.push(s);
		}
		r.sent = keep;
	}
	if (changed) save(data);
	return out;
}

function getDueReminders(now = new Date()) {
	const data = load();
	const due = [];
	const nowMs = now.getTime();
	for (const r of data.reminders) {
		if (!r.enabled) continue;
		const next = getNextOccurrence(r, new Date(nowMs - 120000));
		if (!next) continue;
		const eventMs = next.getTime();
		for (const offset of r.offsets || [60]) {
			const fireAt = eventMs - offset * 60 * 1000;
			if (nowMs >= fireAt && nowMs < fireAt + 90000) {
				const last = r.lastFired?.[String(offset)];
				if (last && Math.abs(new Date(last).getTime() - fireAt) < 5 * 60 * 1000) continue;
				due.push({
					reminder: r,
					offset,
					eventTime: next
				});
			}
		}
	}
	return due;
}
module.exports = {
	PRESET_EVENTS,
	createReminder,
	listReminders,
	getReminder,
	updateReminder,
	deleteReminder,
	setEnabled,
	updateLastFired,
	addSent,
	takeSuperseded,
	takeDueDeletions,
	getNextOccurrence,
	getDueReminders,
	remindersPath,
};
