const {
	SlashCommandBuilder,
	EmbedBuilder,
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
} = require('discord.js');
module.exports = {
	data: new SlashCommandBuilder().setName('games').setDescription('Open the Kingshot Arcade — a lobby of browser games'),
	async execute(interaction) {
		const activityUrl = process.env.ACTIVITY_URL || 'https://discord.com/activities';
		const embed = new EmbedBuilder().setColor(0x1f6feb).setTitle('🕹️ Kingshot Arcade').setDescription(
			['A curated lobby of browser games. **Click Launch** to open the Arcade Activity.', '', '> Games open in your browser — no accounts, no installs.', ].join('\n')).setFooter({
			text: 'Kingshot Arcade'
		});
		const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('g:launch').setLabel('Launch Arcade').setEmoji('🕹️').setStyle(ButtonStyle.Primary));
		await interaction.reply({
			embeds: [embed],
			components: [row],
			ephemeral: false
		});
	},
};
/* handled from index.js when customId starts with "g:" */
module.exports.handleGamesUI = async function handleGamesUI(interaction) {
	if (interaction.isButton() && interaction.customId === 'g:launch') {
		// In a real Activity setup, Discord's launcher handles this.
		// This button just reminds the user where to click.
		await interaction.reply({
			content: 'Open **Discord → App Launcher → Kingshot Arcade** to launch the lobby. ' + '(Activities open inside Discord, not in a normal browser tab.)',
			ephemeral: true,
		});
		return true;
	}
	return false;
};
