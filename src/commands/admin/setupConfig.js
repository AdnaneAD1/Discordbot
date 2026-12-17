const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { db } = require('../../services/firebase');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('setupconfig')
        .setDescription('Configure les salons, rôles et paliers d\'XP du serveur')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .setDMPermission(false)
        .addChannelOption(option => option.setName('welcome_channel').setDescription('Salon pour les messages de bienvenue'))
        .addChannelOption(option => option.setName('rules_channel').setDescription('Salon pour le règlement'))
        .addRoleOption(option => option.setName('unverified_role').setDescription('Rôle pour les nouveaux (non vérifiés)'))
        .addRoleOption(option => option.setName('member_role').setDescription('Rôle pour les membres vérifiés'))
        .addStringOption(option => option.setName('server_name').setDescription('Nom personnalisé du serveur'))
        .addStringOption(option => option.setName('color').setDescription('Couleur des embeds en HEX (ex: #FF0000)'))
        .addChannelOption(option => option.setName('giveaway_channel').setDescription('Salon pour les annonces de giveaways'))
        .addChannelOption(option => option.setName('music_channel').setDescription('Salon vocal par défaut pour la musique'))
        .addChannelOption(option => option.setName('music_text_channel').setDescription('Salon textuel EXCLUSIF pour les commandes de musique'))
        .addChannelOption(option => option.setName('werewolf_channel').setDescription('Salon pour le jeu Loup-Garou'))
        .addChannelOption(option => option.setName('rank_up_channel').setDescription('Salon pour les annonces de passage de grade'))
        .addChannelOption(option => option.setName('ticket_category').setDescription('Catégorie pour la création des tickets (Salons)'))
        .addRoleOption(option => option.setName('staff_role').setDescription('Rôle ayant accès aux tickets de support'))
        .addIntegerOption(option => option.setName('werewolf_timer').setDescription('Durée du compte à rebours (secondes)'))
        .addIntegerOption(option => option.setName('xp_veteran').setDescription('XP requis pour le grade Vétéran'))
        .addIntegerOption(option => option.setName('xp_elite').setDescription('XP requis pour le grade Élite'))
        .addIntegerOption(option => option.setName('xp_pro').setDescription('XP requis pour le grade Pro'))
        .addIntegerOption(option => option.setName('xp_maitre').setDescription('XP requis pour le grade Maître'))
        .addIntegerOption(option => option.setName('xp_grand_maitre').setDescription('XP requis pour le grade Grand Maître'))
        .addIntegerOption(option => option.setName('xp_legendaire').setDescription('XP requis pour le grade Légendaire')),
    async execute(interaction) {
        if (!interaction.guild) {
            return interaction.reply({ content: '❌ Cette commande ne peut être utilisée que dans un serveur.', flags: [64] });
        }

        await interaction.deferReply();
        const guildId = interaction.guild.id;
        const guildConfigRef = db.collection('guilds').doc(guildId).collection('config');

        const options = {
            welcomeChannel: interaction.options.getChannel('welcome_channel'),
            rulesChannel: interaction.options.getChannel('rules_channel'),
            unverifiedRole: interaction.options.getRole('unverified_role'),
            memberRole: interaction.options.getRole('member_role'),
            serverName: interaction.options.getString('server_name'),
            color: interaction.options.getString('color'),
            giveawayChannel: interaction.options.getChannel('giveaway_channel'),
            musicChannel: interaction.options.getChannel('music_channel'),
            musicTextChannel: interaction.options.getChannel('music_text_channel'),
            rankUpChannel: interaction.options.getChannel('rank_up_channel'),
            werewolfChannel: interaction.options.getChannel('werewolf_channel'),
            werewolfTimer: interaction.options.getInteger('werewolf_timer'),
            ticketCategory: interaction.options.getChannel('ticket_category'),
            staffRole: interaction.options.getRole('staff_role'),
            xpVeteran: interaction.options.getInteger('xp_veteran'),
            xpElite: interaction.options.getInteger('xp_elite'),
            xpPro: interaction.options.getInteger('xp_pro'),
            xpMaitre: interaction.options.getInteger('xp_maitre'),
            xpGrandMaitre: interaction.options.getInteger('xp_grand_maitre'),
            xpLegendaire: interaction.options.getInteger('xp_legendaire'),
        };

        const updates = [];

        if (options.welcomeChannel) {
            await guildConfigRef.doc('channels').set({ welcomeChannelId: options.welcomeChannel.id }, { merge: true });
            updates.push(`✅ Bienvenue : <#${options.welcomeChannel.id}>`);
        }

        if (options.rulesChannel) {
            await guildConfigRef.doc('channels').set({ rulesChannelId: options.rulesChannel.id }, { merge: true });
            updates.push(`✅ Règlement : <#${options.rulesChannel.id}>`);
        }

        if (options.serverName) {
            await guildConfigRef.doc('general').set({ serverName: options.serverName }, { merge: true });
            updates.push(`✅ Nom du serveur : **${options.serverName}**`);
        }

        if (options.color) {
            if (/^#[0-9A-Fa-f]{6}$/.test(options.color)) {
                await guildConfigRef.doc('general').set({ color: options.color }, { merge: true });
                updates.push(`✅ Couleur des embeds : **${options.color}**`);
            } else {
                updates.push(`⚠️ Couleur ignorée (format HEX invalide, ex: \`#FF0000\`)`);
            }
        }

        if (options.giveawayChannel) {
            await guildConfigRef.doc('channels').set({ giveawayChannelId: options.giveawayChannel.id }, { merge: true });
            updates.push(`✅ Giveaways : <#${options.giveawayChannel.id}>`);
        }

        if (options.werewolfChannel) {
            await guildConfigRef.doc('channels').set({ werewolfChannelId: options.werewolfChannel.id }, { merge: true });
            updates.push(`✅ Loup-Garou : <#${options.werewolfChannel.id}>`);

            const GameInfo = require('../../systems/werewolf/GameInfo');
            await GameInfo.sendAll(options.werewolfChannel);
        }

        if (options.werewolfTimer) {
            await guildConfigRef.doc('werewolf').set({ timer: options.werewolfTimer }, { merge: true });
            updates.push(`✅ Timer Loup-Garou : **${options.werewolfTimer}s**`);
        }

        if (options.ticketCategory) {
            await guildConfigRef.doc('tickets').set({ categoryId: options.ticketCategory.id }, { merge: true });
            updates.push(`✅ Catégorie Tickets : **${options.ticketCategory.name}**`);
        }

        if (options.staffRole) {
            await guildConfigRef.doc('tickets').set({ staffRoleId: options.staffRole.id }, { merge: true });
            updates.push(`✅ Rôle Staff : <@&${options.staffRole.id}>`);
        }

        if (options.musicChannel) {
            await guildConfigRef.doc('channels').set({ defaultVoiceChannelId: options.musicChannel.id }, { merge: true });
            updates.push(`✅ Salon Vocal Musique : <#${options.musicChannel.id}>`);
        }

        if (options.musicTextChannel) {
            await guildConfigRef.doc('channels').set({ musicTextChannelId: options.musicTextChannel.id }, { merge: true });
            updates.push(`✅ Salon Textuel Musique : <#${options.musicTextChannel.id}>`);
        }

        if (options.rankUpChannel) {
            await guildConfigRef.doc('channels').set({ rankUpChannelId: options.rankUpChannel.id }, { merge: true });
            updates.push(`✅ Salon Grades : <#${options.rankUpChannel.id}>`);
        }

        if (options.unverifiedRole) {
            await guildConfigRef.doc('roles').set({ unverifiedRoleId: options.unverifiedRole.id }, { merge: true });
            updates.push(`✅ Rôle Non-Vérifié : <@&${options.unverifiedRole.id}>`);
        }

        if (options.memberRole) {
            await guildConfigRef.doc('roles').set({ memberRoleId: options.memberRole.id }, { merge: true });
            updates.push(`✅ Rôle Membre : <@&${options.memberRole.id}>`);
        }
        // Handle XP Grades customization
        if (options.xpVeteran || options.xpElite || options.xpPro || options.xpMaitre || options.xpGrandMaitre || options.xpLegendaire) {
            const gradesDoc = await guildConfigRef.doc('grades').get();
            let currentGrades = (gradesDoc.exists && Array.isArray(gradesDoc.data().paliers)) ? gradesDoc.data().paliers : [
                { name: "Recrue", xp: 0 },
                { name: "Vétéran", xp: 200 },
                { name: "Élite", xp: 600 },
                { name: "Pro", xp: 1200 },
                { name: "Maître", xp: 2500 },
                { name: "Grand Maître", xp: 5000 },
                { name: "Légendaire", xp: 10000 }
            ];

            const setGradeXp = (name, xpVal) => {
                if (xpVal === null || xpVal === undefined) return;
                const entry = currentGrades.find(g => g.name === name);
                if (entry) entry.xp = xpVal;
                else currentGrades.push({ name, xp: xpVal });
            };

            setGradeXp("Vétéran", options.xpVeteran);
            setGradeXp("Élite", options.xpElite);
            setGradeXp("Pro", options.xpPro);
            setGradeXp("Maître", options.xpMaitre);
            setGradeXp("Grand Maître", options.xpGrandMaitre);
            setGradeXp("Légendaire", options.xpLegendaire);

            await guildConfigRef.doc('grades').set({ paliers: currentGrades }, { merge: true });
            updates.push(`✅ Paliers d'XP mis à jour`);
        }

        if (updates.length === 0) {
            return interaction.editReply({ content: '❌ Aucune option modifiée.' });
        }

        // Invalider le cache pour ce serveur
        const configCache = require('../../services/configCache');
        configCache.invalidate(interaction.guild.id, 'general');
        configCache.invalidate(interaction.guild.id, 'channels');
        configCache.invalidate(interaction.guild.id, 'werewolf');
        configCache.invalidate(interaction.guild.id, 'tickets');
        configCache.invalidate(interaction.guild.id, 'roles');
        configCache.invalidate(interaction.guild.id, 'grades');

        const setupEmbed = new EmbedBuilder()
            .setColor('#2ecc71')
            .setTitle('⚙️ CONFIGURATION SERVEUR')
            .setDescription(updates.join('\n'))
            .setTimestamp();

        await interaction.editReply({ embeds: [setupEmbed] });
    },
};
