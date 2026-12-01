const {
	SlashCommandBuilder,
	EmbedBuilder,
	PermissionFlagsBits
} = require('discord.js');
module.exports = {
	data: new SlashCommandBuilder().setName('eventdesk').setDescription('Open the Kingshot Event Desk inside the Activity (admins)').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
	async execute(interaction) {
		const uid = interaction.user.id;
		const isAdmin = (process.env.OWNER_USER_ID && uid === process.env.OWNER_USER_ID) || (process.env.ERRORADMINUSERID && uid === process.env.ERRORADMINUSERID) || interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) || interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
		if (!isAdmin) {
			return interaction.reply({
				content: 'Admins only.',
				ephemeral: true
			});
		}
		const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle('🗓️ Kingshot Event Desk').setDescription('Open the Activity and click **Event Desk** in the header. Reminders post to the channel you pick, as normal messages.').setFooter({
			text: 'Admin only'
		});
		try {
			await interaction.launchActivity();
		} catch {
			await interaction.reply({
				embeds: [embed],
				ephemeral: true
			});
		}
	},
};
// Not used anymore — all Event Desk interactions happen inside the Activity.
module.exports.handleEventUI = async function handleEventUI() {
	return false;
};
