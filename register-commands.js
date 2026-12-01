require('dotenv').config();
const {
	REST,
	Routes
} = require('discord.js');
const fs = require('fs');
const path = require('path');
const commands = [];
const dir = path.join(__dirname, 'commands');
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
	const command = require(path.join(dir, file));
	if (!command.data || !command.data.name) {
		console.log(`Skipped ${file} (not a slash command)`);
		continue;
	}
	const json = command.data.toJSON();
	commands.push(json);
	console.log(`Prepared /${json.name}`);
	// Register every alias as a real Discord command too, otherwise Discord
	// never shows it and typing it yields "The application did not respond".
	if (Array.isArray(command.aliases)) {
		for (const alias of command.aliases) {
			commands.push({
				...json,
				name: alias
			});
			console.log(`Prepared /${alias} (alias of /${json.name})`);
		}
	}
}
const rest = new REST({
	version: '10'
}).setToken(process.env.DISCORDTOKEN);
(async () => {
	try {
		if (!process.env.DISCORDTOKEN || !process.env.CLIENTID) {
			throw new Error('Need DISCORDTOKEN and CLIENTID in .env');
		}
		let current = [];
		try {
			current = await rest.get(Routes.applicationCommands(process.env.CLIENTID));
		} catch (error) {
			console.warn('[activity] Could not read existing commands:', error.message);
		}
		const existingEntry = current.find((c) => c.type === 4);
		// Entry point 1: Arcade
		const arcadeEntry = {
			name: 'kingshot-arcade',
			description: 'Launch the Kingshot Arcade',
			type: 4,
			handler: 2,
			integration_types: existingEntry?.integration_types || [0, 1],
			contexts: existingEntry?.contexts || [0, 1, 2],
		};
		// Entry point 2: Event Desk (same Activity, different launch name)
		const eventEntry = {
			name: 'kingshot-event-desk',
			description: 'Launch the Kingshot Event Desk (admins)',
			type: 4,
			handler: 2,
			integration_types: [0],
			contexts: [0, 1, 2],
		};
		const body = [...commands, arcadeEntry, eventEntry];
		console.log(`Registering ${commands.length} chat command(s) + 2 entry points...`);
		const data = await rest.put(Routes.applicationCommands(process.env.CLIENTID), {
			body
		});
		console.log(`Registered ${data.length} application command(s).`);
		console.log('[OK] App Launcher now has Kingshot Arcade + Kingshot Event Desk.');
	} catch (error) {
		console.error('[X] Failed to register Discord commands:', error);
		process.exitCode = 1;
	}
})();
