const {
	SlashCommandBuilder,
	EmbedBuilder,
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	PermissionFlagsBits,
} = require('discord.js');
const {
	errorEmbed
} = require('../lib/ui');

function isAdmin(interaction) {
	if (!interaction.inGuild()) return false;
	const uid = interaction.user.id;
	if (process.env.OWNER_USER_ID && uid === process.env.OWNER_USER_ID) return true;
	if (process.env.ERRORADMINUSERID && uid === process.env.ERRORADMINUSERID) return true;
	return (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) || interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild));
}
module.exports = {
	data: new SlashCommandBuilder().setName('eventdesk').setDescription('Open the Kingshot Event Desk (admins only)').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
	async execute(interaction) {
		if (!isAdmin(interaction)) {
			return interaction.reply({
				embeds: [errorEmbed('Admins only', 'You need **Manage Server** to use the Event Desk.')],
				ephemeral: true,
			});
		}
		const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle('🗓️ Kingshot Event Desk').setDescription(
			['Manage **event reminders** and **scheduled event blogs** from one place.', '', '• Create one-time, daily, weekly, or monthly reminders', '• Add multiple offsets (e.g. 60m + 10m before)', '• Schedule blog posts with mentions', '', '> This panel is only visible to server admins.', ].join('\n')).setFooter({
			text: 'Event Desk • Admin'
		});
		const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('event:open').setLabel('Open Event Desk').setEmoji('🗓️').setStyle(ButtonStyle.Secondary));
		await interaction.reply({
			embeds: [embed],
			components: [row],
			ephemeral: true
		});
	},
};
/* handled from index.js when customId starts with "event:" */
module.exports.handleEventUI = async function handleEventUI(interaction) {
	const uid = interaction.user.id;
	const admin = (process.env.OWNER_USER_ID && uid === process.env.OWNER_USER_ID) || (process.env.ERRORADMINUSERID && uid === process.env.ERRORADMINUSERID) || interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) || interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
	if (!admin) {
		const payload = {
			embeds: [errorEmbed('Admins only', 'You do not have permission to use the Event Desk.')],
			ephemeral: true,
		};
		if (interaction.deferred || interaction.replied) {
			await interaction.followUp(payload).catch(() => {});
		} else {
			await interaction.reply(payload).catch(() => {});
		}
		return true;
	}
	// Dispatch by suffix so the reminder flow is always acknowledged exactly once.
	if (interaction.isButton()) {
		switch (interaction.customId) {
			case 'event:open':
				// <-- replace this with your existing Event Desk UI (reminder list + create buttons)
				await interaction.reply({
					content: 'Event Desk opened. (Wire in your reminder list / create buttons here.)',
					ephemeral: true,
				});
				return true;
			case 'event:create': {
				const modal = new ModalBuilder().setCustomId('event:create_modal').setTitle('Create Event Reminder');
				// ... add input components ...
				await interaction.showModal(modal);
				return true;
			}
			// Example: show a modal
			// await interaction.showModal(...)
			return true;
			default:
				return false;
		}
	}
	if (interaction.isStringSelectMenu() || interaction.isChannelSelectMenu()) {
		// Defer FIRST so Discord never times out and closes the component.
		if (!interaction.deferred && !interaction.replied) {
			await interaction.deferUpdate().catch(() => {});
		}
		// ...handle your select menu...
		return true;
	}
	if (interaction.isModalSubmit()) {
		if (!interaction.deferred && !interaction.replied) {
			await interaction.deferReply({
				ephemeral: true
			}).catch(() => {});
		}
		// ...handle your modal submit...
		return true;
	}
	return false;
};
