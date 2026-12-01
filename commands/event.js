const {
	SlashCommandBuilder,
	PermissionFlagsBits
} = require('discord.js');

function isAdmin(interaction) {
	if (!interaction.inGuild()) return false;
	const uid = interaction.user.id;
	return (
		(process.env.OWNER_USER_ID && uid === process.env.OWNER_USER_ID) || (process.env.ERRORADMINUSERID && uid === process.env.ERRORADMINUSERID) || interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) || interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild));
}
module.exports = {
	aliases: ['event'],
	data: new SlashCommandBuilder().setName('eventdesk').setDescription('Open the Kingshot Event Desk inside the Activity (admins)').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
	async execute(interaction) {
		if (!isAdmin(interaction)) {
			return interaction.reply({
				content: 'Admins only.',
				ephemeral: true
			});
		}
		try {
			// launchActivity MUST be the first response. It opens the Activity at the URL mapping root.
			// The frontend reads ?view=eventdesk (passed via local storage hint) and starts on Event Desk.
			await interaction.launchActivity();
		} catch (e) {
			// Preconditions failed (not in voice, activities disabled, etc.)
			const msg = 'Could not launch the Activity. Make sure you are **in a voice channel** and Activities are enabled for this app.';
			if (interaction.replied || interaction.deferred) {
				await interaction.followUp({
					content: msg,
					ephemeral: true
				}).catch(() => {});
			} else {
				await interaction.reply({
					content: msg,
					ephemeral: true
				}).catch(() => {});
			}
		}
	},
};
module.exports.handleEventUI = async function handleEventUI() {
	return false;
};
