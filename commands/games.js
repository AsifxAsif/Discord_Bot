const {
	SlashCommandBuilder,
	EmbedBuilder,
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
} = require('discord.js');
module.exports = {
	data: new SlashCommandBuilder().setName('games').setDescription('Open the Kingshot Arcade'),
	async execute(interaction) {
		try {
			// Directly launch the Activity; Discord will open your Activity interface
			await interaction.launchActivity();
		} catch (e) {
			// If launch fails (e.g., user not in voice channel), give a clear hint
			await interaction.reply({
				content: 'Could not launch the Activity. Make sure you are **in a voice channel** and that Activities are enabled for this app.',
				ephemeral: true,
			});
		}
	},
};
module.exports.handleGamesUI = async function handleGamesUI() {
	return false;
};
