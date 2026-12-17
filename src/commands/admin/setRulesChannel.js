const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { db } = require('../../services/firebase');
const configCache = require('../../services/configCache');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('setruleschannel')
        .setDescription('Définit le salon règlement pour le mentionner dans le bienvenue')
        .addChannelOption(option => option.setName('channel').setDescription('Le salon règlement').setRequired(true))
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .setDMPermission(false),
    async execute(interaction) {
        if (!interaction.guild) {
            return interaction.reply({ content: '❌ Cette commande ne peut être utilisée que dans un serveur.', flags: [64] });
        }
        const channel = interaction.options.getChannel('channel');
        const guildId = interaction.guild.id;
        await db.collection('guilds').doc(guildId).collection('config').doc('channels').set({ rulesChannelId: channel.id }, { merge: true });
        configCache.invalidate(guildId, 'channels');
        await interaction.reply({ content: `✅ Salon règlement défini sur <#${channel.id}>.`, flags: [64] });
    },
};
