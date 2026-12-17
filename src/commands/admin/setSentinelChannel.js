const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { db } = require('../../services/firebase');
const configCache = require('../../services/configCache');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('setsentinelchannel')
        .setDescription('Définit le salon où l\'IA Sentinel enverra les alertes de toxicité')
        .addChannelOption(option =>
            option.setName('channel')
                .setDescription('Le salon d\'alerte')
                .addChannelTypes(ChannelType.GuildText)
                .setRequired(true))
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .setDMPermission(false),
    async execute(interaction) {
        if (!interaction.guild) {
            return interaction.reply({ content: '❌ Cette commande ne peut être utilisée que dans un serveur.', flags: [64] });
        }
        const channel = interaction.options.getChannel('channel');
        const guildId = interaction.guild.id;

        await db.collection('guilds').doc(guildId).collection('config').doc('moderation').set({
            alertChannelId: channel.id
        }, { merge: true });
        configCache.invalidate(guildId, 'moderation');

        await interaction.reply({
            content: `✅ Salon d'alerte Sentinel défini sur <#${channel.id}> !`,
            flags: [64]
        });
    },
};
