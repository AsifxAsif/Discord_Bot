const {
	SlashCommandBuilder,
	EmbedBuilder,
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	PermissionFlagsBits,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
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
		const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle('🗓️ Kingshot Event Desk').setDescription('Manage **event reminders** and **scheduled event blogs** from one place.').setFooter({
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
module.exports.handleEventUI = async function handleEventUI(interaction) {
	const uid = interaction.user.id;
	const admin = (process.env.OWNER_USER_ID && uid === process.env.OWNER_USER_ID) || (process.env.ERRORADMINUSERID && uid === process.env.ERRORADMINUSERID) || interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) || interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
	if (!admin) {
		const payload = {
			embeds: [errorEmbed('Admins only', 'You do not have permission.')],
			ephemeral: true
		};
		if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
		else await interaction.reply(payload).catch(() => {});
		return true;
	}
	if (interaction.isButton()) {
		switch (interaction.customId) {
			case 'event:open':
				await interaction.reply({
					content: 'Event Desk opened.',
					ephemeral: true
				});
				return true;
			case 'event:create': {
				// ✅ Actually create and display the modal
				const modal = new ModalBuilder().setCustomId('event:create_modal').setTitle('Create Event Reminder');
				const nameInput = new TextInputBuilder().setCustomId('event_name').setLabel('Event name').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100);
				const timeInput = new TextInputBuilder().setCustomId('event_time').setLabel('Time (UTC, HH:MM)').setStyle(TextInputStyle.Short).setRequired(true).setPlaceholder('20:00');
				const offsetsInput = new TextInputBuilder().setCustomId('event_offsets').setLabel('Reminder offsets (minutes, comma-separated)').setStyle(TextInputStyle.Short).setRequired(true).setPlaceholder('60,10');
				const channelInput = new TextInputBuilder().setCustomId('event_channel').setLabel('Channel ID').setStyle(TextInputStyle.Short).setRequired(true);
				modal.addComponents(new ActionRowBuilder().addComponents(nameInput), new ActionRowBuilder().addComponents(timeInput), new ActionRowBuilder().addComponents(offsetsInput), new ActionRowBuilder().addComponents(channelInput), );
				// ⚠️ showModal must be the FIRST response, cannot defer/reply before this
				await interaction.showModal(modal);
				return true;
			}
			default:
				return false;
		}
	}
	if (interaction.isModalSubmit()) {
		if (interaction.customId === 'event:create_modal') {
			await interaction.deferReply({
				ephemeral: true
			}).catch(() => {});
			const name = interaction.fields.getTextInputValue('event_name');
			const time = interaction.fields.getTextInputValue('event_time');
			const offsets = interaction.fields.getTextInputValue('event_offsets');
			const channelId = interaction.fields.getTextInputValue('event_channel');
			// TODO: call your reminders creation function with these values
			await interaction.editReply({
				content: `Created reminder: **${name}** at ${time} UTC, offsets: ${offsets}, channel: <#${channelId}>`
			});
			return true;
		}
	}
	if (interaction.isStringSelectMenu() || interaction.isChannelSelectMenu()) {
		if (!interaction.deferred && !interaction.replied) await interaction.deferUpdate().catch(() => {});
		return true;
	}
	return false;
};
