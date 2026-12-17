const { Shoukaku, Connectors } = require('shoukaku');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const { db } = require('./firebase');
const { isGuildPremium } = require('./subscriptions');

/**
 * =============================================
 * CONFIGURATION LAVALINK v4 avec SHOUKAKU v4
 * =============================================
 */

/**
 * Configuration des nœuds Lavalink avec support multi-nœuds et fallback
 */
function getNodes() {
    const nodes = [];

    // Nœud principal personnalisé depuis les variables d'environnement
    if (process.env.LAVALINK_HOST && process.env.LAVALINK_PORT) {
        nodes.push({
            name: 'CustomMainNode',
            url: `${process.env.LAVALINK_HOST}:${process.env.LAVALINK_PORT}`,
            auth: process.env.LAVALINK_PASSWORD || 'youshallnotpass',
            secure: process.env.LAVALINK_SECURE === 'true'
        });
    }

    // Nœuds de secours publics opérationnels et vérifiés (Lavalink v4)
    const publicNodes = [
        { name: 'Serenetia-Main', url: 'lavalinkv4.serenetia.com:443', auth: 'https://dsc.gg/ajidevserver', secure: true },
        { name: 'Serenetia-Backup', url: 'lavalink.serenetia.com:443', auth: 'https://dsc.gg/ajidevserver', secure: true },
        { name: 'Nazha', url: 'lavalink.nazha.online:443', auth: 'nazhafreelava', secure: true },
        { name: 'Jirayu', url: 'lavalink.jirayu.net:443', auth: 'youshallnotpass', secure: true },
        { name: 'AneFaiz', url: 'lava-v4.millohost.my.id:443', auth: 'https://discord.gg/mjS5J2K3ep', secure: true }
    ];

    // On ajoute les nœuds de secours uniquement s'ils ne sont pas déjà configurés
    for (const pNode of publicNodes) {
        if (!nodes.some(n => n.url.toLowerCase() === pNode.url.toLowerCase())) {
            nodes.push(pNode);
        }
    }

    return nodes;
}

let shoukaku;
let nodeStatus = new Map();
let currentStickyNodeName = null;
let forcedNodeName = null; // Pour forcer un nœud spécifique lors des retries

/**
 * Récupère le meilleur nœud "sticky" (récupère le premier disponible et y reste)
 */
function getStickyNode() {
    if (!shoukaku || !shoukaku.nodes) return null;

    // Si on a déjà un nœud sélectionné et qu'il est connecté, on le garde
    if (currentStickyNodeName) {
        const node = shoukaku.nodes.get(currentStickyNodeName);
        if (node && node.state === 1) { // 1 = CONNECTED
            return node;
        }
    }

    // Sinon, on cherche le premier nœud connecté dans l'ordre de priorité
    const nodes = Array.from(shoukaku.nodes.values());
    const connectedNode = nodes.find(n => n.state === 1);

    if (connectedNode) {
        currentStickyNodeName = connectedNode.name;
        console.log(`🎯 Nouveau nœud sticky sélectionné : ${currentStickyNodeName}`);
        return connectedNode;
    }

    return null;
}

// Stockage des players personnalisés avec queue et metadata
const players = new Map();

/**
 * Classe Player personnalisée pour gérer la queue et les métadonnées
 */
class MusicPlayer {
    constructor(guildId, voiceChannelId, connection) {
        this.guildId = String(guildId);
        this.voiceChannelId = voiceChannelId ? String(voiceChannelId) : null;
        this.connection = connection;
        this.queue = [];
        this.history = []; // Stockage des morceaux déjà joués
        this.current = null;
        this._loop = 'none'; // 'none', 'track', 'queue'
        this.volume = 100;
        this.textChannel = null;
        this.nowPlayingMessage = null;
        this.skipVotes = new Set();
    }

    set loop(val) {
        this._loop = val;
        this.saveQueue();
    }

    get loop() {
        return this._loop || 'none';
    }

    async saveQueue() {
        try {
            if (this.queue.length === 0 && !this.current) {
                await db.collection('music_active_queues').doc(this.guildId).delete().catch(() => {});
                return;
            }

            const serializeTrack = (t) => {
                if (!t) return null;
                return {
                    encoded: t.encoded || null,
                    info: {
                        identifier: t.info?.identifier || null,
                        isSeekable: Boolean(t.info?.isSeekable),
                        author: t.info?.author || 'Inconnu',
                        length: t.info?.length || 0,
                        isStream: Boolean(t.info?.isStream),
                        position: t.info?.position || 0,
                        title: t.info?.title || 'Sans titre',
                        uri: t.info?.uri || null,
                        sourceName: t.info?.sourceName || null,
                        artworkUrl: t.info?.artworkUrl || null
                    },
                    requester: t.requester ? {
                        id: t.requester.id || null,
                        username: t.requester.username || 'Inconnu'
                    } : null
                };
            };

            await db.collection('music_active_queues').doc(this.guildId).set({
                guildId: this.guildId,
                voiceChannelId: this.voiceChannelId || null,
                textChannelId: this.textChannel?.id || null,
                current: serializeTrack(this.current),
                queue: this.queue.map(serializeTrack).filter(Boolean),
                loop: this.loop,
                volume: this.volume,
                lastUpdate: new Date()
            });
        } catch (error) {
            console.error(`[Music] Error saving queue for guild ${this.guildId}:`, error.message || error);
        }
    }

    addTrack(track) {
        this.queue.push(track);
        this.saveQueue();
    }

    nextTrack() {
        if (this.current && this.loop !== 'track') {
            this.history.push(this.current);
            // Limiter l'historique aux 50 derniers morceaux
            if (this.history.length > 50) this.history.shift();
        }

        if (this.loop === 'track' && this.current) {
            this.saveQueue();
            return this.current;
        }
        if (this.loop === 'queue' && this.current) {
            this.queue.push(this.current);
        }
        this.current = this.queue.shift() || null;
        this.saveQueue();
        return this.current;
    }

    previousTrack() {
        if (this.history.length === 0) return null;

        // Si quelque chose joue, on le remet en début de queue
        if (this.current) {
            this.queue.unshift(this.current);
        }

        // On récupère le dernier morceau de l'historique
        this.current = this.history.pop();
        this.saveQueue();
        return this.current;
    }

    shuffle() {
        for (let i = this.queue.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
        }
        this.saveQueue();
    }

    clear() {
        this.queue = [];
        this.current = null;
        this.saveQueue();
    }
}

const initMusic = (client) => {
    const nodes = getNodes();

    if (nodes.length === 0) {
        console.warn('⚠️ Aucun nœud Lavalink configuré. Le système musical sera désactivé.');
        return null;
    }

    shoukaku = new Shoukaku(new Connectors.DiscordJS(client), nodes, {
        moveOnDisconnect: true,
        resume: true,
        resumeTimeout: 60,
        reconnectTries: 5,
        restTimeout: 15,
        nodeResolver: (nodes) => {
            // Si un nœud est forcé (retry), l'utiliser
            if (forcedNodeName) {
                const forced = nodes.get(forcedNodeName);
                if (forced && forced.state === 1) return forced;
            }
            // Sinon, sticky node
            if (currentStickyNodeName) {
                const sticky = nodes.get(currentStickyNodeName);
                if (sticky && sticky.state === 1) return sticky;
            }
            // Sinon, nœud avec le moins de pénalités
            return [...nodes.values()]
                .filter(n => n.state === 1)
                .sort((a, b) => a.penalties - b.penalties)[0];
        }
    });

    // Événements Shoukaku (gestion des nœuds)
    shoukaku.on('ready', (name) => {
        console.log(`🎵 Lavalink Node "${name}" connecté.`);
        nodeStatus.set(name, { connected: true, lastError: null });
    });

    shoukaku.on('error', (name, error) => {
        console.error(`❌ Lavalink Node "${name}" Erreur:`, error.message);
        nodeStatus.set(name, { connected: false, lastError: error.message });
    });

    shoukaku.on('close', (name, code, reason) => {
        console.warn(`⚠️ Lavalink Node "${name}" déconnecté (Code: ${code})`);
        nodeStatus.set(name, { connected: false, lastError: `Déconnecté: ${reason || 'Raison inconnue'}` });
    });

    shoukaku.on('disconnect', (name, playersMoved, moved) => {
        console.warn(`⚠️ Lavalink Node "${name}" déconnecté. ${playersMoved?.length || 0} lecteur(s) affecté(s).`);
        if (moved) {
            console.log(`🔄 Lecteurs migrés vers un autre nœud.`);
        }
    });

    shoukaku.on('reconnecting', (name, info) => {
        console.log(`🔄 Tentative de reconnexion au nœud "${name}" (${info})`);
    });

    shoukaku.on('debug', (name, info) => {
        if (typeof info === 'string' && !info.includes('Node Status Update') && !info.includes('Server Load') && (info.includes('Voice') || info.includes('Session'))) {
            console.log(`[Shoukaku Debug] [${name}] ${info}`);
        }
    });

    shoukaku.on('raw', (name, json) => {
        if (json.op === 'event' || json.op === 'playerUpdate' || json.op === 'stats') return;
        console.log(`[Shoukaku Raw] [${name}] op=${json.op}`);
    });

    return shoukaku;
};

/**
 * Crée ou récupère un player pour un serveur
 */
async function getPlayer(guildId, channelId, shardId) {
    const sGuildId = String(guildId);
    const sChannelId = String(channelId);
    const nShardId = Number(shardId) || 0;

    // Si un player existe déjà
    if (players.has(sGuildId)) {
        const player = players.get(sGuildId);
        const conn = shoukaku?.connections?.get(sGuildId);

        // Si la connexion vocale sous-jacente est fermée/déconnectée
        if (!conn || conn.state === 3 /* DISCONNECTED */) {
            console.log(`[Music] 🔄 Connexion vocale expirée pour ${sGuildId}, recréation...`);
            destroyPlayer(sGuildId);
        } else {
            // Si le salon a changé, déplacer la connexion
            if (player.voiceChannelId !== sChannelId) {
                try {
                    conn.channelId = sChannelId;
                    conn.sendVoiceUpdate();
                    player.voiceChannelId = sChannelId;
                    player.saveQueue();
                } catch (e) {
                    console.error(`[Music] Erreur lors du changement de salon vocal pour ${sGuildId}:`, e.message);
                }
            }
            return player;
        }
    }

    if (!shoukaku || !shoukaku.nodes) {
        throw new Error('Le système musical n\'est pas initialisé');
    }

    // Récupérer tous les nœuds connectés, triés par pénalités
    const allNodes = Array.from(shoukaku.nodes.values())
        .filter(n => n.state === 1)
        .sort((a, b) => a.penalties - b.penalties);

    if (allNodes.length === 0) {
        throw new Error('Aucun nœud Lavalink disponible actuellement');
    }

    console.log(`[Music] 📡 ${allNodes.length} nœud(s) Lavalink connecté(s): ${allNodes.map(n => n.name).join(', ')}`);

    let lastError = null;

    // Essayer chaque nœud disponible jusqu'à ce qu'un fonctionne
    for (let i = 0; i < allNodes.length; i++) {
        const targetNode = allNodes[i];
        console.log(`[Music] 🔄 Tentative via "${targetNode.name}" (session: ${targetNode.sessionId}) [${i + 1}/${allNodes.length}]...`);

        forcedNodeName = targetNode.name;

        try {
            // Nettoyer toute ancienne connexion orpheline dans Shoukaku avant de joindre
            if (shoukaku.connections.has(sGuildId)) {
                try {
                    const oldConn = shoukaku.connections.get(sGuildId);
                    oldConn.disconnect();
                    shoukaku.connections.delete(sGuildId);
                } catch (_) {}
            }

            const connection = await shoukaku.joinVoiceChannel({
                guildId: sGuildId,
                channelId: sChannelId,
                shardId: nShardId,
                deaf: true
            });

            // Succès ! Réinitialiser le forçage
            forcedNodeName = null;
            currentStickyNodeName = targetNode.name;
            console.log(`[Music] ✅ Connecté au salon vocal via "${targetNode.name}" !`);

            const player = new MusicPlayer(sGuildId, sChannelId, connection);
            players.set(sGuildId, player);

            // Gérer la fin d'une piste
            connection.on('end', async (data) => {
                if (data.reason === 'replaced') return;

                if (data.reason === 'loadFailed') {
                    console.warn(`[Music] ⚠️ Piste précédente marquée en échec (loadFailed). Passage au morceau suivant...`);
                    if (player.textChannel) {
                        player.textChannel.send('⚠️ Ce morceau n\'a pas pu être lu. Passage au suivant...').catch(() => {});
                    }
                }

                const nextTrack = player.nextTrack();
                if (nextTrack) {
                    await playTrack(player, nextTrack);
                } else {
                    if (player.textChannel) {
                        player.textChannel.send('📂 La file d\'attente est vide. À bientôt !').catch(() => { });
                    }
                    destroyPlayer(sGuildId);
                }
            });

            // Gérer les exceptions de piste (Lavalink émet toujours TrackEndEvent loadFailed juste après, donc on évite le double-skip)
            connection.on('exception', (data) => {
                console.error(`[Music] ❌ TrackException sur ${sGuildId}:`, data.exception?.message || data);
                if (player.textChannel) {
                    player.textChannel.send(`⚠️ Erreur de lecture : **${data.exception?.message || 'Erreur audio'}**. Passage au morceau suivant...`).catch(() => {});
                }
            });

            // Gérer les blocages de streaming (TrackStuckEvent)
            connection.on('stuck', async (data) => {
                console.warn(`[Music] ⚠️ Piste bloquée sur ${sGuildId} (${data.thresholdMs}ms). Morceau suivant...`);
                const nextTrack = player.nextTrack();
                if (nextTrack) {
                    await playTrack(player, nextTrack);
                } else {
                    destroyPlayer(sGuildId);
                }
            });

            connection.on('closed', (data) => {
                console.warn(`⚠️ Connexion vocale fermée pour ${sGuildId} (code: ${data.code}, raison: ${data.reason})`);
                // Déconnexion volontaire ou expulsion (ex: 4014)
                if (data.code === 4014 || data.code === 4006 || data.code === 1000) {
                    destroyPlayer(sGuildId);
                }
            });

            connection.on('error', (error) => {
                console.error(`❌ Erreur player ${sGuildId}:`, error.message || error);
            });

            return player;
        } catch (error) {
            lastError = error;
            forcedNodeName = null;

            console.error(`[Music] ❌ Échec via "${targetNode.name}": ${error.message || error}`);

            if (currentStickyNodeName === targetNode.name) {
                currentStickyNodeName = null;
            }

            if (i < allNodes.length - 1) {
                console.log(`[Music] ⏳ Essai du nœud suivant...`);
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        }
    }

    console.error(`[Music] 💀 Tous les nœuds Lavalink ont échoué (${allNodes.length} testés).`);
    throw lastError;
}

/**
 * Joue une piste
 */
async function playTrack(player, track) {
    if (!player || !track || !player.connection) return;

    player.current = track;
    player.skipVotes = new Set();
    player.saveQueue();

    try {
        await player.connection.playTrack({ track: { encoded: track.encoded } });
    } catch (err) {
        console.error(`[Music] Erreur lors de la lecture sur ${player.guildId}:`, err.message || err);
        if (player.textChannel) {
            player.textChannel.send(`❌ Erreur lors du lancement de la lecture : ${err.message || 'Erreur inconnue'}`).catch(() => {});
        }
        const next = player.nextTrack();
        if (next) return playTrack(player, next);
        return;
    }

    // Envoyer l'embed "En lecture"
    if (player.textChannel) {
        try {
            const row = new ActionRowBuilder()
                .addComponents(
                    new ButtonBuilder().setCustomId('music_back').setEmoji('⏮️').setStyle(ButtonStyle.Primary),
                    new ButtonBuilder().setCustomId('music_pause').setEmoji('⏸️').setStyle(ButtonStyle.Danger),
                    new ButtonBuilder().setCustomId('music_skip').setEmoji('⏭️').setStyle(ButtonStyle.Primary),
                    new ButtonBuilder().setCustomId('music_stop').setEmoji('⏹️').setStyle(ButtonStyle.Secondary),
                    new ButtonBuilder().setCustomId('music_loop').setEmoji('🔁').setStyle(ButtonStyle.Secondary)
                );

            const row2 = new ActionRowBuilder()
                .addComponents(
                    new ButtonBuilder().setCustomId('music_queue').setEmoji('📝').setLabel('File').setStyle(ButtonStyle.Secondary),
                    new ButtonBuilder().setCustomId('music_voteskip').setEmoji('🗳️').setLabel('Vote Skip').setStyle(ButtonStyle.Secondary),
                    new ButtonBuilder().setCustomId('music_shuffle').setEmoji('🔀').setLabel('Aléatoire').setStyle(ButtonStyle.Secondary)
                );

            const artworkUrl = (track.info?.artworkUrl && typeof track.info.artworkUrl === 'string' && track.info.artworkUrl.startsWith('http'))
                ? track.info.artworkUrl
                : null;

            const embed = new EmbedBuilder()
                .setColor('#febc11')
                .setTitle('🎵 En lecture')
                .setDescription(`**[${track.info.title}](${track.info.uri || 'https://discord.com'})**`)
                .addFields(
                    { name: 'Durée', value: formatTime(track.info.length), inline: true },
                    { name: 'Artiste', value: track.info.author || 'Inconnu', inline: true }
                )
                .setFooter({ text: `Demandé par ${track.requester?.username || 'Inconnu'}` });

            if (artworkUrl) {
                embed.setThumbnail(artworkUrl);
            }

            // Supprimer l'ancien message
            if (player.nowPlayingMessage) {
                player.nowPlayingMessage.delete().catch(() => { });
            }

            // Vérifier le premium pour l'affichage
            const premiumStatus = await isGuildPremium(player.guildId).catch(() => ({ isPremium: true }));

            if (!premiumStatus.isPremium) {
                // Affichage simplifié "Clean Mode" pour les non-Premium
                player.nowPlayingMessage = await player.textChannel.send({
                    content: `🎵 **En train de jouer : [${track.info.title}](${track.info.uri || ''})** 🎧`,
                    components: [row]
                }).catch(() => null);
            } else {
                // Affichage avec Embed pour les premium
                player.nowPlayingMessage = await player.textChannel.send({
                    embeds: [embed],
                    components: [row, row2]
                }).catch(() => null);
            }
        } catch (msgErr) {
            console.error('[Music] Erreur notification NowPlaying:', msgErr.message);
        }
    }
}

/**
 * Recherche des pistes (Gère Lavalink v4 avec Retry multi-nœuds et multi-sources)
 */
async function search(query, requester, platform = 'youtube') {
    if (!shoukaku || !shoukaku.nodes) {
        throw new Error('Le système musical n\'est pas encore initialisé.');
    }

    const nodes = Array.from(shoukaku.nodes.values()).filter(n => n.state === 1);
    if (nodes.length === 0) {
        throw new Error('Aucun nœud Lavalink disponible actuellement');
    }

    const stickyNode = getStickyNode();
    const sortedNodes = nodes.sort((a, b) => (a.name === stickyNode?.name ? -1 : 1));

    // Préparer les variantes de recherche selon la plateforme choisie
    const queriesToTry = [];
    if (query.startsWith('http://') || query.startsWith('https://')) {
        queriesToTry.push(query);
    } else if (query.includes(':') && Object.values(SEARCH_ENGINES).some(prefix => query.startsWith(prefix))) {
        queriesToTry.push(query);
    } else {
        const plat = (platform || 'youtube').toLowerCase();
        const prefixMap = {
            'spotify': SEARCH_ENGINES.SPOTIFY,
            'deezer': SEARCH_ENGINES.DEEZER,
            'applemusic': SEARCH_ENGINES.APPLE_MUSIC,
            'ytmusic': SEARCH_ENGINES.YOUTUBE_MUSIC,
            'soundcloud': SEARCH_ENGINES.SOUNDCLOUD,
            'youtube': SEARCH_ENGINES.YOUTUBE
        };

        const primaryPrefix = prefixMap[plat] || SEARCH_ENGINES.YOUTUBE;
        queriesToTry.push(`${primaryPrefix}:${query}`);

        // Ajout des fallbacks pour garantir qu'un résultat soit toujours trouvé
        const fallbackPrefixes = [
            SEARCH_ENGINES.SPOTIFY,
            SEARCH_ENGINES.DEEZER,
            SEARCH_ENGINES.YOUTUBE,
            SEARCH_ENGINES.YOUTUBE_MUSIC,
            SEARCH_ENGINES.APPLE_MUSIC,
            SEARCH_ENGINES.SOUNDCLOUD
        ];

        for (const p of fallbackPrefixes) {
            const candidate = `${p}:${query}`;
            if (!queriesToTry.includes(candidate)) {
                queriesToTry.push(candidate);
            }
        }
    }

    let lastError = null;

    for (const q of queriesToTry) {
        for (const node of sortedNodes) {
            try {
                const result = await node.rest.resolve(q);

                if (!result || result.loadType === 'empty') continue;
                if (result.loadType === 'error') {
                    console.warn(`[Music] Erreur sur le nœud ${node.name} (${q}):`, result.data);
                    continue;
                }

                let tracks = [];
                let playlistInfo = null;

                if (result.loadType === 'playlist') {
                    tracks = result.data.tracks || [];
                    playlistInfo = result.data.info;
                } else if (result.loadType === 'track') {
                    tracks = [result.data];
                } else if (result.loadType === 'search') {
                    tracks = Array.isArray(result.data) ? result.data : (result.data?.tracks || []);
                }

                if (tracks.length > 0) {
                    const safeRequester = requester ? { id: requester.id || null, username: requester.username || 'Inconnu' } : null;
                    const formattedTracks = tracks.map(track => ({
                        ...track,
                        requester: safeRequester
                    }));
                    return { loadType: result.loadType, tracks: formattedTracks, playlistInfo };
                }
            } catch (error) {
                console.error(`[Music] Échec de recherche sur le nœud ${node.name} (${q}):`, error.message || error);
                lastError = error;
            }
        }
    }

    if (lastError) throw lastError;
    return { loadType: 'empty', tracks: [] };
}

/**
 * Détruit un player
 */
function destroyPlayer(guildId) {
    const sGuildId = String(guildId);
    const player = players.get(sGuildId);
    if (player) {
        if (player.nowPlayingMessage) {
            player.nowPlayingMessage.delete().catch(() => { });
        }
        players.delete(sGuildId);
        db.collection('music_active_queues').doc(sGuildId).delete().catch(() => {});
    }
    if (shoukaku) {
        shoukaku.leaveVoiceChannel(sGuildId).catch(err => {
            console.warn(`[Music] Erreur déconnexion vocale pour ${sGuildId}:`, err.message);
        });
    }
}

/**
 * Formate le temps en mm:ss ou hh:mm:ss
 */
function formatTime(ms) {
    if (isNaN(ms) || ms <= 0) return '00:00';
    const seconds = Math.floor((ms / 1000) % 60);
    const minutes = Math.floor((ms / (1000 * 60)) % 60);
    const hours = Math.floor(ms / (1000 * 60 * 60));

    const parts = [];
    if (hours > 0) parts.push(hours);
    parts.push(minutes < 10 && hours > 0 ? `0${minutes}` : minutes);
    parts.push(seconds < 10 ? `0${seconds}` : seconds);

    return parts.join(':');
}

/**
 * Obtient l'instance Shoukaku
 */
const getShoukaku = () => shoukaku;

/**
 * Obtient un player existant
 */
const getExistingPlayer = (guildId) => players.get(String(guildId));

/**
 * Obtient le statut des nœuds
 */
const getNodesStatus = () => {
    if (!shoukaku || !shoukaku.nodes) return [];
    const status = [];
    for (const node of shoukaku.nodes.values()) {
        status.push({
            name: node.name,
            connected: node.state === 1,
            lastError: nodeStatus.get(node.name)?.lastError || null
        });
    }
    return status;
};

/**
 * Vérifie si le système musical est disponible
 */
const isMusicAvailable = () => {
    if (!shoukaku || !shoukaku.nodes) return false;
    return Array.from(shoukaku.nodes.values()).some(n => n.state === 1);
};

// =====================
// SYSTÈME DE PLAYLISTS
// =====================

async function savePlaylist(guildId, userId, name, tracks) {
    try {
        const playlistRef = db.collection('guilds').doc(guildId)
            .collection('playlists').doc();

        await playlistRef.set({
            name,
            createdBy: userId,
            tracks: tracks.map(t => ({
                title: t.info?.title || t.title || 'Sans titre',
                uri: t.info?.uri || t.uri || null,
                author: t.info?.author || t.author || 'Inconnu',
                length: t.info?.length || t.length || 0,
                artworkUrl: t.info?.artworkUrl || t.thumbnail || null
            })),
            createdAt: new Date(),
            updatedAt: new Date()
        });

        return { success: true, id: playlistRef.id };
    } catch (error) {
        console.error('[Music] Erreur sauvegarde playlist:', error);
        return { success: false, error: error.message };
    }
}

async function loadPlaylist(guildId, playlistId) {
    try {
        const playlistDoc = await db.collection('guilds').doc(guildId)
            .collection('playlists').doc(playlistId).get();

        if (!playlistDoc.exists) {
            return { success: false, error: 'Playlist introuvable' };
        }

        return { success: true, playlist: playlistDoc.data() };
    } catch (error) {
        console.error('[Music] Erreur chargement playlist:', error);
        return { success: false, error: error.message };
    }
}

async function getPlaylists(guildId, userId = null) {
    try {
        let query = db.collection('guilds').doc(guildId).collection('playlists');

        if (userId) {
            query = query.where('createdBy', '==', userId);
        }

        const snapshot = await query.orderBy('createdAt', 'desc').limit(20).get();

        const playlists = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));

        return { success: true, playlists };
    } catch (error) {
        console.error('[Music] Erreur liste playlists:', error);
        return { success: false, error: error.message };
    }
}

async function deletePlaylist(guildId, playlistId, userId) {
    try {
        const playlistRef = db.collection('guilds').doc(guildId)
            .collection('playlists').doc(playlistId);

        const playlistDoc = await playlistRef.get();

        if (!playlistDoc.exists) {
            return { success: false, error: 'Playlist introuvable' };
        }

        if (playlistDoc.data().createdBy !== userId) {
            return { success: false, error: 'Vous ne pouvez supprimer que vos propres playlists' };
        }

        await playlistRef.delete();
        return { success: true };
    } catch (error) {
        console.error('[Music] Erreur suppression playlist:', error);
        return { success: false, error: error.message };
    }
}

// =====================
// SYSTÈME DE VOTE SKIP
// =====================

function handleVoteSkip(player, userId, voiceChannel) {
    if (!player || !voiceChannel) {
        return { success: false, error: 'Lecteur ou salon vocal introuvable' };
    }

    if (player.skipVotes.has(userId)) {
        return { success: false, error: 'Tu as déjà voté !' };
    }

    player.skipVotes.add(userId);

    const membersInVoice = voiceChannel.members.filter(m => !m.user.bot).size;
    const requiredVotes = Math.max(1, Math.ceil(membersInVoice / 2));
    const currentVotes = player.skipVotes.size;

    if (currentVotes >= requiredVotes) {
        player.connection.stopTrack();
        player.skipVotes = new Set();
        return { success: true, skipped: true, current: currentVotes, required: requiredVotes };
    }

    return { success: true, skipped: false, current: currentVotes, required: requiredVotes };
}

// =====================
// SEARCH HELPERS
// =====================

const SEARCH_ENGINES = {
    YOUTUBE: 'ytsearch',
    YOUTUBE_MUSIC: 'ytmsearch',
    SPOTIFY: 'spsearch',
    SOUNDCLOUD: 'scsearch',
    DEEZER: 'dzsearch',
    APPLE_MUSIC: 'amsearch'
};

function getSearchQuery(query) {
    if (query.startsWith('http://') || query.startsWith('https://')) {
        return query;
    }
    if (query.includes(':') && Object.values(SEARCH_ENGINES).some(prefix => query.startsWith(prefix))) {
        return query;
    }
    return `${SEARCH_ENGINES.YOUTUBE}:${query}`;
}

function formatSearchQuery(query, source = 'youtube') {
    const prefixes = {
        'youtube': SEARCH_ENGINES.YOUTUBE,
        'ytmusic': SEARCH_ENGINES.YOUTUBE_MUSIC,
        'spotify': SEARCH_ENGINES.SPOTIFY,
        'soundcloud': SEARCH_ENGINES.SOUNDCLOUD,
        'deezer': SEARCH_ENGINES.DEEZER,
        'applemusic': SEARCH_ENGINES.APPLE_MUSIC
    };

    const prefix = prefixes[source.toLowerCase()] || SEARCH_ENGINES.YOUTUBE;
    return `${prefix}:${query}`;
}

async function resumeQueues(client) {
    if (!shoukaku) return;
    console.log('[Music] Checking for active music queues to restore...');
    try {
        const snapshot = await db.collection('music_active_queues').get();
        for (const doc of snapshot.docs) {
            const data = doc.data();
            try {
                const guild = await client.guilds.fetch(data.guildId).catch(() => null);
                if (!guild) continue;

                const voiceChannel = await client.channels.fetch(data.voiceChannelId).catch(() => null);
                if (!voiceChannel) continue;

                console.log(`[Music] Restoring queue for guild ${data.guildId} in voice channel ${data.voiceChannelId}...`);

                const player = await getPlayer(data.guildId, data.voiceChannelId, guild.shardId);
                if (data.textChannelId) {
                    player.textChannel = await client.channels.fetch(data.textChannelId).catch(() => null);
                }

                player.queue = data.queue || [];
                player._loop = data.loop || 'none';
                player.volume = data.volume || 100;
                
                if (data.current) {
                    await playTrack(player, data.current);
                } else if (player.queue.length > 0) {
                    const next = player.nextTrack();
                    if (next) await playTrack(player, next);
                }
            } catch (err) {
                console.error(`[Music] Failed to restore queue for guild ${doc.id}:`, err);
            }
        }
    } catch (e) {
        console.error('[Music] Error in resumeQueues:', e);
    }
}

module.exports = {
    initMusic,
    getShoukaku,
    getPlayer,
    getExistingPlayer,
    destroyPlayer,
    search,
    playTrack,
    getNodesStatus,
    isMusicAvailable,
    formatTime,
    // Playlists
    savePlaylist,
    loadPlaylist,
    getPlaylists,
    deletePlaylist,
    // Vote Skip
    handleVoteSkip,
    // Search
    SEARCH_ENGINES,
    getSearchQuery,
    formatSearchQuery,
    resumeQueues,
    // Backward compatibility
    getKazagumo: getShoukaku
};
