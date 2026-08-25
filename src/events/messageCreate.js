const { Events } = require('discord.js');
const { addXP } = require('../systems/xp');
const { checkMessage } = require('../systems/moderation');
const { checkToxicity } = require('../systems/sentinel');

// Cooldown to prevent spam XP (1 minute)
const xpCooldowns = new Set();

module.exports = {
    name: Events.MessageCreate,
    async execute(message) {
        if (message.author.bot || !message.guild) return;

        // 1. Moderation System (Priority)
        const moderated = await checkMessage(message);
        if (moderated) return;

        // 2. Loup-Garou : Empêcher les morts de parler dans le fil du village
        if (message.channel.isThread?.() && message.client.werewolf) {
            const game = message.client.werewolf.getGameByThreadId(message.channel.id);
            if (game && game.thread?.id === message.channel.id && game.state !== 'LOBBY' && game.state !== 'END') {
                const player = game.players.get(message.author.id);
                if (player && !player.isAlive) {
                    await message.delete().catch(() => {});
                    const warn = await message.channel.send(`🔇 <@${message.author.id}> **Les morts ne parlent pas !** Tu peux commenter la partie dans le 👻 **Cimetière**.`);
                    setTimeout(() => warn.delete().catch(() => {}), 5000);
                    return;
                }
            }
        }

        // 3. IA Sentinel (Silence analysis)
        checkToxicity(message).catch(err => console.error('[Sentinel] Error:', err));

        // 3. XP System logic
        if (!xpCooldowns.has(message.author.id)) {
            const { getXpMultiplier } = require('../services/subscriptions');
            const multiplier = await getXpMultiplier(message.author.id);

            const baseAmount = Math.floor(Math.random() * 11) + 15; // 15-25 XP
            const xpAmount = Math.round(baseAmount * multiplier);

            await addXP(message.member, xpAmount, 'message');

            xpCooldowns.add(message.author.id);
            setTimeout(() => xpCooldowns.delete(message.author.id), 60000);
        }
    },
};
