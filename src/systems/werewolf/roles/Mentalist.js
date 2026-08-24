const Role = require('../Role');
const { EmbedBuilder } = require('discord.js');

class Mentalist extends Role {
    constructor() {
        super('mentalist', 'Mentaliste', '🧠', 'Chaque nuit, vous analysez l\'atmosphère. Vous découvrez si le vote des loups était "divisé" ou "unanime".', 'VILLAGE');
    }

    async onNight(game, player, unixTimestamp, thread) {
        // Le Mentaliste reçoit l'information via triggerNightResolutionInteractions()
        // après que les loups aient voté. Ce onNight() est un point d'entrée pour la nuit normale.
        // L'info réelle est envoyée dans Game.triggerNightResolutionInteractions().
    }
}

module.exports = Mentalist;
