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
	return interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) || interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
}
module.exports = {
	data: new SlashCommandBuilder().setName('eventdesk').setDescription('Open the Kingshot Event Desk (admins only)').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
	async execute(interaction) {
		if (!isAdmin(interaction)) {
			return interaction.reply({
				embeds: [errorEmbed('Admins only', 'Need Manage Server.')],
				ephemeral: true
			});
		}
		const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle('🗓️ Event Desk').setDescription('Manage reminders and scheduled blogs.').setFooter({
			text: 'Admin only'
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
			embeds: [errorEmbed('Admins only', 'No permission.')],
			ephemeral: true
		};
		if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
		else await interaction.reply(payload).catch(() => {});
		return true;
	}
	if (interaction.isButton()) {
		if (interaction.customId === 'event:create') {
			// ⚠️ showModal 必须是按钮交互的第一个响应，不能前面加 defer/reply
			const modal = new ModalBuilder().setCustomId('event:create_modal').setTitle('Create Event Reminder');
			modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('event_name').setLabel('Event name').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)), new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('event_time').setLabel('Time (UTC, HH:MM)').setStyle(TextInputStyle.Short).setRequired(true).setPlaceholder('20:00')), new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('event_offsets').setLabel('Offsets (min, comma-separated)').setStyle(TextInputStyle.Short).setRequired(true).setPlaceholder('60,10')), new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('event_channel').setLabel('Channel ID').setStyle(TextInputStyle.Short).setRequired(true)), );
			await interaction.showModal(modal);
			return true;
		}
		if (interaction.customId === 'event:open') {
			await interaction.reply({
				content: 'Event Desk opened.',
				ephemeral: true
			});
			return true;
		}
	}
	if (interaction.isModalSubmit() && interaction.customId === 'event:create_modal') {
		await interaction.deferReply({
			ephemeral: true
		}).catch(() => {});
		const name = interaction.fields.getTextInputValue('event_name');
		const time = interaction.fields.getTextInputValue('event_time');
		const offsets = interaction.fields.getTextInputValue('event_offsets');
		const channelId = interaction.fields.getTextInputValue('event_channel');
		// TODO: 调用你的 reminders 保存函数
		await interaction.editReply({
			content: `Created: **${name}** at ${time} UTC, offsets: ${offsets}, channel: <#${channelId}>`
		});
		return true;
	}
	if (interaction.isStringSelectMenu() || interaction.isChannelSelectMenu()) {
		if (!interaction.deferred && !interaction.replied) await interaction.deferUpdate().catch(() => {});
		return true;
	}
	return false;
};
