const Role = require('../Role');
const { EmbedBuilder } = require('discord.js');

class Mentalist extends Role {
    constructor() {
        super('mentalist', 'Mentaliste', '🧠', 'Chaque nuit, vous analysez l\'atmosphère. Vous découvrez si le vote des loups était "divisé" ou "unanime".', 'VILLAGE');
    }

    async onNight(game, player, unixTimestamp, thread) {
        // Le Mentaliste reçoit son information durant NIGHT_RESOLUTION (après le vote des loups)
        if (game.state !== 'NIGHT_RESOLUTION' || !thread) return;

        const isUnanimous = Boolean(game.isWolfUnanimous);
        const embed = new EmbedBuilder()
            .setTitle('🧠 Perception du Mentaliste')
            .setDescription(
                isUnanimous
                    ? '🔮 **L\'atmosphère est lourde et harmonieuse...** Les loups se sont mis d\'accord à **l\'unanimité** cette nuit.'
                    : '🔮 **L\'atmosphère est agitée et tendue...** Le vote des loups a été **divisé** cette nuit.'
            )
            .setColor('#9b59b6');

        try {
            await thread.send({ content: `<@${player.id}>`, embeds: [embed] });
        } catch (e) {
            console.error(`Failed to send Mentalist info to ${player.id}:`, e);
        }
    }
}

module.exports = Mentalist;
