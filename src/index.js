const { Client, GatewayIntentBits, Collection, Partials, Events } = require('discord.js');
require('dotenv').config();
const fs = require('fs');
const path = require('path');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildVoiceStates,
    ],
    // Partials pour s'assurer que les mentions peuvent être résolues
    partials: [
        Partials.User,
        Partials.GuildMember,
        Partials.Channel,
        Partials.Message,
    ],
});

const { initMusic } = require('./services/music');
const { initNotifications } = require('./services/notifications');
const WerewolfManager = require('./systems/werewolf/index');

client.commands = new Collection();
client.shoukaku = initMusic(client);
client.werewolf = new WerewolfManager(client);

// Load Commands
const foldersPath = path.join(__dirname, 'commands');
const commandFolders = fs.readdirSync(foldersPath);

for (const folder of commandFolders) {
    const commandsPath = path.join(foldersPath, folder);
    const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));
    for (const file of commandFiles) {
        const filePath = path.join(commandsPath, file);
        const command = require(filePath);
        if ('data' in command && 'execute' in command) {
            client.commands.set(command.data.name, command);
        } else {
            console.log(`[WARNING] The command at ${filePath} is missing a required "data" or "execute" property.`);
        }
    }
}

// Load Events
const eventsPath = path.join(__dirname, 'events');
const eventFiles = fs.readdirSync(eventsPath).filter(file => file.endsWith('.js'));

for (const file of eventFiles) {
    const filePath = path.join(eventsPath, file);
    const event = require(filePath);
    if (event.once) {
        client.once(event.name, (...args) => event.execute(...args));
    } else {
        client.on(event.name, (...args) => event.execute(...args));
    }
}

const { cleanupExpiredChallenges } = require('./systems/challenges');
const { initGiveaways } = require('./systems/giveaways');
const { startServer } = require('./api/server');

// Démarrage du serveur Web IMMÉDIAT (Important pour Render)
startServer(client);

client.once(Events.ClientReady, () => {
    console.log(`[Bot] Logged in as ${client.user.tag}!`);

    // Initialisations au démarrage
    cleanupExpiredChallenges(client);
    initGiveaways(client);
    client.werewolf.initGames();
    initNotifications(client);

    // Restauration des files d'attente musicales après connexion Lavalink
    setTimeout(() => {
        const { resumeQueues } = require('./services/music');
        resumeQueues(client).catch(err => console.error('[Music] Error resuming queues:', err));
    }, 5000);

    // Nettoyage toutes les 15 minutes
    setInterval(() => {
        cleanupExpiredChallenges(client);
    }, 15 * 60 * 1000);
});

// Sécurité Processus (Évite les crashs sur Render)
process.on('unhandledRejection', (reason, promise) => {
    console.error('[CRITICAL] Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (err) => {
    console.error('[CRITICAL] Uncaught Exception:', err);
});

client.login(process.env.DISCORD_TOKEN);
