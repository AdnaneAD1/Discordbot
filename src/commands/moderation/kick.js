const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { db } = require('../../services/firebase');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('kick')
        .setDescription('Expulse un membre du serveur')
        .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
        .setDMPermission(false)
        .addUserOption(option => option.setName('user').setDescription('Le membre à expulser').setRequired(true))
        .addStringOption(option => option.setName('reason').setDescription('La raison')),
    async execute(interaction) {
        if (!interaction.guild) {
            return interaction.reply({ content: '❌ Cette commande ne peut être utilisée que dans un serveur.', flags: [64] });
        }
        const member = interaction.options.getMember('user');
        const reason = interaction.options.getString('reason') || 'Aucune raison fournie';

        if (!member) {
            return interaction.reply({ content: '❌ Membre introuvable sur ce serveur.', flags: [64] });
        }

        if (member.id === interaction.user.id) {
            return interaction.reply({ content: '❌ Tu ne peux pas t\'expulser toi-même.', flags: [64] });
        }

        if (interaction.member.roles.highest.position <= member.roles.highest.position && interaction.guild.ownerId !== interaction.user.id) {
            return interaction.reply({ content: '❌ Tu ne peux pas expulser un membre ayant un rôle égal ou supérieur au tien.', flags: [64] });
        }

        if (!member.kickable) {
            return interaction.reply({ content: '❌ Je ne peux pas expulser ce membre.', flags: [64] });
        }

        await member.kick(reason);

        // Log to DB
        await db.collection('mod_logs').add({
            userId: member.id,
            username: member.user.username,
            action: 'KICK',
            reason: reason,
            moderatorId: interaction.user.id,
            createdAt: new Date(),
        });

        await interaction.reply({ content: `✅ ${member.user.tag} a été expulsé avec succès.`, flags: [64] });
    },
};
