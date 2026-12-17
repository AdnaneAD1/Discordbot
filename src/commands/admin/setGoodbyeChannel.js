const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { db } = require('../../services/firebase');
const configCache = require('../../services/configCache');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('setgoodbyechannel')
        .setDescription('Définit le salon des messages d\'au revoir')
        .addChannelOption(option => option.setName('channel').setDescription('Le salon à utiliser').setRequired(true))
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .setDMPermission(false),
    async execute(interaction) {
        if (!interaction.guild) {
            return interaction.reply({ content: '❌ Cette commande ne peut être utilisée que dans un serveur.', flags: [64] });
        }
        const channel = interaction.options.getChannel('channel');
        const guildId = interaction.guild.id;
        await db.collection('guilds').doc(guildId).collection('config').doc('channels').set({ goodbyeChannelId: channel.id }, { merge: true });
        configCache.invalidate(guildId, 'channels');
        await interaction.reply({ content: `✅ Salon de départ défini sur <#${channel.id}>.`, flags: [64] });
    },
};
