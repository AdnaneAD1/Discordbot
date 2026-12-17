const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, AttachmentBuilder } = require('discord.js');
const { db } = require('../../services/firebase');
const Player = require('./Player');
const path = require('path');
const fs = require('fs');
const { recordWerewolfGame } = require('../gameStats');
const { cachePlayersForMentions } = require('../../utils/mentions');

const THEMES = {
    default: { color: '#2b2d31', thumbnail: 'https://cdn-icons-png.flaticon.com/512/1993/1993290.png' },
    forest: { color: '#2ecc71', thumbnail: 'https://cdn-icons-png.flaticon.com/512/616/616430.png' },
    dark: { color: '#1a1a1a', thumbnail: 'https://cdn-icons-png.flaticon.com/512/3094/3094936.png' },
    bloody: { color: '#c0392b', thumbnail: 'https://cdn-icons-png.flaticon.com/512/10312/10312563.png' }
};

const ROLE_GUIDES = {
    'seer': {
        camp: '🛖 Villageois',
        actionType: '🔮 Nuit active',
        victoryObjective: 'Éliminer tous les Loups-Garous et menaces.',
        strategyTip: 'Sonde les joueurs discrets ou très influents. Ne te dévoile pas trop tôt pour ne pas être ciblée par les loups la nuit suivante !'
    },
    'witch': {
        camp: '🛖 Villageois',
        actionType: '🧪 Nuit active (Résolution)',
        victoryObjective: 'Éliminer tous les Loups-Garous et menaces.',
        strategyTip: 'Ta potion de vie est précieuse : garde-la pour un rôle clé ou pour toi-même. Ta potion de mort est irréversible, utilise-la avec certitude.'
    },
    'guard': {
        camp: '🛖 Villageois',
        actionType: '🛡️ Nuit active',
        victoryObjective: 'Éliminer tous les Loups-Garous et menaces.',
        strategyTip: 'Tu ne peux pas protéger la même personne deux nuits de suite. Alterne intelligemment entre le Maire, la Voyante supposée et toi-même.'
    },
    'hunter': {
        camp: '🛖 Villageois',
        actionType: '🔫 Réaction au décès',
        victoryObjective: 'Éliminer tous les Loups-Garous et menaces.',
        strategyTip: 'À ta mort, tu as le pouvoir d\'emporter un joueur dans la tombe. Observe attentivement les débats pour ne pas abattre un allié.'
    },
    'cupid': {
        camp: '🛖 Villageois (ou Couple)',
        actionType: '💘 Nuit 1 uniquement',
        victoryObjective: 'Faire triompher le Village (ou gagner en couple si tu as lié deux camps opposés).',
        strategyTip: 'Lie deux joueurs dont les destins seront scellés. Si tu lies un loup et un villageois, ils deviennent un camp solitaire.'
    },
    'elder': {
        camp: '🛖 Villageois',
        actionType: '👴 Passif (Double vie)',
        victoryObjective: 'Éliminer tous les Loups-Garous et menaces.',
        strategyTip: 'Tu survis à la première attaque des loups. Attention : si le village te vote par erreur, tous les villageois perdront leurs pouvoirs !'
    },
    'dictator': {
        camp: '🛖 Villageois',
        actionType: '👑 Jour (Usage unique)',
        victoryObjective: 'Éliminer tous les Loups-Garous et menaces.',
        strategyTip: 'Tu peux confisquer le vote du village pour éliminer seul un suspect. Utilise ce décret au moment le plus critique de la partie.'
    },
    'crow': {
        camp: '🛖 Villageois',
        actionType: '🐦 Nuit active',
        victoryObjective: 'Éliminer tous les Loups-Garous et menaces.',
        strategyTip: 'Chaque nuit, désigne un suspect pour lui coller 2 votes d\'office lors du conseil du jour.'
    },
    'mentalist': {
        camp: '🛖 Villageois',
        actionType: '🧠 Passif nocturne',
        victoryObjective: 'Éliminer tous les Loups-Garous et menaces.',
        strategyTip: 'Tu ressens les énergies de la nuit. Analyse les perturbations pour déduire si beaucoup de pouvoirs ont été activés.'
    },
    'gravedigger': {
        camp: '🛖 Villageois',
        actionType: '⚰️ Rapport nocturne passif',
        victoryObjective: 'Éliminer tous les Loups-Garous et menaces.',
        strategyTip: 'Chaque nuit, tu découvres le camp exact des morts de la veille. Utilise ces informations pour guider le village sans te faire repérer.'
    },
    'heir': {
        camp: '🛖 Villageois (au départ)',
        actionType: '📜 Nuit 1 (Désignation)',
        victoryObjective: 'Dépend du rôle hérité à la mort de ton mentor.',
        strategyTip: 'Choisis un joueur influent. S\'il meurt, tu reprendras l\'intégralité de ses pouvoirs et de son rôle.'
    },
    'wild_child': {
        camp: '🛖 Villageois (au départ)',
        actionType: '🏹 Nuit 1 (Modèle)',
        victoryObjective: 'Gagner avec le village... tant que ton modèle est en vie. Si ton modèle meurt, tu deviens Loup-Garou !',
        strategyTip: 'Choisis un modèle avec soin. Protège-le si tu veux rester villageois, ou laisse-le périr si tu veux rejoindre la meute.'
    },
    'villager': {
        camp: '🛖 Villageois',
        actionType: '⛏️ Vote & Débat',
        victoryObjective: 'Éliminer tous les Loups-Garous et menaces.',
        strategyTip: 'Tu n\'as pas de pouvoir magique, mais ta voix et ton vote sont capitaux. Analyse les comportements et débusque les mensonges !'
    },
    'werewolf': {
        camp: '🐺 Loups-Garous',
        actionType: '🐺 Nuit collective',
        victoryObjective: 'Dévorer tous les villageois et être en supériorité numérique.',
        strategyTip: 'Concerte-toi avec ta meute dans le salon secret des loups. De jour, joue le villageois modèle et ne sois ni trop discret ni trop agressif.'
    },
    'black_werewolf': {
        camp: '🐺 Loups-Garous',
        actionType: '🖤 Nuit collective + Infection unique',
        victoryObjective: 'Dévorer tous les villageois avec la meute.',
        strategyTip: 'Une fois par partie, tu peux infecter la victime des loups pour la transformer en loup. Choisis un rôle fort (comme la Voyante ou le Chasseur) !'
    },
    'white_werewolf': {
        camp: '⚪ Loup Blanc (Solo)',
        actionType: '⚪ Nuit collective + festin solitaire (nuits paires)',
        victoryObjective: 'Être le DERNIER survivant de toute la partie.',
        strategyTip: 'Chasse avec la meute au début, puis dévore un loup les nuits paires dès que possible pour rester le seul maître du village.'
    },
    'sorcerer': {
        camp: '🔮 Allié des Loups (Espion)',
        actionType: '🔮 Nuit active',
        victoryObjective: 'Faire gagner la meute des Loups-Garous.',
        strategyTip: 'Tu connais l\'identité des loups mais ils ignorent qui tu es. Utilise tes visions pour orienter le village vers de faux coupables !'
    },
    'pyromaniac': {
        camp: '🔥 Pyromane (Solo)',
        actionType: '🧴 Nuit active (Gaze ou Brûle)',
        victoryObjective: 'Être le DERNIER survivant de toute la partie.',
        strategyTip: 'Arrose discrètement 1 à 2 joueurs par nuit sans te faire remarquer, puis déclenche l\'embrasement quand un nombre suffisant de cibles est imbibé.'
    }
};

class Game {
    constructor(client, channel, host, manager, theme = 'default') {
        this.client = client;
        this.channel = channel;
        this.host = host;
        this.manager = manager;
        this.themeId = theme;
        this.theme = THEMES[theme] || THEMES.default;

        this.players = new Map(); // UserID -> Player
        this.playerThreads = new Map(); // UserID -> ThreadChannel (Universal Threads)
        this.state = 'LOBBY'; // LOBBY, NIGHT, DAY, VOTING, END
        this.thread = null; // Thread principal du jeu
        this.wolfThread = null; // Thread privé des loups
        this.deadThread = null; // Thread privé des spectateurs / morts (Cimetière)
        this.nightActions = {
            wolfVotes: new Map(), // VoterID -> TargetID
            wolfTargetId: null,
            seerTargetId: null,
            witchActions: { save: null, kill: null, skip: false },
            guardTargetId: null,
            cupidTargets: [], // [id1, id2]
            whiteWolfTargetId: null,
            crowTargetId: null,
            blackWolfInfectedId: null,
            pyroGasTargetIds: [],
            pyroAction: null, // 'GAS' or 'BURN'
        };
        this.isWolfUnanimous = false;
        this.turn = 0; // Tour actuel (incrémenté à 1 dès la Nuit 1 dans startNight)
        this.phase = 'LOBBY';
        this.mayorId = null; // ID du Maire élu
        this.logs = []; // Journal des événements
        this.recentDeadIds = []; // Liste des IDs des morts du cycle en cours (pour le Fossoyeur)
        this.customRoles = []; // Liste des IDs de rôles choisis manuellement
        this.roleActionMessages = new Map(); // UserID -> Message (Active action prompt)
        this.pendingHunter = false; // Pause le jeu en attendant le tir du Chasseur
        this.dayPending = false; // File d'attente pour startDay si bloqué par Chasseur
        this.hunterTimer = null; // Timer spécifique pour le Chasseur (indépendant du timer global)
        this.halfTimer = null; // Timer pour le rappel à mi-temps
        this.cleanupTimeout = null; // Timer de nettoyage des threads en fin de partie
        this.hasDictatorTakenOver = false; // Le Dictateur a-t-il pris le pouvoir ce jour ?

        // DB Ref for persistence
        this.dbRef = db.collection('werewolf_active_games').doc(this.channel.id);
    }

    async saveState() {
        try {
            const playersData = Array.from(this.players.values()).map(p => {
                const pData = {
                    id: p.id,
                    username: p.username,
                    roleId: p.role?.id || null,
                    isAlive: p.isAlive,
                    isProtected: p.isProtected,
                    isInfected: p.isInfected,
                    lover: p.lover || null,
                    isMayor: p.isMayor || false,
                    powerless: p.powerless || false
                };

                if (p.role) {
                    pData.roleState = {};
                    if (p.role.id === 'witch') {
                        pData.roleState.hasLifePotion = p.role.hasLifePotion;
                        pData.roleState.hasDeathPotion = p.role.hasDeathPotion;
                    } else if (p.role.id === 'heir') {
                        pData.roleState.targetId = p.role.targetId;
                    } else if (p.role.id === 'elder') {
                        pData.roleState.extraLife = p.role.extraLife;
                    } else if (p.role.id === 'dictator') {
                        pData.roleState.hasPower = p.role.hasPower;
                    } else if (p.role.id === 'black_werewolf') {
                        pData.roleState.hasInfectionPower = p.role.hasInfectionPower;
                    } else if (p.role.id === 'wild_child') {
                        pData.roleState.modelId = p.role.modelId;
                    }
                }
                return pData;
            });

            const playerThreadsData = {};
            for (const [playerId, thread] of this.playerThreads.entries()) {
                playerThreadsData[playerId] = thread?.id || null;
            }

            const wolfVotesObj = {};
            for (const [voterId, targetId] of this.nightActions.wolfVotes.entries()) {
                wolfVotesObj[voterId] = targetId;
            }

            const nightActionsData = {
                wolfVotes: wolfVotesObj,
                wolfTargetId: this.nightActions.wolfTargetId || null,
                seerTargetId: this.nightActions.seerTargetId || null,
                witchActions: this.nightActions.witchActions || { save: null, kill: null, skip: false },
                guardTargetId: this.nightActions.guardTargetId || null,
                cupidTargets: this.nightActions.cupidTargets || [],
                whiteWolfTargetId: this.nightActions.whiteWolfTargetId || null,
                crowTargetId: this.nightActions.crowTargetId || null,
                blackWolfInfectedId: this.nightActions.blackWolfInfectedId || null,
                pyroGasTargetIds: this.nightActions.pyroGasTargetIds || [],
                pyroAction: this.nightActions.pyroAction || null,
            };

            await this.dbRef.set({
                guildId: this.channel.guild.id,
                channelId: this.channel.id,
                hostId: this.host.id,
                state: this.state,
                phase: this.phase || this.state || 'LOBBY',
                turn: this.turn,
                players: playersData,
                themeId: this.themeId,
                threadId: this.thread?.id || null,
                wolfThreadId: this.wolfThread?.id || null,
                deadThreadId: this.deadThread?.id || null,
                timerEnd: this.timerEnd || null,
                logs: this.logs || [],
                recentDeadIds: this.recentDeadIds || [],
                customRoles: this.customRoles || [],
                pendingHunter: this.pendingHunter || false,
                dayPending: this.dayPending || false,
                hasDictatorTakenOver: this.hasDictatorTakenOver || false,
                isWolfUnanimous: this.isWolfUnanimous || false,
                mayorId: this.mayorId || null,
                playerThreads: playerThreadsData,
                nightActions: nightActionsData,
                lastUpdate: new Date()
            }, { merge: true });
        } catch (err) {
            console.error(`[Werewolf] Error saving state for ${this.channel.id}:`, err);
        }
    }

    createRoleInstance(roleId) {
        return Game.createRole(roleId);
    }

    static createRole(roleId) {
        const Villageois = require('./roles/Villager');
        const LoupGarou = require('./roles/Werewolf');
        const Voyante = require('./roles/Seer');
        const Sorciere = require('./roles/Witch');
        const Chasseur = require('./roles/Hunter');
        const Cupidon = require('./roles/Cupid');
        const Garde = require('./roles/Guard');
        const Mentaliste = require('./roles/Mentalist');
        const Fossoyeur = require('./roles/Gravedigger');
        const Dictateur = require('./roles/Dictator');
        const LoupBlanc = require('./roles/WhiteWerewolf');
        const Corbeau = require('./roles/Crow');
        const Ancien = require('./roles/Elder');
        const Heritier = require('./roles/Heir');
        const LoupNoir = require('./roles/BlackWerewolf');
        const Sorcier = require('./roles/Sorcerer');
        const Pyromane = require('./roles/Pyromaniac');
        const EnfantSauvage = require('./roles/WildChild');

        const roleMap = {
            'seer': Voyante, 'witch': Sorciere, 'hunter': Chasseur, 'cupid': Cupidon,
            'guard': Garde, 'mentalist': Mentaliste, 'gravedigger': Fossoyeur,
            'dictator': Dictateur, 'white_werewolf': LoupBlanc, 'crow': Corbeau,
            'elder': Ancien, 'heir': Heritier, 'black_werewolf': LoupNoir,
            'sorcerer': Sorcier, 'pyromaniac': Pyromane, 'wild_child': EnfantSauvage,
            'villager': Villageois, 'werewolf': LoupGarou
        };

        const RoleClass = roleMap[roleId] || Villageois;
        return new RoleClass();
    }

    async resumeTimer(timeLeftMs) {
        const seconds = Math.round(timeLeftMs / 1000);
        console.log(`[Werewolf] Resuming timer for game ${this.channel.id} with ${seconds}s left. State: ${this.state}`);

        if (this.state === 'DAY_VOTING') {
            this.startTimer(seconds, async () => {
                await this.handleVillageVoteResult();
            });
        } else if (this.state === 'NIGHT') {
            this.startTimer(seconds, async () => {
                await this.handleNightResult();
            });
        } else if (this.state === 'MAYOR_ELECTION') {
            this.startTimer(seconds, async () => {
                await this.handleMayorResult();
            });
        } else if (this.state === 'NIGHT_RESOLUTION') {
            this.startTimer(seconds, async () => {
                await this.finalizeNight();
            });
        }
    }

    setTheme(themeId) {
        if (THEMES[themeId]) {
            this.themeId = themeId;
            this.theme = THEMES[themeId];
            return true;
        }
        return false;
    }

    async deleteState() {
        try {
            await this.dbRef.delete();
        } catch (err) {
            console.error(`[Werewolf] Error deleting state for ${this.channel.id}:`, err);
        }
    }

    logEvent(message) {
        this.logs.push(`• ${message}`);
    }

    async startLobby() {
        const embed = new EmbedBuilder()
            .setColor(this.theme.color)
            .setTitle('🐺 Loup-Garou - Nouvelle Partie')
            .setDescription(`Le Maire **${this.host.username}** recrute des villageois !\n\n**Joueurs (1/25) :**\n${this.host} (Hôte)`)
            .setThumbnail(this.theme.thumbnail);

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('lg_join').setLabel('Rejoindre').setStyle(ButtonStyle.Success).setEmoji('✋'),
            new ButtonBuilder().setCustomId('lg_leave').setLabel('Quitter').setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId('lg_start').setLabel('Lancer').setStyle(ButtonStyle.Primary).setEmoji('🚀'),
            new ButtonBuilder().setCustomId('lg_stop').setLabel('Arrêter').setStyle(ButtonStyle.Secondary).setEmoji('🛑')
        );

        const row2 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('lg_config_composition').setLabel('Composition').setStyle(ButtonStyle.Secondary).setEmoji('⚙️'),
            new ButtonBuilder().setCustomId('lg_config_theme').setLabel('Thème').setStyle(ButtonStyle.Secondary).setEmoji('🎨')
        );

        await this.addPlayer(this.host);

        this.lobbyMessage = await this.channel.send({ embeds: [embed], components: [row, row2] });
    }


    async addPlayer(user) {
        if (this.players.has(user.id)) return false;
        if (this.players.size >= 25) return false;
        this.players.set(user.id, new Player(user));
        this.manager.joinGame(user.id, this.channel.id);
        await this.saveState();
        return true;
    }

    async removePlayer(userId) {
        if (this.state !== 'LOBBY') return false; // Impossible de quitter une fois le jeu lancé
        if (!this.players.has(userId)) return false;
        this.players.delete(userId);
        this.manager.leaveGame(userId);
        await this.saveState();
        return true;
    }

    async updateLobby() {
        if (!this.lobbyMessage) return;

        // On utilise Nom + Mention pour être sûr que ça s'affiche bien (Double Sécurité @ID)
        const playerList = Array.from(this.players.values())
            .map((p, i) => `**${i + 1}.** ${p.username} (<@${p.id}>)`)
            .join('\n');

        const embed = new EmbedBuilder()
            .setColor(this.theme.color)
            .setTitle('🐺 Loup-Garou - Recrutement')
            .setDescription(`Le Maire **${this.host.username}** recrute des villageois !\n\n**Joueurs (${this.players.size}/25) :**\n${playerList || "_Aucun joueur_"}`)
            .setThumbnail(this.theme.thumbnail);

        await this.lobbyMessage.edit({ embeds: [embed] });
    }

    async start() {
        if (this.players.size < 4) {
            return this.channel.send("❌ Pas assez de joueurs pour commencer (Min: 4).");
        }

        this.state = 'STARTING';
        if (this.lobbyMessage) await this.lobbyMessage.delete().catch(() => { });
        this.channel.send("🎲 **Lancement de la partie... Distribution des rôles en cours !**");

        // 1. Cache all players for proper mention resolution IMMEDIATELY
        await cachePlayersForMentions(this.channel.guild, Array.from(this.players.values()));

        // 2. Create Game Thread
        try {
            this.thread = await this.channel.threads.create({
                name: `Loup-Garou - Partie de ${this.host.username}`,
                autoArchiveDuration: 60,
                reason: 'Partie de Loup-Garou'
            });
            const playerMentions = Array.from(this.players.values()).map(p => `<@${p.id}>`).join(', ');
            await this.thread.send(`📢 **La partie commence !** Bienvenue à : ${playerMentions}`);
        } catch (e) {
            console.error("Error creating thread:", e);
            return this.channel.send("❌ Impossible de créer le fil de discussion. Vérifiez mes permissions !");
        }

        // 3. Distribute Roles
        const roles = this.generateRoles(this.players.size);

        // Fisher-Yates Shuffle for true randomness
        for (let i = roles.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [roles[i], roles[j]] = [roles[j], roles[i]];
        }
        const shuffledRoles = roles;

        // Assign roles
        let i = 0;
        for (const player of this.players.values()) {
            player.assignRole(shuffledRoles[i]);
            i++;
        }
        // 3. Create Universal Player Threads & Send Roles
        await this.createPlayerThreads();

        this.logEvent("Distribution des rôles terminée et fils privés créés.");

        // 4. Start Night
        await this.startNight();
    }

    async createPlayerThreads() {
        // Note: Creating many threads might hit rate limits. We'll do it sequentially with a small delay if needed.
        for (const player of this.players.values()) {
            try {
                // Nom du fil : "Pseudo - Rôle" (ou juste Pseudo pour ne pas spoil si d'autres voient ?)
                // Pour un vrai fil privé, seul le bot et l'user y sont.
                // Sur Discord, PrivateThread nécessite que le bot invite l'user.

                const threadName = `🔒 ${player.username}`;
                const thread = await this.channel.threads.create({
                    name: threadName,
                    type: ChannelType.PrivateThread,
                    autoArchiveDuration: 60,
                    invitable: false
                });

                await thread.members.add(player.id);
                this.playerThreads.set(player.id, thread);

                // Prepare Role Card
                const files = [];
                if (player.role.imagePath) {
                    try {
                        const imgPath = path.resolve(__dirname, '../../assets/roles', player.role.imagePath);
                        if (fs.existsSync(imgPath)) {
                            const attachment = new AttachmentBuilder(imgPath, { name: player.role.imagePath });
                            files.push(attachment);
                        }
                    } catch (e) { console.error("Error checking role image", e); }
                }

                const guide = ROLE_GUIDES[player.role.id] || {
                    camp: player.role.team === 'WEREWOLF' ? '🐺 Loups-Garous' : '🛖 Villageois',
                    actionType: 'Spécial',
                    victoryObjective: player.role.description,
                    strategyTip: 'Joue selon ton instinct et collabore avec tes alliés pour faire triompher ton camp.'
                };

                let embedColor = '#2ecc71';
                if (player.role.id === 'white_werewolf') {
                    embedColor = '#f1f2f6';
                } else if (player.role.team === 'WEREWOLF') {
                    embedColor = '#e74c3c';
                } else if (player.role.team === 'SOLO' || player.role.id === 'pyromaniac') {
                    embedColor = '#e67e22';
                }

                const dmEmbed = new EmbedBuilder()
                    .setTitle(`🎭 Ta Fiche Secrète : ${player.role.name} ${player.role.emoji}`)
                    .setDescription(
                        `### 📜 Description du Rôle\n` +
                        `${player.role.description}\n\n` +
                        `**⛺ Faction / Camp :** ${guide.camp}\n` +
                        `**⚡ Type d'action :** ${guide.actionType}\n` +
                        `**🎯 Objectif de victoire :** ${guide.victoryObjective}\n\n` +
                        `💡 **Conseil Stratégique :**\n*${guide.strategyTip}*\n\n` +
                        `---\n` +
                        `🔒 *Ce fil privé est ton espace secret. C'est ici que tu utiliseras tes pouvoirs et recevras tes informations confidentielles. Les autres joueurs ne peuvent pas le lire.*`
                    )
                    .setColor(embedColor)
                    .setFooter({ text: 'Loup-Garou • Garde tes informations secrètes !' });

                if (files.length > 0) {
                    dmEmbed.setThumbnail(`attachment://${player.role.imagePath}`);
                }

                await thread.send({ content: `<@${player.id}>`, embeds: [dmEmbed], files: files });

                // Petite pause pour éviter le rate limit
                await new Promise(r => setTimeout(r, 1000));

            } catch (e) {
                console.error(`Error creating thread for ${player.username}:`, e);
                this.channel.send(`⚠️ Impossible de créer le fil privé pour <@${player.id}>.`);
            }
        }
    }

    generateRoles(count) {
        const Villageois = require('./roles/Villager');
        const LoupGarou = require('./roles/Werewolf');
        const Voyante = require('./roles/Seer');
        const Sorciere = require('./roles/Witch');
        const Chasseur = require('./roles/Hunter');
        const Cupidon = require('./roles/Cupid');
        const Garde = require('./roles/Guard');
        const Mentaliste = require('./roles/Mentalist');
        const Fossoyeur = require('./roles/Gravedigger');
        const Dictateur = require('./roles/Dictator');
        const LoupBlanc = require('./roles/WhiteWerewolf');
        const Corbeau = require('./roles/Crow');
        const Ancien = require('./roles/Elder');
        const Heritier = require('./roles/Heir');
        const LoupNoir = require('./roles/BlackWerewolf');
        const Sorcier = require('./roles/Sorcerer');
        const Pyromane = require('./roles/Pyromaniac');
        const EnfantSauvage = require('./roles/WildChild');

        const roleMap = {
            'seer': Voyante, 'witch': Sorciere, 'hunter': Chasseur, 'cupid': Cupidon,
            'guard': Garde, 'mentalist': Mentaliste, 'gravedigger': Fossoyeur,
            'dictator': Dictateur, 'white_werewolf': LoupBlanc, 'crow': Corbeau,
            'elder': Ancien, 'heir': Heritier, 'black_werewolf': LoupNoir,
            'sorcerer': Sorcier, 'pyromaniac': Pyromane, 'wild_child': EnfantSauvage,
            'villager': Villageois, 'werewolf': LoupGarou
        };

        const roles = [];
        const targetWolfCount = Math.max(1, Math.floor(count / 4));

        // 1. Démarrer avec la compo personnalisée si elle existe
        if (this.customRoles && this.customRoles.length > 0) {
            for (const id of this.customRoles) {
                if (roles.length < count) roles.push(new roleMap[id]());
            }
        }

        // 2. Préparer le "Pool" pour le remplissage intelligent
        // On exclut les loups de base car on les gère par ratio
        const specialVillagers = [Voyante, Sorciere, Chasseur, Cupidon, Garde, Mentaliste, Fossoyeur, Dictateur, Corbeau, Ancien, Heritier, EnfantSauvage];
        const specialEvil = [LoupNoir, Sorcier];
        const neutrals = [LoupBlanc, Pyromane];

        // 3. Remplissage jusqu'au nombre de joueurs
        while (roles.length < count) {
            const currentWolves = roles.filter(r => r.team === 'WEREWOLF' || r.id === 'white_werewolf').length;

            if (currentWolves < targetWolfCount) {
                // On ajoute un loup (soit Spécial soit Normal)
                if (Math.random() > 0.5) {
                    roles.push(new LoupGarou());
                } else {
                    const RoleClass = specialEvil[Math.floor(Math.random() * specialEvil.length)];
                    roles.push(new RoleClass());
                }
            } else {
                // On ajoute un villageois spécial ou neutre (ou simple villageois s'il y en a déjà beaucoup)
                const rand = Math.random();
                if (rand < 0.15) { // 15% de chance pour un Neutre
                    const RoleClass = neutrals[Math.floor(Math.random() * neutrals.length)];
                    roles.push(new RoleClass());
                } else if (rand < 0.85) { // 70% de chance pour un Villageois Spécial
                    const RoleClass = specialVillagers[Math.floor(Math.random() * specialVillagers.length)];
                    // Éviter les doublons de rôles uniques (optionnel mais recommandé)
                    if (!roles.some(r => r instanceof RoleClass)) {
                        roles.push(new RoleClass());
                    } else {
                        roles.push(new Villageois());
                    }
                } else {
                    roles.push(new Villageois());
                }
            }
        }

        // 4. Mélange final
        return roles;
    }

    async startNight() {
        if (this.state === 'END') return; // Loop Safety
        this.state = 'NIGHT';
        this.turn = (this.turn || 0) + 1;

        await this.thread.send(`🌃 **La Nuit tombe sur le village...** (Nuit ${this.turn})\nTout le monde ferme les yeux !`);

        // Handle Werewolves
        // Le Loup Blanc (WHITE_WEREWOLF) est un joueur solo — il N'est PAS dans la meute.
        // Il agit indépendamment via son onNight() dans son fil privé.
        const wolves = Array.from(this.players.values()).filter(p => p.isAlive && p.role.team === 'WEREWOLF');
        if (wolves.length > 0) {
            // Create a private thread for wolves
            try {
                // Membres du fil : loups classiques uniquement.
                // Sorcier = espion, Loup Blanc = solo. Ni l'un ni l'autre n'entre dans le fil.
                const wolfThreadMembers = wolves.filter(p => p.role.id !== 'sorcerer');

                if (!this.wolfThread) {
                    this.wolfThread = await this.channel.threads.create({
                        name: '🐺 Meute des Loups',
                        type: ChannelType.PrivateThread,
                        autoArchiveDuration: 60
                    });
                    for (const w of wolfThreadMembers) {
                        try {
                            await this.wolfThread.members.add(w.id);
                        } catch (e) { console.error('Error adding wolf to thread', e); }
                    }
                }

                // Ping + rappel des membres
                const wolfMentions = wolfThreadMembers.map(w => `<@${w.id}>`).join(' ');
                const wolfNames = wolfThreadMembers.map(w => `**${w.username}**`).join(', ');
                await this.wolfThread.send(`${wolfMentions}\n🐺 **La meute se réveille !** (Nuit ${this.turn})\nLoups présents : ${wolfNames}`);

                // Cibles : tous les vivants hors loups (team WEREWOLF) et hors Loup Blanc
                const aliveTargets = Array.from(this.players.values()).filter(p =>
                    p.isAlive && p.role.team !== 'WEREWOLF' && p.role.id !== 'white_werewolf'
                );

                const row = new ActionRowBuilder();
                if (aliveTargets.length > 0) {
                    const { StringSelectMenuBuilder } = require('discord.js');
                    const select = new StringSelectMenuBuilder()
                        .setCustomId('lg_wolf_vote')
                        .setPlaceholder('Désigner votre victime...')
                        .addOptions(aliveTargets.map(v => ({ label: v.username, value: v.id })));
                    row.addComponents(select);
                    await this.wolfThread.send({ content: '🗳️ **Choisissez votre cible pour cette nuit :**', components: [row] });
                } else {
                    await this.wolfThread.send('🐺 Plus aucune cible disponible cette nuit !');
                }

            } catch (e) {
                console.log('Cannot create private thread, fallback to public.');
                if (!this.wolfThread) {
                    this.wolfThread = await this.channel.threads.create({
                        name: '🐺 Les Loups (Fallback)',
                        autoArchiveDuration: 60
                    });
                    await this.wolfThread.send('⚠️ Impossible de créer un fil privé. Ce fil est visible par tous, faites attention !');
                }
            }
        }

        // Reset night actions
        this.nightActions.wolfVotes.clear();
        this.nightActions.wolfTargetId = null;
        this.nightActions.seerTargetId = null;
        this.nightActions.witchActions = { save: null, kill: null, skip: false };
        this.nightActions.guardTargetId = null;
        this.nightActions.whiteWolfTargetId = null;
        this.nightActions.blackWolfInfectedId = null;
        this.nightActions.pyroGasTargetIds = [];
        this.nightActions.pyroAction = null;

        // On ne vide PAS recentDeadIds ici, car le Fossoyeur doit voir les morts du JOUR précédent (Vote + Chasseur)
        // Le Fossoyeur agit la nuit et voit les morts de la "veille" (donc du cycle Jour qui vient de finir)

        // Start timer for the night (Wolfy style)
        const timerSecs = await this.getRoundTimer();
        const unixTimestamp = Math.floor((Date.now() + (timerSecs * 1000)) / 1000);

        const nightEmbed = new EmbedBuilder()
            .setColor('#2f3136')
            .setTitle(`🌃 Nuit ${this.turn}`)
            .setDescription(`Le village s'endort...\n\n⏱️ **Fin de la nuit :** <t:${unixTimestamp}:R>`)
            .setFooter({ text: 'Les rôles spéciaux prennent leurs décisions...' });

        this.nightMessage = await this.thread.send({ embeds: [nightEmbed] });

        // Rôles sans action nocturne interactive (Sorcière agit en NIGHT_RESOLUTION une fois la cible des loups connue)
        const PASSIVE_NIGHT_ROLES = new Set(['mentalist', 'hunter', 'elder', 'dictator', 'villager', 'sorcerer', 'gravedigger', 'witch']);

        // Appels des pouvoirs nocturnes (onNight) AVANT de démarrer le timer
        for (const player of this.players.values()) {
            if (player.isAlive && player.role) {
                const thread = this.playerThreads.get(player.id);

                if (player.powerless) {
                    if (thread) await thread.send("🔇 **Tu as perdu tes pouvoirs.** (L'Ancien a été tué par le village)");
                    continue;
                }

                // La Sorcière n'agit qu'en NIGHT_RESOLUTION via triggerNightResolutionInteractions()
                if (player.role.id === 'witch') continue;

                // Ping de notification si ce rôle a une action à effectuer cette nuit
                const hasNightAction = !PASSIVE_NIGHT_ROLES.has(player.role.id);
                // Loup Blanc : seulement les nuits paires
                const isWhiteWolfInactive = player.role.id === 'white_werewolf' && this.turn % 2 !== 0;
                // Rôles nuit 1 uniquement
                const isFirstNightOnly = ['cupid', 'heir', 'wild_child'].includes(player.role.id) && this.turn !== 1;

                if (thread && hasNightAction && !isWhiteWolfInactive && !isFirstNightOnly) {
                    await thread.send(`<@${player.id}> 🌙 **C'est la nuit !** Tu dois prendre une décision avant <t:${Math.floor((Date.now() + (timerSecs * 1000)) / 1000)}:R>.`);
                }

                const msg = await player.role.onNight(this, player, unixTimestamp, thread);
                if (msg) this.roleActionMessages.set(player.id, msg);
            }
        }

        // Un seul timer de nuit — se déclenche à la fin du temps imparti
        this.startTimer(timerSecs, async () => {
            if (this.state === 'NIGHT') {
                await this.handleNightResult();
            }
        });
    }

    async checkNightEnd() {
        if (this.state === 'NIGHT_RESOLUTION') {
            const alivePlayers = Array.from(this.players.values()).filter(p => p.isAlive);
            const witch = alivePlayers.find(p => p.role.id === 'witch');
            const hasWitch = !!witch;
            const hasBlackWolf = alivePlayers.some(p => p.role.id === 'black_werewolf' && p.role.hasInfectionPower);

            const witchNeedsToAct = hasWitch && !witch.powerless && (witch.role.hasLifePotion || witch.role.hasDeathPotion);
            const witchVoted = !witchNeedsToAct || this.nightActions.witchActions.skip || (
                (witch.role.hasLifePotion ? (this.nightActions.witchActions.save || this.nightActions.witchActions.skip) : true) &&
                (witch.role.hasDeathPotion ? (this.nightActions.witchActions.kill || this.nightActions.witchActions.skip) : true)
            );
            const blackWolfVoted = !hasBlackWolf || !this.nightActions.wolfTargetId || this.nightActions.blackWolfInfectedId;

            if (witchVoted && blackWolfVoted) {
                await this.finalizeNight();
            }
            return;
        }

        const alivePlayers = Array.from(this.players.values()).filter(p => p.isAlive);
        // Sorcier exclu du vote : c'est un espion solo, pas un votant de la meute
        const wolvesCount = alivePlayers.filter(p => p.role.team === 'WEREWOLF' && p.role.id !== 'sorcerer').length;
        const wolvesVoted = this.nightActions.wolfVotes.size;

        const hasSeer = alivePlayers.some(p => p.role.id === 'seer');
        const seerVoted = !!this.nightActions.seerTargetId;

        // La Sorcière agit en NIGHT_RESOLUTION (pas ici) — elle n'est PAS attendue en phase NIGHT
        // Sans cette correction, la nuit se bloque en attendant un vote qu'elle ne peut pas faire
        const hasWitch = false; // Gérée séparément dans triggerNightResolutionInteractions
        const witchVoted = true;

        const hasGuard = alivePlayers.some(p => p.role.id === 'guard');
        const guardVoted = !!this.nightActions.guardTargetId;

        const hasCupid = alivePlayers.some(p => p.role.id === 'cupid');
        const cupidVoted = this.nightActions.cupidTargets.length === 2;

        const hasWhiteWolf = alivePlayers.some(p => p.role.id === 'white_werewolf');
        const whiteWolfVoted = (this.turn % 2 !== 0) || !!this.nightActions.whiteWolfTargetId;

        const hasCrow = alivePlayers.some(p => p.role.id === 'crow');
        const crowVoted = !!this.nightActions.crowTargetId;

        const hasHeir = alivePlayers.some(p => p.role.id === 'heir');
        const heirVoted = (this.turn !== 1) || !!alivePlayers.find(p => p.role.id === 'heir')?.role?.targetId;

        const hasPyro = alivePlayers.some(p => p.role.id === 'pyromaniac');
        const pyroVoted = !!this.nightActions.pyroAction;

        const hasWildChild = alivePlayers.some(p => p.role.id === 'wild_child');
        const wildChildVoted = (this.turn !== 1) || !!alivePlayers.find(p => p.role.id === 'wild_child')?.role?.modelId;

        // On vérifie si tout le monde a agi (sauf Sorcière et Loup Noir qui attendent le résultat des loups)
        let allReady = (wolvesVoted >= wolvesCount);
        if (hasSeer && !seerVoted) allReady = false;
        if (hasGuard && !guardVoted) allReady = false;
        if (this.turn === 1 && hasCupid && !cupidVoted) allReady = false;
        if (this.turn % 2 === 0 && hasWhiteWolf && !whiteWolfVoted) allReady = false;
        if (hasCrow && !crowVoted) allReady = false;
        if (this.turn === 1 && hasHeir && !heirVoted) allReady = false;
        if (hasPyro && !pyroVoted) allReady = false;
        if (this.turn === 1 && hasWildChild && !wildChildVoted) allReady = false;

        if (allReady) {
            await this.handleNightResult();
        }
    }

    async handleNightResult() {
        if (this.state !== 'NIGHT') return;
        try {
            this.clearTimers();
            this.state = 'NIGHT_RESOLUTION';

            // Clean active action messages
            this.roleActionMessages.clear();

            // 1. Calculer la victime des loups
            let victimId = null;
            let isUnanimous = false;
            if (this.nightActions.wolfVotes.size > 0) {
                const counts = {};
                for (const targetId of this.nightActions.wolfVotes.values()) {
                    counts[targetId] = (counts[targetId] || 0) + 1;
                }
                victimId = Object.keys(counts).reduce((a, b) => counts[a] > counts[b] ? a : b);

                // Sorcier exclu : il ne vote pas avec la meute (les loups ne le connaissent pas)
                const wolvesVoters = Array.from(this.players.values()).filter(p => p.isAlive && p.role.team === 'WEREWOLF' && p.role.id !== 'sorcerer').length;
                isUnanimous = (counts[victimId] === wolvesVoters);
            }
            this.isWolfUnanimous = isUnanimous;
            this.nightActions.wolfTargetId = victimId;

            // 2. Élection du Maire (Si Nuit 1)
            if (this.turn === 1 && !this.mayorId) {
                const mayorCounts = {};
                for (const player of this.players.values()) {
                    if (player.isAlive && player.mayorVote) {
                        mayorCounts[player.mayorVote] = (mayorCounts[player.mayorVote] || 0) + 1;
                    }
                }
                if (Object.keys(mayorCounts).length > 0) {
                    const electedId = Object.keys(mayorCounts).reduce((a, b) => mayorCounts[a] > mayorCounts[b] ? a : b);
                    this.mayorId = electedId;
                    this.logEvent(`**${this.players.get(this.mayorId).username}** a été élu Maire.`);
                } else {
                    const aliveIds = Array.from(this.players.keys()).filter(id => this.players.get(id).isAlive);
                    this.mayorId = aliveIds[Math.floor(Math.random() * aliveIds.length)];
                    this.logEvent(`Personne n'a voté pour le Maire. **${this.players.get(this.mayorId).username}** a été désigné d'office.`);
                }
            }

            // Déclencher les interactions de résolution (Sorcière, Loup Noir)
            const needsResolution = await this.triggerNightResolutionInteractions();

            if (!needsResolution) {
                await this.finalizeNight();
            } else {
                // On lance un timer court pour la résolution
                this.startTimer(30, async () => {
                    await this.finalizeNight();
                });
            }
        } catch (error) {
            console.error('Error in handleNightResult:', error);
            await this.finalizeNight();
        }
    }

    async triggerNightResolutionInteractions() {
        let count = 0;
        const alivePlayers = Array.from(this.players.values()).filter(p => p.isAlive);
        const victimId = this.nightActions.wolfTargetId;
        const unixTimestamp = Math.floor((Date.now() + 30000) / 1000);

        // 1. Sorcière
        const witch = alivePlayers.find(p => p.role.id === 'witch');
        if (witch && !witch.powerless) {
            const thread = this.playerThreads.get(witch.id);
            if (thread && (witch.role.hasLifePotion || witch.role.hasDeathPotion)) {
                // Ne pas reset si la Sorcière a déjà fait son choix
                if (!this.nightActions.witchActions.skip) {
                    this.nightActions.witchActions = { save: null, kill: null, skip: false };
                }
                // Ping la Sorcière pour qu'elle soit notifiée
                await thread.send(`<@${witch.id}> 🧪 **C'est ton tour d'agir !** Les loups ont frappé, à toi de décider.`);
                await witch.role.onNight(this, witch, unixTimestamp, thread);
                count++;
            }
        }

        // 2. Loup Noir
        const blackWolf = alivePlayers.find(p => p.role.id === 'black_werewolf' && p.role.hasInfectionPower);
        if (blackWolf && victimId) {
            const { StringSelectMenuBuilder, ActionRowBuilder, EmbedBuilder } = require('discord.js');
            const target = this.players.get(victimId);

            const embed = new EmbedBuilder()
                .setTitle('🖤 Infection du Loup Noir')
                .setDescription(`La victime des loups est <@${victimId}> (${target.username}). Voulez-vous utiliser votre pouvoir unique pour le transformer en loup ?\n\n⏱️ **Fin de la décision :** <t:${unixTimestamp}:R>`)
                .setColor('#000000');

            const select = new StringSelectMenuBuilder()
                .setCustomId('lg_black_wolf_infection')
                .setPlaceholder('Infecter ?')
                .addOptions([
                    { label: 'Infecter la cible (Devient Loup)', value: victimId, emoji: '💉' },
                    { label: 'Ne rien faire', value: 'skip', emoji: '❌' }
                ]);

            const row = new ActionRowBuilder().addComponents(select);

            const thread = this.playerThreads.get(blackWolf.id);
            if (thread) {
                await thread.send({ content: `<@${blackWolf.id}>`, embeds: [embed], components: [row] });
                count++;
            }
        }

        // 3. Mentaliste
        const mentalist = alivePlayers.find(p => p.role.id === 'mentalist');
        if (mentalist && !mentalist.powerless) {
            const thread = this.playerThreads.get(mentalist.id);
            if (thread) {
                await mentalist.role.onNight(this, mentalist, unixTimestamp, thread);
                // Pas besoin d'incrémenter count car c'est une info passive
            }
        }

        return count > 0;
    }

    async finalizeNight() {
        if (this.state !== 'NIGHT_RESOLUTION') return;
        this.state = 'DAY'; // Verrouillage immédiat pour éviter toute race condition
        try {
            this.clearTimers();
            let victimId = this.nightActions.wolfTargetId;

            this.logEvent(`Phase de finalisation de la nuit. Victime initiale : ${victimId || 'Personne'}`);

            // 0. Liaison Cupidon (Doit être avant les morts pour le suicide)
            if (this.turn === 1 && this.nightActions.cupidTargets.length === 2) {
                const p1 = this.players.get(this.nightActions.cupidTargets[0]);
                const p2 = this.players.get(this.nightActions.cupidTargets[1]);
                if (p1 && p2) {
                    p1.lover = p2.id;
                    p2.lover = p1.id;
                    try {
                        const t1 = this.playerThreads.get(p1.id);
                        const t2 = this.playerThreads.get(p2.id);
                        if (t1) await t1.send(`💘 **Tu es amoureux de **${p2.username}** !** Si l'un de vous meurt, l'autre mourra aussi de chagrin.`);
                        if (t2) await t2.send(`💘 **Tu es amoureux de **${p1.username}** !** Si l'un de vous meurt, l'autre mourra aussi de chagrin.`);
                    } catch (e) { }
                }
            }

            // 1. Protections (Garde / Sorcière)
            let isProtected = false;

            // Garde
            if (this.nightActions.guardTargetId && this.nightActions.guardTargetId === victimId) {
                isProtected = true;
                this.logEvent(`Victime protégée par le Garde.`);
            }

            // Sorcière (Vie) - Prioritaire sur l'infection
            if (this.nightActions.witchActions.save && this.nightActions.witchActions.save === victimId) {
                isProtected = true;
                this.logEvent(`Cible sauvée par la Sorcière.`);
            }

            // Si protégé, on annule la victimisation par les loups
            if (isProtected) {
                victimId = null;
            }

            // 2. Traitement Infection Loup Noir
            if (victimId && this.nightActions.blackWolfInfectedId && this.nightActions.blackWolfInfectedId !== 'skip' && victimId === this.nightActions.blackWolfInfectedId) {
                const victim = this.players.get(this.nightActions.blackWolfInfectedId);
                victim.role.team = 'WEREWOLF';
                victim.isInfected = true;

                // Annulation de la mort
                victimId = null;
                this.logEvent(`Le Loup Noir a infecté sa cible.`);

                try {
                    const victimThread = this.playerThreads.get(victim.id);
                    if (victimThread) {
                        await victimThread.send("🖤 **Tu as été infecté !** Une ombre t'a mordu sans te tuer... Tu es désormais un Loup-Garou et tu gagnes avec eux.");
                    }

                    // Ajout au thread des loups
                    if (this.wolfThread) {
                        await this.wolfThread.members.add(victim.id);
                        await this.wolfThread.send(`🖤 **Un nouveau membre rejoint la meute...** <@${victim.id}> a été infecté par le Loup Noir !`);
                    }
                } catch (e) {
                    console.error("Error processing infection:", e);
                }

                const blackWolf = Array.from(this.players.values()).find(p => p.role.id === 'black_werewolf');
                if (blackWolf) blackWolf.role.hasInfectionPower = false;
                // Infection 100% secrète : aucune annonce publique pour ne pas compromettre le nouveau loup
            }

            // 3. Traitement Loup Blanc
            if (this.nightActions.whiteWolfTargetId && this.nightActions.whiteWolfTargetId !== 'skip') {
                const target = this.players.get(this.nightActions.whiteWolfTargetId);

                // Vérification protection Garde
                let isWhiteWolfProtected = false;
                if (this.nightActions.guardTargetId && this.nightActions.guardTargetId === this.nightActions.whiteWolfTargetId) {
                    isWhiteWolfProtected = true;
                    this.logEvent(`Cible du Loup Blanc protégée par le Garde.`);
                }

                if (target && !isWhiteWolfProtected) {
                    if (target.role.id === 'elder' && target.role.extraLife) {
                        target.role.extraLife = false;
                        this.logEvent("L'Ancien a perdu sa vie supplémentaire (Loup Blanc).");
                        const elderThread = this.playerThreads.get(target.id);
                        if (elderThread) await elderThread.send("🛡️ **Tu as été attaqué cette nuit !** Tu as survécu grâce à ton statut d'Ancien, mais tu as perdu ta vie supplémentaire.");
                    } else {
                        await this.applyDeath(this.nightActions.whiteWolfTargetId, 'WHITE_WOLF');
                    }
                }
            }

            // 4. Traitement Pyromane
            if (this.nightActions.pyroAction === 'BURN') {
                const pyros = Array.from(this.players.values()).filter(p => p.role.id === 'pyromaniac');
                const burntIds = new Set();

                for (const pyro of pyros) {
                    for (const id of pyro.role.gassedIds) burntIds.add(id);
                    pyro.role.gassedIds.clear(); // Reset gaz for everyone
                }

                if (burntIds.size > 0) {
                    for (const targetId of burntIds) {
                        const target = this.players.get(targetId);
                        if (target && target.role.id === 'elder' && target.role.extraLife) {
                            target.role.extraLife = false;
                            this.logEvent("L'Ancien a perdu sa vie supplémentaire (Pyromane).");
                            const elderThread = this.playerThreads.get(target.id);
                            if (elderThread) await elderThread.send("🛡️ **Tu as été pris dans un incendie cette nuit !** Tu as survécu grâce à ton statut d'Ancien, mais tu as perdu ta vie supplémentaire.");
                        } else {
                            await this.applyDeath(targetId, 'PYROMANIAC_BURN');
                        }
                    }
                }
            } else if (this.nightActions.pyroAction === 'GAS') {
                const pyros = Array.from(this.players.values()).filter(p => p.role.id === 'pyromaniac');
                for (const pyro of pyros) {
                    for (const targetId of this.nightActions.pyroGasTargetIds) {
                        pyro.role.gassedIds.add(targetId);
                    }
                }
            }

            // 5. Traitement Sorcière (Potion de Mort uniquement ici)
            // La potion de vie a été traitée en étape 1
            if (this.nightActions.witchActions.kill) {
                await this.applyDeath(this.nightActions.witchActions.kill, 'WITCH_POTION');
            }

            // 6. Application de la mort finale (Loups)
            // On vérifie d'abord l'Ancien (Extra Life)
            if (victimId) {
                const victim = this.players.get(victimId);
                if (victim && victim.role.id === 'elder' && victim.role.extraLife) {
                    victim.role.extraLife = false;
                    this.logEvent("L'Ancien a perdu une vie mais a survécu.");
                    const elderThread = this.playerThreads.get(victim.id);
                    if (elderThread) await elderThread.send("🛡️ **Tu as été attaqué par les loups cette nuit !** Tu as survécu grâce à ton statut d'Ancien, mais tu as perdu ta vie supplémentaire.");
                } else {
                    await this.applyDeath(victimId, 'WEREWOLVES');
                }
            }

            // 7. Liaison Cupidon - DÉPLACÉ EN HAUT

            await this.concludeNight();

        } catch (error) {
            console.error('Error in finalizeNight:', error);
            await this.startDay();
        }
    }

    async concludeNight() {
        if (this.pendingHunter) {
            await this.thread.send("🔫 **Le Chasseur se meurt...** La nuit ne peut pas finir tant qu'il n'a pas tiré.");
            return;
        }

        // Clôture
        const deadDay = Array.from(this.players.values()).filter(p => p.justDied);
        const alivePlayers = Array.from(this.players.values()).filter(p => p.isAlive);

        if (this.turn === 1 && this.mayorId) {
            await this.thread.send(`🗳️ **Félicitations à <@${this.mayorId}> qui a été élu Maire du Village !** 🎖️`);
        }

        // 📜 Chroniques nocturnes immersives en mode "Conte" (Zéro fuite d'action ou de rôle secret)
        const peacefulChronicles = {
            1: "📜 **Chronique de la Nuit I :** La première nuit d'angoisse s'est écoulée sous un ciel d'encre. Malgré les murmures inquiétants venus de la forêt, le village se réveille indemne. Les bêtes ont rodé, mais n'ont trouvé aucune proie.",
            2: "📜 **Chronique de la Nuit II :** Les volets barricadés et la vigilance des habitants ont porté leurs fruits. Dans le silence glacé de la nuit, les prédateurs ont fait chou blanc. Le soleil darde ses rayons d'espoir sur les toits.",
            3: "📜 **Chronique de la Nuit III :** Les cœurs battaient la chamade alors que la brume matinale se dissipait lentement. Un soupir de soulagement collectif s'échappe : personne ne manque au rassemblement de la grand-place.",
            default: `📜 **Chronique de la Nuit ${this.turn} :** La tension est à son comble. Dans ce face-à-face impitoyable, cette nuit aura été un rare moment de répit. Les villageois se toisent du regard, tous encore debout.`
        };

        const tragicChronicles = {
            1: "📜 **Chronique de la Nuit I :** La lune rousse a baigné le clocher de ses reflets sinistres. Dès les premières lueurs de l'aube, la macabre vérité frappe le village : la malédiction est bien réelle, et le premier sang a coulé.",
            2: "📜 **Chronique de la Nuit II :** Des hurlements glaçants ont résonné jusqu'au cœur du bourg. Au petit matin, les portes fracturées et les marques de lutte témoignent de la violence de la traque nocturne.",
            3: "📜 **Chronique de la Nuit III :** La nuit fut longue, sombre et tourmentée. Un cri d'effroi déchire le silence matinal... Une nouvelle âme s'est envolée vers le royaume des ombres.",
            default: `📜 **Chronique de la Nuit ${this.turn} :** Alors que les rangs s'amenuisent inexorablement, les ombres ont encore frappé dans l'obscurité la plus totale. Le village retient son souffle devant la nouvelle tombe qui s'ouvre.`
        };

        const isTragic = deadDay.length > 0;
        const chronicleBook = isTragic ? tragicChronicles : peacefulChronicles;
        const narrativeStory = chronicleBook[this.turn] || chronicleBook.default;

        const { EmbedBuilder } = require('discord.js');
        const dawnEmbed = new EmbedBuilder()
            .setTitle(`🌅 Aube du Jour ${this.turn} — Chronique du Village`)
            .setDescription(`${narrativeStory}\n\n` + 
                (isTragic 
                    ? `💀 **Victime(s) découverte(s) au matin (${deadDay.length}) :**\n` + deadDay.map(p => `• <@${p.id}> (**${p.username}**) était **${p.role.name} ${p.role.emoji}**`).join('\n')
                    : `🕊️ **Miracle au village :** Personne n'a péri cette nuit !`
                )
            )
            .addFields(
                { name: '👥 Survivants', value: `**${alivePlayers.length}** habitant(s) encore en vie`, inline: true },
                { name: '⚖️ Ordre du jour', value: 'Débattez et démasquez les suspects !', inline: true }
            )
            .setColor(isTragic ? '#c0392b' : '#2ecc71')
            .setThumbnail(isTragic ? 'https://cdn-icons-png.flaticon.com/512/3094/3094936.png' : 'https://cdn-icons-png.flaticon.com/512/869/869869.png')
            .setFooter({ text: 'Les morts ne parlent pas • Rendez-vous au Cimetière' })
            .setTimestamp();

        await this.thread.send({ embeds: [dawnEmbed] });

        for (const p of this.players.values()) p.justDied = false;

        await this.checkWinCondition();
        if (this.state !== 'END') {
            await this.startDay();
        }
    }



    async startMayorElection() {
        this.state = 'MAYOR_ELECTION';
        const alivePlayers = Array.from(this.players.values()).filter(p => p.isAlive);

        const { StringSelectMenuBuilder, ActionRowBuilder, EmbedBuilder } = require('discord.js');
        const unixTimestamp = Math.floor((Date.now() + 30000) / 1000);
        const embed = new EmbedBuilder()
            .setTitle('🗳️ Élection du Maire')
            .setDescription(`Le village a besoin d'un chef ! Qui voulez-vous élire comme Maire ?\n*(Le Maire a un vote qui compte double en cas d'égalité)*\n\n⏱️ **Fin de l'élection :** <t:${unixTimestamp}:R>`)
            .setColor('#3498db');

        const select = new StringSelectMenuBuilder()
            .setCustomId('lg_mayor_vote')
            .setPlaceholder('Voter pour un candidat')
            .addOptions(alivePlayers.map(p => ({
                label: p.username,
                value: p.id
            })));

        const row = new ActionRowBuilder().addComponents(select);
        this.votingMessage = await this.thread.send({ embeds: [embed], components: [row] });

        this.startTimer(30, async () => {
            await this.handleMayorResult();
        });
    }

    async handleMayorResult() {
        if (this.state !== 'MAYOR_ELECTION') return;
        this.clearTimers();

        const counts = {};
        const voteDetails = [];

        for (const player of this.players.values()) {
            if (player.isAlive && player.mayorVote) {
                counts[player.mayorVote] = (counts[player.mayorVote] || 0) + 1;

                const candidate = this.players.get(player.mayorVote);
                voteDetails.push(`🗳️ **${player.username}** ➔ **${candidate.username}**`);

                player.mayorVote = null;
            }
        }

        if (voteDetails.length > 0) {
            const embed = new EmbedBuilder()
                .setTitle('🗳️ Résultat de l\'Élection')
                .setDescription(voteDetails.join('\n'))
                .setColor('#3498db');
            await this.thread.send({ embeds: [embed] });
        }

        let winnerId = null;
        if (Object.keys(counts).length > 0) {
            winnerId = Object.keys(counts).reduce((a, b) => counts[a] > counts[b] ? a : b);
        } else {
            // Si personne n'a voté, on prend l'hôte ou un joueur au hasard
            winnerId = Array.from(this.players.values()).find(p => p.isAlive).id;
        }

        this.mayorId = winnerId;
        const winner = this.players.get(winnerId);
        this.logEvent(`**${winner.username}** a été élu Maire.`);
        await this.thread.send(`🎖️ **Félicitations à <@${winnerId}>, élu Maire du village !**`);

        await this.startDay();
    }

    async applyDeath(userId, cause = 'UNKNOWN') {
        const player = this.players.get(userId);
        if (!player || !player.isAlive) return;

        player.isAlive = false;
        player.justDied = true;
        this.recentDeadIds.push(player.id); // Ajouter à la liste pour le Fossoyeur
        this.logEvent(`**${player.username}** (${player.role.name}) est mort. (Cause: ${cause})`);

        // 👻 Ajout au Cimetière (Fil privé des spectateurs défunts)
        await this.addPlayerToDeadThread(player);

        // 🐺 Si le joueur était un loup, le retirer de la meute pour qu'il ne voie plus les décisions secrètes
        if (this.wolfThread) {
            await this.wolfThread.members.remove(player.id).catch(() => {});
        }

        // 🔒 Notification dans le fil de rôle privé du joueur
        const pThread = this.playerThreads.get(player.id);
        if (pThread) {
            await pThread.send("☠️ **Tu as succombé.** Tes pouvoirs sont désactivés. Tu peux désormais observer et discuter librement dans le 👻 **Cimetière**.").catch(() => {});
        }

        // Check for Elder Sacrilege
        if (player.role.id === 'elder' && ['VILLAGE_VOTE', 'WITCH_POTION', 'HUNTER_SHOT', 'DICTATOR_DECREE'].includes(cause)) {
            await this.thread.send("😱 **SACRILÈGE !** L'Ancien a été tué par le village. Tous les villageois perdent leurs pouvoirs !");
            for (const p of this.players.values()) {
                if (p.role.team === 'VILLAGE') p.powerless = true;
            }
        }

        // Heir logic
        for (const p of this.players.values()) {
            if (p.isAlive && p.role.id === 'heir' && p.role.targetId === player.id) {
                p.assignRole(player.role);
                this.logEvent(`L'Héritier (**${p.username}**) a récupéré le rôle de **${player.role.name}**.`);
                try {
                    const heirThread = this.playerThreads.get(p.id);
                    if (heirThread) {
                        await heirThread.send(`📜 Ton protecteur est mort. Tu hérites de son rôle : **${p.role.name}** !`);
                    }
                    // Ajouter au thread des loups si le nouveau rôle est un vrai loup (pas Sorcier, pas Loup Blanc)
                    if (p.role.team === 'WEREWOLF' && p.role.id !== 'sorcerer' && p.role.id !== 'white_werewolf' && this.wolfThread) {
                        await this.wolfThread.members.add(p.id);
                        await this.wolfThread.send(`🐺 L'Héritier <@${p.id}> a rejoint la meute suite au décès !`);
                    }
                } catch (e) {
                    console.error(`[ERROR] Failed to send Heir notification to ${p.id}:`, e.message);
                }
                break;
            }
        }

        // Wild Child logic
        for (const p of this.players.values()) {
            if (p.isAlive && p.role.id === 'wild_child' && p.role.modelId === player.id) {
                p.role.team = 'WEREWOLF';
                this.logEvent(`L'Enfant Sauvage (**${p.username}**) est devenu un Loup.`);
                try {
                    const wildThread = this.playerThreads.get(p.id);
                    if (wildThread) {
                        await wildThread.send("🏹 **Ton modèle est mort.** La haine t'envahit... Tu es désormais un Loup-Garou !");

                        // Ajouter au thread des loups
                        if (this.wolfThread) {
                            await this.wolfThread.members.add(p.id);
                            // Liste propre : vrais loups uniquement (pas Loup Blanc ni Sorcier)
                            const packMembers = Array.from(this.players.values()).filter(pl =>
                                pl.isAlive && pl.role.team === 'WEREWOLF' && pl.role.id !== 'sorcerer'
                            );
                            const wolfNames = packMembers.map(w => `**${w.username}**`).join(', ');
                            await this.wolfThread.send(`🐺 Bienvenue à <@${p.id}> dans la meute ! La meute actuelle : ${wolfNames}.`);
                        }
                    }
                } catch (e) {
                    console.error(`[ERROR] Failed to send Wild Child notification to ${p.id}:`, e.message);
                }
                await this.thread.send("🏹 L'Enfant Sauvage a perdu son guide et a rejoint les loups...");
            }
        }

        // Hunter logic
        if (player.role && player.role.id === 'hunter') {
            const unixTimestamp = Math.floor(Date.now() / 1000) + 30; // 30s timer
            await player.role.onDeath(this, player, unixTimestamp);
            this.pendingHunter = true;

            // Correction ci-dessous : Usage de hunterTimer manuel
            this.hunterTimer = setTimeout(async () => {
                if (this.pendingHunter) {
                    this.logEvent(`Le Chasseur ${player.username} n'a pas tiré à temps.`);
                    await this.thread.send(`⌚ **Temps écoulé !** Le coup part tout seul...`);

                    // Tir aléatoire
                    const potentialVictims = Array.from(this.players.values()).filter(p => p.isAlive && p.id !== player.id);
                    if (potentialVictims.length > 0) {
                        const randomVictim = potentialVictims[Math.floor(Math.random() * potentialVictims.length)];
                        await this.handleHunterAction(randomVictim.id);
                    } else {
                        this.pendingHunter = false;
                        await this.concludeNight();
                    }
                }
            }, 30 * 1000); // 30 seconds
        }

        // Lover logic
        if (player.lover) {
            const otherLover = this.players.get(player.lover);
            if (otherLover && otherLover.isAlive) {
                this.logEvent(`**${otherLover.username}** s'est suicidé par amour.`);
                await this.thread.send(`💘 Sous le choc de la perte de son amour, <@${otherLover.id}> se donne la mort.`);
                await this.applyDeath(otherLover.id, 'LOVE_SUICIDE');
            }
        }

        // Mayor Succession Logic
        if (this.mayorId === player.id) {
            const alivePlayers = Array.from(this.players.values()).filter(p => p.isAlive);
            if (alivePlayers.length > 0) {
                const { ActionRowBuilder, StringSelectMenuBuilder, EmbedBuilder } = require('discord.js');
                const embed = new EmbedBuilder()
                    .setTitle('🎖️ Succession du Maire')
                    .setDescription(`Le Maire <@${player.id}> est mort ! Dans son dernier souffle, il doit désigner un successeur.\n\n<@${player.id}>, à qui donnes-tu l'insigne ?`)
                    .setColor('#3498db');

                const select = new StringSelectMenuBuilder()
                    .setCustomId('lg_mayor_successor')
                    .setPlaceholder('Choisir un successeur')
                    .addOptions(alivePlayers.map(p => ({
                        label: p.username,
                        value: p.id
                    })));

                const row = new ActionRowBuilder().addComponents(select);

                // Envoyer au thread privé ou public selon dispo
                const thread = this.playerThreads.get(player.id);
                if (thread) {
                    await thread.send({ content: `<@${player.id}>`, embeds: [embed], components: [row] });
                } else {
                    await this.thread.send({ content: `<@${player.id}>`, embeds: [embed], components: [row] });
                }
            } else {
                this.mayorId = null;
            }
        }

        // Check win condition after each death
        await this.checkWinCondition();
    }

    async startDay() {
        if (this.state === 'END') return; // Loop Safety

        // Bloquer le démarrage du jour si le Chasseur doit tirer
        if (this.pendingHunter) {
            console.log("[Werewolf] StartDay bloqué par pendingHunter. Mise en attente.");
            this.dayPending = true;
            return;
        }

        this.state = 'DAY_VOTING';
        this.phase = 'DAY';
        await this.saveState();
        const alivePlayers = Array.from(this.players.values()).filter(p => p.isAlive);

        // Reset votes for the new day
        for (const player of this.players.values()) {
            player.voteTarget = null;
        }

        // Reset des morts pour le Fossoyeur (nouveau cycle Jour/Nuit commence)
        this.recentDeadIds = [];

        const timerSecs = await this.getRoundTimer();
        const unixTimestamp = Math.floor((Date.now() + (timerSecs * 1000)) / 1000);

        // Dictator Power Check
        if (!this.hasDictatorTakenOver) {
            const dictator = alivePlayers.find(p => p.role.id === 'dictator' && p.role.hasPower);
            if (dictator) {
                const dictThread = this.playerThreads.get(dictator.id);
                if (dictThread) {
                    await dictator.role.onDay(this, dictator, unixTimestamp, dictThread);
                }
            }
        }

        if (this.hasDictatorTakenOver) {
            const dictator = alivePlayers.find(p => p.role.id === 'dictator');
            await this.thread.send(`👑 **DICTATURE !** Seul <@${dictator.id}> a le droit de vote aujourd'hui. Tout le village l'écoute...`);

            const embed = new EmbedBuilder()
                .setTitle('👑 Décision du Dictateur')
                .setDescription(`Le village attend votre sentence, <@${dictator.id}>.\n\n⏱️ **Fin de la dictature :** <t:${unixTimestamp}:R>`)
                .setColor('#f1c40f');

            // ... (rest of search/select code)
            const { StringSelectMenuBuilder } = require('discord.js');
            const select = new StringSelectMenuBuilder()
                .setCustomId('lg_dictator_vote')
                .setPlaceholder('Choisir qui éliminer')
                .addOptions(alivePlayers.filter(p => p.id !== dictator.id).map(p => ({
                    label: p.username,
                    value: p.id
                })));

            const row = new ActionRowBuilder().addComponents(select);
            this.votingMessage = await this.thread.send({ content: `<@${dictator.id}>`, embeds: [embed], components: [row] });
        } else {
            this.voteEndTimestamp = unixTimestamp;
            const embed = new EmbedBuilder()
                .setTitle('⚖️ Le Conseil du Village')
                .setDescription(`Il est temps de débattre et de voter contre un suspect !\n\n📊 **Participation :** 0/${alivePlayers.length} vote(s) enregistré(s)\n⏱️ **Fin des votes :** <t:${unixTimestamp}:R>`)
                .setColor('#f1c40f');

            // ... (rest of search/select code)
            const { StringSelectMenuBuilder } = require('discord.js');
            const select = new StringSelectMenuBuilder()
                .setCustomId('lg_village_vote')
                .setPlaceholder('Voter contre quelqu\'un')
                .addOptions(alivePlayers.map(p => ({
                    label: p.username,
                    value: p.id
                })));

            const row = new ActionRowBuilder().addComponents(select);
            // Mentionner tous les joueurs vivants pour qu'ils soient notifiés du vote
            const aliveMentions = alivePlayers.map(p => `<@${p.id}>`).join(' ');
            this.votingMessage = await this.thread.send({ content: `${aliveMentions}\n⛏️ **Le village doit voter !**`, embeds: [embed], components: [row] });
        }

        this.startTimer(timerSecs, async () => {
            await this.handleVillageVoteResult();
        });
    }

    async updateVillageVoteMessage() {
        if (!this.votingMessage || this.state !== 'DAY_VOTING' || this.hasDictatorTakenOver) return;

        const alivePlayers = Array.from(this.players.values()).filter(p => p.isAlive);
        const votedCount = alivePlayers.filter(p => p.voteTarget).length;
        const totalAlive = alivePlayers.length;

        const { EmbedBuilder } = require('discord.js');
        const embed = new EmbedBuilder()
            .setTitle('⚖️ Le Conseil du Village')
            .setDescription(`Il est temps de débattre et de voter contre un suspect !\n\n📊 **Participation :** ${votedCount}/${totalAlive} vote(s) enregistré(s)\n⏱️ **Fin des votes :** <t:${this.voteEndTimestamp}:R>`)
            .setColor('#f1c40f');

        try {
            await this.votingMessage.edit({ embeds: [embed] });
        } catch (e) {
            console.error('Error updating village vote message:', e);
        }

        // Clôture anticipée si 100% des vivants ont voté
        if (votedCount === totalAlive && totalAlive > 0) {
            await this.thread.send("⚡ **Tous les villageois ont voté !** Fin des débats, passage au verdict...");
            this.clearTimers();
            await this.handleVillageVoteResult();
        }
    }

    async getRoundTimer() {
        const guildId = this.channel.guildId || this.channel.guild?.id;
        if (!guildId) return 60;
        const configCache = require('../../services/configCache');
        const config = await configCache.getConfig(guildId, 'werewolf');
        return (config && config.timer) || 60;
    }

    async startTimer(seconds, callback) {
        this.clearTimers();

        this.timerEnd = Date.now() + (seconds * 1000);
        await this.saveState();

        // ⏰ Rappel à mi-temps (si la phase dure au moins 20 secondes)
        if (seconds >= 20) {
            const halfSeconds = Math.floor(seconds / 2);
            this.halfTimer = setTimeout(async () => {
                try {
                    await this.triggerMidTimerReminder(halfSeconds);
                } catch (e) {
                    console.error('Error in mid-timer reminder:', e);
                }
            }, (seconds - halfSeconds) * 1000);
        }

        this.timer = setTimeout(async () => {
            this.clearTimers();
            await callback();
        }, seconds * 1000);
    }

    async triggerMidTimerReminder(remainingSecs) {
        if (this.state === 'END') return;

        if (this.state === 'DAY_VOTING') {
            if (this.hasDictatorTakenOver) {
                const dictator = Array.from(this.players.values()).find(p => p.role.id === 'dictator' && p.isAlive);
                if (dictator && !dictator.voteTarget) {
                    const thread = this.playerThreads.get(dictator.id);
                    if (thread) await thread.send(`👑 <@${dictator.id}> ⏳ **Plus que ${remainingSecs}s pour prononcer votre sentence !**`);
                }
            } else {
                const alivePlayers = Array.from(this.players.values()).filter(p => p.isAlive);
                const unvoted = alivePlayers.filter(p => !p.voteTarget);
                if (unvoted.length > 0) {
                    const unvotedMentions = unvoted.map(p => `<@${p.id}>`).join(' ');
                    await this.thread.send(`⏳ ${unvotedMentions}\n⏱️ **Plus que ${remainingSecs} secondes pour voter avant la clôture du conseil !**`);
                }
            }
        } else if (this.state === 'NIGHT') {
            // Meute de loups
            if (this.wolfThread) {
                const aliveWolves = Array.from(this.players.values()).filter(p => p.isAlive && p.role.team === 'WEREWOLF' && p.role.id !== 'sorcerer');
                const wolvesVoted = this.nightActions.wolfVotes.size;
                if (wolvesVoted < aliveWolves.length) {
                    const unvotedWolves = aliveWolves.filter(w => !this.nightActions.wolfVotes.has(w.id));
                    const wolfMentions = unvotedWolves.map(w => `<@${w.id}>`).join(' ');
                    await this.wolfThread.send(`🐺 ⏳ ${wolfMentions} **Plus que ${remainingSecs}s pour désigner votre victime !**`);
                }
            }

            // Rôles solo de nuit (notifiés dans leur fil privé)
            const alivePlayers = Array.from(this.players.values()).filter(p => p.isAlive);
            const seer = alivePlayers.find(p => p.role.id === 'seer' && !p.powerless);
            if (seer && !this.nightActions.seerTargetId) {
                const t = this.playerThreads.get(seer.id);
                if (t) await t.send(`🔮 <@${seer.id}> ⏳ **Plus que ${remainingSecs}s pour sonder une âme !**`);
            }

            const guard = alivePlayers.find(p => p.role.id === 'guard' && !p.powerless);
            if (guard && !this.nightActions.guardTargetId) {
                const t = this.playerThreads.get(guard.id);
                if (t) await t.send(`🛡️ <@${guard.id}> ⏳ **Plus que ${remainingSecs}s pour choisir qui protéger !**`);
            }

            if (this.turn === 1) {
                const cupid = alivePlayers.find(p => p.role.id === 'cupid');
                if (cupid && this.nightActions.cupidTargets.length < 2) {
                    const t = this.playerThreads.get(cupid.id);
                    if (t) await t.send(`💘 <@${cupid.id}> ⏳ **Plus que ${remainingSecs}s pour unir deux amants !**`);
                }
            }

            if (this.turn % 2 === 0) {
                const whiteWolf = alivePlayers.find(p => p.role.id === 'white_werewolf');
                if (whiteWolf && !this.nightActions.whiteWolfTargetId) {
                    const t = this.playerThreads.get(whiteWolf.id);
                    if (t) await t.send(`⚪ <@${whiteWolf.id}> ⏳ **Plus que ${remainingSecs}s pour dévorer un loup ou passer ton tour !**`);
                }
            }
        } else if (this.state === 'NIGHT_RESOLUTION') {
            const alivePlayers = Array.from(this.players.values()).filter(p => p.isAlive);
            const witch = alivePlayers.find(p => p.role.id === 'witch' && !p.powerless);
            if (witch && (witch.role.hasLifePotion || witch.role.hasDeathPotion) && !this.nightActions.witchActions.skip && !this.nightActions.witchActions.save && !this.nightActions.witchActions.kill) {
                const t = this.playerThreads.get(witch.id);
                if (t) await t.send(`🧪 <@${witch.id}> ⏳ **Plus que ${remainingSecs}s pour utiliser tes potions !**`);
            }
        }
    }

    clearTimers() {
        if (this.timer) {
            clearTimeout(this.timer);
            this.timer = null;
        }
        if (this.timerUpdate) {
            clearInterval(this.timerUpdate);
            this.timerUpdate = null;
        }
        if (this.halfTimer) {
            clearTimeout(this.halfTimer);
            this.halfTimer = null;
        }
        if (this.hunterTimer) {
            clearTimeout(this.hunterTimer);
            this.hunterTimer = null;
        }
        if (this.cleanupTimeout) {
            clearTimeout(this.cleanupTimeout);
            this.cleanupTimeout = null;
        }
    }

    async checkWinCondition() {
        if (this.state === 'END') return true;

        const alivePlayers = Array.from(this.players.values()).filter(p => p.isAlive);
        const wolves = alivePlayers.filter(p => p.role.team === 'WEREWOLF' && p.role.id !== 'sorcerer');
        const villagers = alivePlayers.filter(p => p.role.team === 'VILLAGE');
        const whiteWolf = alivePlayers.find(p => p.role.id === 'white_werewolf');
        const pyro = alivePlayers.find(p => p.role.id === 'pyromaniac');

        let winningTeam = null;

        // 0. Match Nul (Tout le monde est mort)
        if (alivePlayers.length === 0) {
            winningTeam = 'draw';
            await this.thread.send('💀 **MATCH NUL !** Personne n\'a survécu à ce carnage.');
            const journalEmbed = await this.generateJournal('Match Nul');
            await this.thread.send({ embeds: [journalEmbed] });
        }

        // 1. Victoire du Couple (Priorité)
        if (!winningTeam && alivePlayers.length === 2) {
            const p1 = alivePlayers[0];
            const p2 = alivePlayers[1];
            if (p1.lover === p2.id) {
                winningTeam = 'lovers';
                await this.thread.send('💘 **VICTOIRE DU COUPLE !** L\'amour a triomphé du chaos.');
                const journalEmbed = await this.generateJournal('Victoire du Couple 💖');
                await this.thread.send({ embeds: [journalEmbed] });
            }
        }

        // 2. Victoire du Pyromane (Survivant Unique)
        if (!winningTeam && pyro && alivePlayers.length === 1 && !whiteWolf && wolves.length === 0) {
            winningTeam = 'pyromaniac';
            await this.thread.send('🔥 **VICTOIRE DU PYROMANE !** Il a réduit le village en cendres et rit seul au milieu des ruines.');
            const journalEmbed = await this.generateJournal('Victoire du Pyromane');
            await this.thread.send({ embeds: [journalEmbed] });
        }

        // 3. Victoire du Loup Blanc (Survivant Unique)
        if (!winningTeam && whiteWolf && alivePlayers.length === 1 && wolves.length === 0) {
            winningTeam = 'white_werewolf';
            await this.thread.send('⚪ **VICTOIRE DU LOUP BLANC !** Il a dévoré tout le monde, même ses semblables.');
            const journalEmbed = await this.generateJournal('Victoire du Loup Blanc');
            await this.thread.send({ embeds: [journalEmbed] });
        }

        // 4. Victoire du Village
        const realWolves = wolves.filter(p => p.role.id !== 'sorcerer');
        if (!winningTeam && realWolves.length === 0 && !whiteWolf && !pyro) {
            winningTeam = 'village';
            await this.thread.send('🎉 **VICTOIRE DU VILLAGE !** Tous les loups et menaces ont été éliminés.');
            const journalEmbed = await this.generateJournal('Victoire du Village');
            await this.thread.send({ embeds: [journalEmbed] });
        }

        // Les loups gagnent si leur nombre (sans le Sorcier) dépasse les villageois
        const realWolvesAlive = wolves.filter(p => p.role.id !== 'sorcerer');
        if (!winningTeam && realWolvesAlive.length >= (villagers.length + (pyro ? 1 : 0)) && !whiteWolf && !pyro) {
            winningTeam = 'werewolf';
            await this.thread.send('🐺 **VICTOIRE DES LOUPS-GAROUS !** Ils ont dévoré tout le village.');
            const journalEmbed = await this.generateJournal('Victoire des Loups');
            await this.thread.send({ embeds: [journalEmbed] });
        }

        // Si une équipe a gagné (ou match nul), terminer proprement et enregistrer les statistiques
        if (winningTeam) {
            this.state = 'END';
            this.clearTimers();
            if (this.hunterTimer) {
                clearTimeout(this.hunterTimer);
                this.hunterTimer = null;
            }
            await this.recordGameStats(winningTeam);
            this.manager.endGame(this.channel.id);
            this.cleanupThreads(60000);
            return true;
        }

        return false;
    }

    /**
     * Enregistre les statistiques de la partie
     */
    async recordGameStats(winningTeam) {
        await this.deleteState(); // Game ended normally
        try {
            const playersData = Array.from(this.players.values()).map(p => ({
                id: p.id,
                username: p.username,
                role: p.role,
                team: p.role.team,
                isAlive: p.isAlive,
                lover: p.lover
            }));

            const gameData = {
                wasMayor: this.mayorId ? [this.mayorId] : []
            };

            await recordWerewolfGame(
                this.channel.guildId,
                playersData,
                winningTeam,
                gameData
            );

            console.log(`[Werewolf] Stats enregistrées - Vainqueur: ${winningTeam}`);
        } catch (error) {
            console.error('[Werewolf] Erreur enregistrement stats:', error);
        }
    }


    /**
     * Ajoute un joueur éliminé au thread privé des spectateurs (Cimetière)
     */
    async addPlayerToDeadThread(player) {
        try {
            const { ChannelType } = require('discord.js');
            if (!this.deadThread) {
                this.deadThread = await this.channel.threads.create({
                    name: `👻 Cimetière - Partie de ${this.host.username}`,
                    type: ChannelType.PrivateThread,
                    autoArchiveDuration: 60,
                    invitable: false,
                    reason: 'Salon des spectateurs défunts'
                });
                await this.deadThread.send("👻 **Bienvenue dans le Royaume des Morts !** 🪦\nCe fil privé réunit tous les défunts de la partie. Vous pouvez discuter et commenter les événements en direct sans que les villageois vivants ne puissent vous lire.");
                await this.saveState();
            }

            await this.deadThread.members.add(player.id);
            await this.deadThread.send(`💀 <@${player.id}> (**${player.username}**) a rejoint le repos éternel.`);
        } catch (e) {
            console.error(`[Werewolf] Failed to add ${player.username} to deadThread:`, e);
        }
    }

    /**
     * Supprime les threads de jeu après un délai
     */
    async cleanupThreads(delayMs = 60000) {
        if (this.cleanupTimeout) clearTimeout(this.cleanupTimeout);
        this.cleanupTimeout = setTimeout(async () => {
            try {
                // Supprimer les threads privés des joueurs
                for (const thread of this.playerThreads.values()) {
                    if (thread) await thread.delete().catch(() => { });
                }
                this.playerThreads.clear();
                if (this.wolfThread) await this.wolfThread.delete().catch(() => { });
                if (this.deadThread) await this.deadThread.delete().catch(() => { });

                // Thread principal : archivage plutôt que suppression
                if (this.thread) await this.thread.setArchived(true).catch(() => { });
            } catch (e) {
                console.error('[Werewolf] Error during thread cleanup:', e);
            }
        }, delayMs);
    }

    async handleVillageVoteResult() {
        if (this.state !== 'DAY_VOTING') return;
        this.clearTimers();

        const counts = {};
        for (const player of this.players.values()) {
            if (player.isAlive && player.voteTarget) {
                counts[player.voteTarget] = (counts[player.voteTarget] || 0) + 1;
            }
        }

        // 🐦 Appliquer le malus du Corbeau (+2 votes)
        if (this.nightActions.crowTargetId) {
            const target = this.players.get(this.nightActions.crowTargetId);
            if (target && target.isAlive) {
                counts[target.id] = (counts[target.id] || 0) + 2;
                await this.thread.send(`🐦 **La malédiction du Corbeau** ajoute 2 votes contre <@${target.id}> !`);
            }
        }

        // Stocker AVANT reset pour savoir si c'est un tour dictatorial
        const wasDictatorRound = this.hasDictatorTakenOver;

        let victimId = null;
        if (wasDictatorRound) {
            const dictator = Array.from(this.players.values()).find(p => p.role.id === 'dictator' && p.isAlive);
            victimId = dictator?.voteTarget;
            this.hasDictatorTakenOver = false; // Reset pour le prochain tour
        } else if (Object.keys(counts).length > 0) {
            const maxVotes = Math.max(...Object.values(counts));
            const tied = Object.keys(counts).filter(id => counts[id] === maxVotes);

            if (tied.length === 1) {
                victimId = tied[0];
            } else if (this.mayorId && this.players.get(this.mayorId)?.isAlive) {
                const mayor = this.players.get(this.mayorId);
                const mayorTarget = mayor.voteTarget;
                if (tied.includes(mayorTarget)) {
                    victimId = mayorTarget;
                    await this.thread.send(`⚖️ **Égalité !** Le Maire <@${this.mayorId}> use de son droit de tranchant et désigne <@${victimId}>.`);
                } else {
                    await this.thread.send(`⚖️ **Égalité !** Même le Maire ne peut pas trancher. Personne n'est éliminé ce soir.`);
                }
            } else {
                await this.thread.send(`⚖️ **Égalité !** Sans Maire pour trancher, personne n'est éliminé ce soir.`);
            }
        }

        this.nightActions.crowTargetId = null; // Reset

        if (!victimId) {
            await this.thread.send("⚖️ **Aucun verdict.** Le village n'a pas réussi à se mettre d'accord. Personne n'est éliminé.");
        } else {
            const victim = this.players.get(victimId);

            // 1. Annonce de la condamnation
            if (wasDictatorRound) {
                await this.thread.send(`👑 **Par décret dictatorial**, <@${victim.id}> (**${victim.username}**) est condamné !`);
            } else {
                await this.thread.send(`⚖️ **Le village a tranché.** <@${victim.id}> (**${victim.username}**) est éliminé par le vote populaire !`);
            }

            // 2. Application de la mort (déclenche aussi les effets : Chasseur, Ancien, Héritier...)
            await this.applyDeath(victimId, wasDictatorRound ? 'DICTATOR_DECREE' : 'VILLAGE_VOTE');

            // 3. Révélation du rôle APRÈS la mort (pour que les effets soient traités en premier)
            await this.thread.send(`☠️ **${victim.username}** était : **${victim.role.name} ${victim.role.emoji}**`);
        }

        if (this.pendingHunter) {
            await this.thread.send("🔫 **Le Chasseur se meurt...** Le village retient son souffle en attendant son dernier tir.");
            return;
        }

        if (!(await this.checkWinCondition())) {
            await this.startNight();
        }
    }

    async handleHunterAction(victimId) {
        if (!this.pendingHunter) return;

        // Clear Hunter Timer
        if (this.hunterTimer) {
            clearTimeout(this.hunterTimer);
            this.hunterTimer = null;
        }

        this.pendingHunter = false;
        const hunterVictim = this.players.get(victimId);
        await this.applyDeath(victimId, 'HUNTER_SHOT');
        if (hunterVictim) {
            await this.thread.send(`🔫 Un coup de feu retentit... Dans son dernier souffle, le Chasseur a abattu **${hunterVictim.username}** qui était **${hunterVictim.role.name}**.`);
        }

        if (this.pendingHunter) {
            // Cascade
            await this.thread.send("🔫 **Coups de feu multiples !** Un autre Chasseur sort son arme...");
            return;
        }

        // Reprise différée du jour si nécessaire
        if (this.dayPending) {
            this.dayPending = false;
            await this.startDay();
            return;
        }

        if (!(await this.checkWinCondition())) {
            if (this.state === 'DAY_VOTING') {
                await this.startNight();
            } else if (this.state === 'NIGHT_RESOLUTION' || this.state === 'DAY') {
                await this.concludeNight(); // Reprendre la fin de nuit proprement
            } else if (this.state === 'NIGHT') {
                await this.checkNightEnd();
            }
        }
    }

    async generateJournal(title) {
        // S'assurer que tous les joueurs sont en cache pour les mentions
        await cachePlayersForMentions(this.channel.guild, Array.from(this.players.values()));

        const rawDesc = this.logs.join('\n') || "Aucun événement notable.";
        const safeDesc = rawDesc.length > 4000 ? rawDesc.slice(0, 3997) + '...' : rawDesc;

        const embed = new EmbedBuilder()
            .setTitle(`📜 Journal : ${title}`)
            .setDescription(safeDesc)
            .setColor(this.theme.color)
            .setTimestamp();

        // Reveal all roles - Utiliser Nom + Mention pour parer au bug d'ID
        let revelation = "";
        for (const p of this.players.values()) {
            let status = `${p.isAlive ? '✅' : '💀'} **${p.username}** (<@${p.id}>) : **${p.role?.name || 'Inconnu'}**`;
            if (p.lover) {
                const lover = this.players.get(p.lover);
                status += ` 💘 (Amoureux de **${lover?.username || 'Inconnu'}**)`;
            }
            revelation += status + '\n';
        }
        const safeRevelation = (revelation || 'Aucun joueur.').slice(0, 1020);
        embed.addFields({ name: '🎭 Révélation des rôles', value: safeRevelation });

        return embed;
    }

    async stop() {
        this.clearTimers();
        if (this.hunterTimer) {
            clearTimeout(this.hunterTimer);
            this.hunterTimer = null;
        }

        this.state = 'END';
        this.pendingHunter = false;
        this.dayPending = false;

        if (this.thread) {
            await this.thread.send('🛑 **La partie a été arrêtée manuellement par un administrateur.**').catch(() => {});
        } else if (this.channel) {
            await this.channel.send('🛑 **La partie a été arrêtée manuellement.**').catch(() => {});
        }

        // Nettoyage
        await this.deleteState().catch(() => {});
        this.manager.endGame(this.channel.id);
        this.cleanupThreads(5000);
    }
}

module.exports = Game;
