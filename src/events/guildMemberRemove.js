const { Events, EmbedBuilder } = require('discord.js');
const { db } = require('../services/firebase');

module.exports = {
    name: Events.GuildMemberRemove,
    async execute(member) {
        if (!member || !member.guild || !member.user) return;
        console.log(`Member left: ${member.user.tag || member.user.username}`);

        // Fetch config from Firebase
        const guildId = member.guild.id;
        const guildConfigRef = db.collection('guilds').doc(guildId).collection('config');

        const config = (await guildConfigRef.doc('channels').get()).data();
        const general = (await guildConfigRef.doc('general').get()).data() || {};
        const embedColor = general.embedColor || general.color || '#ff4757';

        // Goodbye message
        if (config && config.goodbyeChannelId) {
            const channel = member.guild.channels.cache.get(config.goodbyeChannelId) ||
                await member.guild.channels.fetch(config.goodbyeChannelId).catch(() => null);
            if (channel) {
                const leaveEmbed = new EmbedBuilder()
                    .setColor(embedColor)
                    .setTitle(`Au revoir !`)
                    .setDescription(`**${member.user.username}** nous a quittés. À bientôt j'espère !`)
                    .setThumbnail(member.user.displayAvatarURL({ size: 512 }))
                    .setTimestamp();

                await channel.send({ embeds: [leaveEmbed] }).catch(err => {
                    console.error(`[GuildMemberRemove] Impossible d'envoyer le message d'au revoir:`, err.message);
                });
            }
        }
    },
};
