const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { db } = require('../../services/firebase');
const configCache = require('../../services/configCache');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('setdefaultrole')
        .setDescription('Définit le rôle donné automatiquement à l\'arrivée (ex: Novice)')
        .addRoleOption(option => option.setName('role').setDescription('Le rôle par défaut').setRequired(true))
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .setDMPermission(false),
    async execute(interaction) {
        if (!interaction.guild) {
            return interaction.reply({ content: '❌ Cette commande ne peut être utilisée que dans un serveur.', flags: [64] });
        }
        const role = interaction.options.getRole('role');
        const guildId = interaction.guild.id;
        await db.collection('guilds').doc(guildId).collection('config').doc('roles').set({ defaultRoleId: role.id }, { merge: true });
        configCache.invalidate(guildId, 'roles');
        await interaction.reply({ content: `✅ Rôle par défaut défini sur **${role.name}**.`, flags: [64] });
    },
};
