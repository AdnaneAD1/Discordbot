const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { db } = require('./firebase');
const Parser = require('rss-parser');
const axios = require('axios');
const { HttpsProxyAgent } = require('https-proxy-agent');
const parser = new Parser();

const getChannel = async (client, channelId) => {
    if (!channelId) return null;
    return client.channels.cache.get(channelId) || await client.channels.fetch(channelId).catch(() => null);
};

const isValidHttpUrl = (url) => typeof url === 'string' && /^https?:\/\//i.test(url.trim());

const isNumericId = (val) => typeof val === 'string' && /^\d+$/.test(val.trim());

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const TIKTOK_USER_AGENTS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
];
const pickUA = () => TIKTOK_USER_AGENTS[Math.floor(Math.random() * TIKTOK_USER_AGENTS.length)];

// Backoff adaptatif pour éviter les blocages IP 403/429 sur Render
let tiktokLiveCooldownUntil = 0;
let tiktokLiveFailStreak = 0;
let tiktokEmbedCooldownUntil = 0;
let tiktokEmbedFailStreak = 0;

// Helpers pour le relais Cloudflare Worker (vidéos /embed) et rotation de proxys HTTP (Live & fallback)
const getRelayBaseUrl = () => (process.env.TIKTOK_RELAY_URL || '').trim().replace(/\/+$/, '');
const getRelayHeaders = () => {
    const h = {};
    if (process.env.TIKTOK_RELAY_SECRET) {
        h['x-relay-secret'] = process.env.TIKTOK_RELAY_SECRET;
    }
    return h;
};

// Parse TIKTOK_PROXY_URL : supporte 1 ou plusieurs proxys séparés par virgule/retour à la ligne
// Formats acceptés : "http://user:pass@ip:port" OU format Webshare brut "ip:port:user:pass"
let proxyIndex = 0;
const getTikTokProxies = () => {
    const raw = (process.env.TIKTOK_PROXY_URL || '').trim();
    if (!raw) return [];
    return raw
        .split(/[\n,;]+/)
        .map(s => s.trim())
        .filter(Boolean)
        .map(entry => {
            if (/^https?:\/\//i.test(entry)) return entry;
            // Format Webshare "host:port:user:pass"
            const parts = entry.split(':');
            if (parts.length === 4) {
                const [host, port, user, pass] = parts;
                return `http://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}:${port}`;
            }
            return `http://${entry}`;
        });
};

// Effectue un GET axios avec rotation automatique sur tous les proxys configurés
const axiosGetWithProxyRotation = async (url, headers, timeout = 10000) => {
    const proxies = getTikTokProxies();
    if (proxies.length === 0) {
        return axios.get(url, { headers, timeout });
    }

    let lastError = null;
    for (let attempt = 0; attempt < proxies.length; attempt++) {
        const idx = (proxyIndex + attempt) % proxies.length;
        const proxyUrl = proxies[idx];
        try {
            const agent = new HttpsProxyAgent(proxyUrl);
            const res = await axios.get(url, {
                headers,
                httpsAgent: agent,
                proxy: false,
                timeout
            });
            proxyIndex = (idx + 1) % proxies.length; // Avancer pour répartir la charge
            return res;
        } catch (err) {
            lastError = err;
            const status = err.response?.status;
            // Si erreur réseau ou blocage 403/429, on tente immédiatement le proxy suivant
            if (attempt < proxies.length - 1 && (!status || status === 403 || status === 429 || status >= 500)) {
                continue;
            }
            break;
        }
    }
    throw lastError;
};

// Pré-vérification légère via Countik (ne bloque pas les IP Render) pour éviter d'appeler /embed inutilement
const fetchCountikProfile = async (username, cycleCache) => {
    const key = `countik:${username.toLowerCase()}`;
    if (cycleCache.has(key)) return cycleCache.get(key);
    try {
        const res = await axios.get(`https://countik.com/api/exist/${encodeURIComponent(username)}`, {
            headers: { 'User-Agent': pickUA(), 'Accept': 'application/json' },
            timeout: 8000
        });
        const data = (res.data && res.data.status === 'success') ? res.data : null;
        cycleCache.set(key, data);
        return data;
    } catch {
        cycleCache.set(key, null);
        return null;
    }
};

const checkTwitch = async (client, account) => {
    if (!process.env.TWITCH_CLIENT_ID || !process.env.TWITCH_ACCESS_TOKEN) {
        return; // Skip if credentials are missing
    }

    try {
        const response = await axios.get(`https://api.twitch.tv/helix/streams?user_login=${account.username}`, {
            headers: {
                'Client-ID': process.env.TWITCH_CLIENT_ID,
                'Authorization': `Bearer ${process.env.TWITCH_ACCESS_TOKEN}`
            }
        });

        const stream = response.data.data[0];
        if (stream && !account.isLive) {
            const channel = await getChannel(client, account.channelId);
            if (channel) {
                const embed = new EmbedBuilder()
                    .setColor('#6441a5')
                    .setTitle(`🟣 LIVE : ${stream.user_name} est en direct !`)
                    .setDescription(`**Titre :** ${stream.title}\n**Jeu :** ${stream.game_name}`)
                    .setURL(`https://twitch.tv/${stream.user_login}`)
                    .setThumbnail(stream.thumbnail_url.replace('{width}', '1280').replace('{height}', '720'))
                    .setTimestamp();

                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setLabel('▶️ Regarder le live')
                        .setStyle(ButtonStyle.Link)
                        .setURL(`https://twitch.tv/${stream.user_login}`)
                );

                await channel.send({
                    content: `@everyone 🚨 **ALERTE LIVE** : **${stream.user_name}** est en live sur Twitch !`,
                    embeds: [embed],
                    components: [row]
                });
                await db.collection('socials').doc(account.id).update({ isLive: true });
            }
        } else if (!stream && account.isLive) {
            await db.collection('socials').doc(account.id).update({ isLive: false });
        }
    } catch (error) {
        console.error('Twitch Check Error:', error.message);
    }
};

const checkYouTube = async (client, account) => {
    try {
        const feed = await parser.parseURL(`https://www.youtube.com/feeds/videos.xml?channel_id=${account.username}`);
        const lastVideo = feed.items[0];

        if (lastVideo && lastVideo.id !== account.lastPostId) {
            const channel = await getChannel(client, account.channelId);
            if (channel) {
                const videoId = lastVideo.id.replace('yt:video:', '');
                const thumbnailUrl = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

                const embed = new EmbedBuilder()
                    .setColor('#ff0000')
                    .setTitle(`🔴 NOUVELLE VIDÉO : ${lastVideo.author || 'YouTube'}`)
                    .setDescription(lastVideo.title)
                    .setURL(lastVideo.link)
                    .setImage(thumbnailUrl)
                    .setTimestamp(new Date(lastVideo.isoDate || Date.now()));

                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setLabel('▶️ Regarder la vidéo')
                        .setStyle(ButtonStyle.Link)
                        .setURL(lastVideo.link)
                );

                await channel.send({
                    content: `📢 **NOUVELLE VIDÉO** : @everyone **${lastVideo.author || 'YouTube'}** vient de publier une vidéo !`,
                    embeds: [embed],
                    components: [row]
                });
                await db.collection('socials').doc(account.id).update({ lastPostId: lastVideo.id });
            }
        }
    } catch (error) {
        console.error('YouTube Check Error:', error.message);
    }
};

const checkTikTok = async (client, account, cycleCache = new Map()) => {
    if (!account.username || !account.channelId) return;

    const username = account.username.replace('@', '').trim();
    const userKey = username.toLowerCase();
    const defaultAvatar = 'https://cdn.pixabay.com/photo/2021/01/30/06/42/tiktok-5962992_1280.png';
    let nickname = account.nickname || username;
    let userAvatar = isValidHttpUrl(account.userAvatar) ? account.userAvatar : defaultAvatar;

    // Helper to extract JSON data from script tags (order-independent attributes)
    const extractJson = (html, scriptId) => {
        try {
            const regex = new RegExp(`<script[^>]*id="${scriptId}"[^>]*>([\\s\\S]*?)<\/script>`);
            const match = html.match(regex);
            return match ? JSON.parse(match[1]) : null;
        } catch (e) { return null; }
    };

    // --- 1. LIVE DETECTION & DATA (Proxys rotatifs TIKTOK_PROXY_URL si configurés, sinon direct) ---
    const relayBase = getRelayBaseUrl();
    if (Date.now() >= tiktokLiveCooldownUntil) {
        try {
            let roomData;
            const liveCacheKey = `live:${userKey}`;
            if (cycleCache.has(liveCacheKey)) {
                roomData = cycleCache.get(liveCacheKey);
            } else {
                const liveApiUrl = `https://www.tiktok.com/api-live/user/room/?aid=1988&sourceType=54&uniqueId=${encodeURIComponent(username)}`;

                const response = await axiosGetWithProxyRotation(
                    liveApiUrl,
                    {
                        'User-Agent': pickUA(),
                        'Accept': 'application/json, text/plain, */*',
                        'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
                        'Referer': 'https://www.tiktok.com/'
                    },
                    12000
                );

                roomData = response.data?.data || null;
                cycleCache.set(liveCacheKey, roomData);
                tiktokLiveFailStreak = 0; // Reset backoff en cas de succès
            }

            const user = roomData?.user;
            const liveRoom = roomData?.liveRoom;

        const isLive = user?.status === 2 || liveRoom?.status === 2;

        if (user?.nickname) nickname = user.nickname;
        const liveTitle = liveRoom?.title || `Live de ${nickname}`;

        const rawLiveCover = liveRoom?.coverUrl ||
            liveRoom?.cover?.url_list?.[0] ||
            user?.avatarLarger;
        const liveCover = isValidHttpUrl(rawLiveCover) ? rawLiveCover : null;
        if (isValidHttpUrl(user?.avatarLarger)) {
            userAvatar = user.avatarLarger;
        }
        const viewerCount = liveRoom?.liveRoomStats?.userCount || liveRoom?.viewerCount || 0;
        const startTime = liveRoom?.startTime; // Unix timestamp in seconds

        // SAUVEGARDE SYSTÉMATIQUE DE L'AVATAR (pour les commandes manuelles)
        if (userAvatar && userAvatar !== 'https://cdn.pixabay.com/photo/2021/01/30/06/42/tiktok-5962992_1280.png') {
            await db.collection('socials').doc(account.id).update({ userAvatar }).catch(() => null);
        }

        // --- LIVE NOTIFICATION LOGIC ---
        let durationText = "En direct";
        const now = Date.now();
        if (startTime) {
            const diff = Math.floor(now / 1000) - startTime;
            const hours = Math.floor(diff / 3600);
            const minutes = Math.floor((diff % 3600) / 60);
            durationText = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
        }

        // --- LIVE NOTIFICATION LOGIC ---
        try {
            const ONE_HOUR = 60 * 60 * 1000;

            // Went LIVE (First announcement)
            if (isLive && !account.isLive) {
                if (account.isLive === undefined) {
                    // Initialize for first time without spamming
                    await db.collection('socials').doc(account.id).update({ isLive: true, lastLiveMessageTime: now });
                } else {
                    const channel = await getChannel(client, account.channelId);
                    if (channel) {
                        const embed = new EmbedBuilder()
                            .setColor('#ff0050')
                            .setTitle(`🔴 ${nickname} est en LIVE sur TikTok !`)
                            .setDescription(liveTitle)
                            .setURL(`https://www.tiktok.com/@${username}/live`)
                            .setThumbnail(userAvatar)
                            .addFields(
                                { name: 'Durée', value: `⏳ \`${durationText}\``, inline: true }
                            )
                            .setTimestamp();

                        if (liveCover) embed.setImage(liveCover);

                        const row = new ActionRowBuilder().addComponents(
                            new ButtonBuilder()
                                .setLabel('▶️ Regarder le live')
                                .setStyle(ButtonStyle.Link)
                                .setURL(`https://www.tiktok.com/@${username}/live`)
                        );

                        await channel.send({
                            content: `@everyone 🚨 **ALERTE LIVE** : **${nickname}** lance son stream !`,
                            embeds: [embed],
                            components: [row]
                        });

                        await db.collection('socials').doc(account.id).update({
                            isLive: true,
                            lastLiveMessageTime: now
                        });
                        console.log(`[TikTok-Live] Alerte LIVE envoyée pour ${username} ("${liveTitle}")`);
                    } else {
                        console.warn(`[TikTok-Live] Salon introuvable (${account.channelId}) pour ${username}`);
                    }
                }
            }
            // REMINDER (Still Live)
            else if (isLive && account.isLive) {
                const lastTime = account.lastLiveMessageTime || 0;
                if (now - lastTime > ONE_HOUR) {
                    const channel = await getChannel(client, account.channelId);
                    if (channel) {
                        const embed = new EmbedBuilder()
                            .setColor('#ff0050')
                            .setTitle(`⏳ Rappel : ${nickname} est toujours en LIVE !`)
                            .setDescription(`Rejoignez le stream si ce n'est pas déjà fait !\n\n**${liveTitle}**`)
                            .setURL(`https://www.tiktok.com/@${username}/live`)
                            .setThumbnail(userAvatar)
                            .addFields(
                                { name: 'Durée', value: `⏳ \`${durationText}\``, inline: true }
                            )
                            .setTimestamp();

                        if (liveCover) embed.setImage(liveCover);

                        const row = new ActionRowBuilder().addComponents(
                            new ButtonBuilder()
                                .setLabel('▶️ Rejoindre maintenant')
                                .setStyle(ButtonStyle.Link)
                                .setURL(`https://www.tiktok.com/@${username}/live`)
                        );

                        await channel.send({
                            content: `📢 **RAPPEL** : @everyone Le live de **${nickname}** est toujours en cours !`,
                            embeds: [embed],
                            components: [row]
                        });

                        await db.collection('socials').doc(account.id).update({
                            lastLiveMessageTime: now
                        });
                    }
                }
            }
            // Went OFFLINE
            else if (!isLive && account.isLive) {
                await db.collection('socials').doc(account.id).update({ isLive: false });
            }
        } catch (error) {
            console.error(`Error in TikTok Live logic for ${username}:`, error.message);
        }
        } catch (error) {
            const status = error.response?.status;
            if (status === 403 || status === 429) {
                tiktokLiveFailStreak++;
                const mins = Math.min(60, 15 * Math.pow(2, tiktokLiveFailStreak - 1));
                tiktokLiveCooldownUntil = Date.now() + mins * 60 * 1000;
                console.warn(`[TikTok-Live] Blocage HTTP ${status} détecté — pause de ${mins} min pour éviter le ban IP.`);
            } else if (status !== 404) {
                console.error(`TikTok Live Fetch Error (@${username}):`, error.message);
            }
        }
    }


        // --- 2. NEW POST DETECTION (Pré-check Countik + Relais Cloudflare Worker + Fallback Proxys rotatifs) ---
        if (Date.now() < tiktokEmbedCooldownUntil) return;

        // Pré-vérification légère via Countik : si videoCount n'a pas augmenté,
        // inutile de solliciter /embed (évite 99% des requêtes inutiles et des 403/429)
        let countikVideoCount = null;
        if (account.lastPostId) {
            const countikInfo = await fetchCountikProfile(username, cycleCache);
            if (countikInfo && typeof countikInfo.videoCount === 'number') {
                countikVideoCount = countikInfo.videoCount;
                if (countikInfo.nickname) nickname = countikInfo.nickname;
                if (isValidHttpUrl(countikInfo.avatarThumb) && userAvatar.includes('pixabay.com')) {
                    userAvatar = countikInfo.avatarThumb;
                }
                if (typeof account.lastVideoCount === 'number' && countikVideoCount <= account.lastVideoCount) {
                    return; // Aucune nouvelle vidéo publiée
                }
                if (account.lastVideoCount === undefined) {
                    await db.collection('socials').doc(account.id).update({ lastVideoCount: countikVideoCount }).catch(() => null);
                }
            }
        }

        try {
            const randomUserAgents = TIKTOK_USER_AGENTS;
            const embedCacheKey = `embed:${userKey}`;
            let embedHtml;

            if (cycleCache.has(embedCacheKey)) {
                embedHtml = cycleCache.get(embedCacheKey);
            } else {
                const cleanUser = encodeURIComponent(username.trim());
                const embedHeaders = {
                    'User-Agent': pickUA(),
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
                    'Referer': 'https://www.tiktok.com/'
                };

                let embedResponse = null;
                if (relayBase) {
                    try {
                        embedResponse = await axios.get(`${relayBase}/embed?user=${cleanUser}`, {
                            headers: getRelayHeaders(),
                            timeout: 12000
                        });
                    } catch (relayErr) {
                        // Si le relais Cloudflare renvoie 403/429, bascule automatique sur les proxys Webshare
                        if (getTikTokProxies().length > 0) {
                            embedResponse = await axiosGetWithProxyRotation(
                                `https://www.tiktok.com/embed/@${cleanUser}`,
                                embedHeaders,
                                12000
                            );
                        } else {
                            throw relayErr;
                        }
                    }
                } else {
                    embedResponse = await axiosGetWithProxyRotation(
                        `https://www.tiktok.com/embed/@${cleanUser}`,
                        embedHeaders,
                        12000
                    );
                }

                embedHtml = embedResponse.data;
                cycleCache.set(embedCacheKey, embedHtml);
                tiktokEmbedFailStreak = 0; // Reset backoff en cas de succès
            }

            // Health check: If HTML is too short, we might be blocked or getting an empty state
            if (embedHtml.length < 5000) {
                console.warn(`[TikTok-Open] Warning: Low HTML length (${embedHtml.length}) for ${username}. Possible block.`);
            }

            let latestVideoId = null;
            let matchedVideoMeta = null;
            const targetId = username.replace('@', '').toLowerCase();
            const lastPostBigInt = isNumericId(String(account.lastPostId || '')) ? BigInt(String(account.lastPostId).trim()) : null;

            // 1. Extraction principale via __FRONTITY_CONNECT_STATE__ (structure actuelle de /embed/@username)
            let foundFrontityVideos = false;
            const frontityData = extractJson(embedHtml, '__FRONTITY_CONNECT_STATE__');
            if (frontityData?.source?.data) {
                const entries = Object.values(frontityData.source.data);
                const creatorEntry = entries.find(e => e && typeof e === 'object' && Array.isArray(e.videoList) && e.videoList.length > 0);

                if (creatorEntry) {
                    foundFrontityVideos = true;
                    const ownerUniqueId = creatorEntry.userInfo?.uniqueId?.toLowerCase();
                    if (creatorEntry.userInfo?.nickname) nickname = creatorEntry.userInfo.nickname;
                    if (isValidHttpUrl(creatorEntry.userInfo?.avatarThumbUrl) && userAvatar.includes('pixabay.com')) {
                        userAvatar = creatorEntry.userInfo.avatarThumbUrl;
                    }

                    // Vérifier que la liste appartient bien au créateur ciblé
                    if (!ownerUniqueId || ownerUniqueId === targetId) {
                        const validVideos = creatorEntry.videoList
                            .filter(v => v && isNumericId(String(v.id || '')))
                            .sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : BigInt(b.id) < BigInt(a.id) ? -1 : 0));

                        for (const video of validVideos) {
                            const vidId = String(video.id);
                            if (lastPostBigInt !== null && BigInt(vidId) <= lastPostBigInt) {
                                continue;
                            }
                            latestVideoId = vidId;
                            matchedVideoMeta = {
                                title: video.desc || null,
                                cover: video.originCoverUrl || video.coverUrl || null
                            };
                            break;
                        }
                    }
                }
            }

            // 2. Fallback si __FRONTITY_CONNECT_STATE__ ou videoList n'est pas présent
            if (!foundFrontityVideos) {
                console.warn(`[TikTok-Post] videoList absent dans embed pour ${username} (HTML len=${embedHtml.length}), passage au fallback.`);
                let potentialIds = [];

                const findIdsInJson = (obj) => {
                    let ids = [];
                    const search = (current) => {
                        if (!current || typeof current !== 'object') return;
                        if (current.itemModule) {
                            ids = [...ids, ...Object.keys(current.itemModule)];
                        }
                        if (Array.isArray(current.itemList)) {
                            ids = [...ids, ...current.itemList.map(i => i.id).filter(Boolean)];
                        }
                        if (Array.isArray(current.items)) {
                            ids = [...ids, ...current.items.map(i => i.id).filter(Boolean)];
                        }
                        for (const key in current) {
                            if (key !== 'parent' && typeof current[key] === 'object') {
                                search(current[key]);
                            }
                        }
                    };
                    search(obj);
                    return [...new Set(ids)];
                };

                const sigiData = extractJson(embedHtml, 'SIGI_STATE');
                const universalEmbedData = extractJson(embedHtml, '__UNIVERSAL_DATA_FOR_REHYDRATION__');
                const frontendData = extractJson(embedHtml, '__FRONTEND_WEB_CONTEXT_ID__');

                if (sigiData) potentialIds = [...potentialIds, ...findIdsInJson(sigiData)];
                if (universalEmbedData) potentialIds = [...potentialIds, ...findIdsInJson(universalEmbedData)];
                if (frontendData) potentialIds = [...potentialIds, ...findIdsInJson(frontendData)];

                const videoIdMatches = [...embedHtml.matchAll(/\/video\/(\d{19,})/g)];
                const regexIds = videoIdMatches.map(match => match[1]);

                const uniqueIds = [...new Set([...potentialIds, ...regexIds])]
                    .map(id => String(id).trim())
                    .filter(id => /^\d{15,}$/.test(id))
                    .sort((a, b) => (BigInt(b) > BigInt(a) ? 1 : BigInt(b) < BigInt(a) ? -1 : 0));

                for (const candidateId of uniqueIds) {
                    if (latestVideoId) break;
                    if (lastPostBigInt !== null && BigInt(candidateId) <= lastPostBigInt) continue;

                    try {
                        const oembedUrl = `https://www.tiktok.com/oembed?url=https://www.tiktok.com/@${username}/video/${candidateId}&v=${Date.now()}`;
                        const oembedRes = await axios.get(oembedUrl, {
                            headers: {
                                'User-Agent': randomUserAgents[Math.floor(Math.random() * randomUserAgents.length)],
                                'Cache-Control': 'no-cache',
                                'Pragma': 'no-cache'
                            },
                            timeout: 5000
                        });

                        if (oembedRes.data) {
                            const authorId = oembedRes.data.author_unique_id?.toLowerCase();
                            const authorUrl = oembedRes.data.author_url?.toLowerCase() || '';
                            const matchesOwner =
                                (authorId && authorId === targetId) ||
                                authorUrl.includes(`/@${targetId}`);

                            if (matchesOwner) {
                                latestVideoId = candidateId;
                                matchedVideoMeta = {
                                    title: oembedRes.data.title || null,
                                    cover: oembedRes.data.thumbnail_url || null
                                };
                            }
                        }
                    } catch (e) {
                        if (candidateId === uniqueIds[0]) {
                            break;
                        }
                    }
                }
            }

            if (latestVideoId) {
                if (!account.lastPostId) {
                    console.log(`[TikTok-Post] Initializing lastPostId for ${username}: ${latestVideoId}`);
                    await db.collection('socials').doc(account.id).update({ lastPostId: latestVideoId });
                } else {
                    console.log(`[TikTok-Post] NEW REAL POST DETECTED for ${username}: ${latestVideoId}`);

                    let videoCover = isValidHttpUrl(matchedVideoMeta?.cover) ? matchedVideoMeta.cover : null;
                    let videoTitle = (matchedVideoMeta?.title && matchedVideoMeta.title.trim()) || "Nouvelle vidéo disponible !";

                    if (!videoCover || videoTitle === "Nouvelle vidéo disponible !") {
                        try {
                            const oembedUrl = `https://www.tiktok.com/oembed?url=https://www.tiktok.com/@${username}/video/${latestVideoId}&v=${Date.now()}`;
                            const oembedRes = await axios.get(oembedUrl, {
                                headers: {
                                    'User-Agent': randomUserAgents[Math.floor(Math.random() * randomUserAgents.length)],
                                    'Cache-Control': 'no-cache'
                                },
                                timeout: 5000
                            });
                            if (oembedRes.data) {
                                if (!videoCover && isValidHttpUrl(oembedRes.data.thumbnail_url)) {
                                    videoCover = oembedRes.data.thumbnail_url;
                                }
                                if (videoTitle === "Nouvelle vidéo disponible !" && oembedRes.data.title) {
                                    videoTitle = oembedRes.data.title;
                                }
                            }
                        } catch (e) {
                            // Fallback below
                        }
                    }

                    // Fallback for cover
                    if (!videoCover) {
                        const coverMatch = embedHtml.match(new RegExp(`/video/${latestVideoId}[^>]*>.*?<img[^>]*src="([^"]+)"`));
                        if (coverMatch && isValidHttpUrl(coverMatch[1]) && !coverMatch[1].includes('playButton') && !coverMatch[1].includes('tiktok_web_login_static')) {
                            videoCover = coverMatch[1];
                        }
                    }

                    // Fallback ULTIME : Utiliser l'avatar si pas de couverture
                    if (!videoCover) videoCover = userAvatar;

                    const channel = await getChannel(client, account.channelId);
                    if (channel) {
                        const embed = new EmbedBuilder()
                            .setColor('#ff0050')
                            .setTitle(`🎬 ${nickname} a posté une nouvelle vidéo sur TikTok !`)
                            .setDescription(videoTitle.slice(0, 4096))
                            .setURL(`https://www.tiktok.com/@${username}/video/${latestVideoId}`)
                            .setThumbnail(userAvatar)
                            .setFooter({ text: 'TikTok', iconURL: 'https://cdn.pixabay.com/photo/2021/01/30/06/42/tiktok-5962992_1280.png' })
                            .setTimestamp();

                        if (isValidHttpUrl(videoCover)) embed.setImage(videoCover);

                        const row = new ActionRowBuilder().addComponents(
                            new ButtonBuilder()
                                .setLabel('▶️ Voir la vidéo')
                                .setStyle(ButtonStyle.Link)
                                .setURL(`https://www.tiktok.com/@${username}/video/${latestVideoId}`)
                        );

                        await channel.send({
                            content: `📢 **NOUVELLE VIDÉO** : @everyone **${nickname}** vient de poster !`,
                            embeds: [embed],
                            components: [row]
                        });

                        const postUpdate = {
                            lastPostId: latestVideoId,
                            userAvatar: userAvatar
                        };
                        if (typeof countikVideoCount === 'number') {
                            postUpdate.lastVideoCount = countikVideoCount;
                        }
                        await db.collection('socials').doc(account.id).update(postUpdate);
                        console.log(`[TikTok-Post] Notification sent and DB updated for ${username}`);
                    } else {
                        console.warn(`[TikTok-Post] Salon introuvable (${account.channelId}) pour ${username} — notification ignorée.`);
                    }
                }
            }
        } catch (error) {
            const status = error.response?.status;
            if (status === 403 || status === 429) {
                tiktokEmbedFailStreak++;
                const mins = Math.min(60, 15 * Math.pow(2, tiktokEmbedFailStreak - 1));
                tiktokEmbedCooldownUntil = Date.now() + mins * 60 * 1000;
                console.warn(`[TikTok-Post] Blocage HTTP ${status} détecté — pause de ${mins} min pour éviter le ban IP.`);
            } else {
                console.error(`Error in TikTok Post logic (Embed) for ${username}:`, error.message);
            }
        }
};

const initNotifications = (client) => {
    const relayConfigured = Boolean(getRelayBaseUrl());
    const proxyCount = getTikTokProxies().length;
    console.log(`[Notifications] Service démarré (Relais Vidéos: ${relayConfigured ? 'ON' : 'OFF'}, Proxys Live: ${proxyCount}).`);
    // Intervalle aléatoire entre 3 et 5 minutes pour éviter le rate-limit TikTok
    const getInterval = () => Math.floor(Math.random() * (300000 - 180000 + 1) + 180000);

    const runCheck = async () => {
        try {
            const socialsSnapshot = await db.collection('socials').get();
            const cycleCache = new Map();
            const seenTikTokUsers = new Set();

            for (const doc of socialsSnapshot.docs) {
                const account = { id: doc.id, ...doc.data() };
                if (account.platform === 'Twitch') {
                    await checkTwitch(client, account);
                } else if (account.platform === 'YouTube') {
                    await checkYouTube(client, account);
                } else if (account.platform === 'TikTok') {
                    const userKey = (account.username || '').replace('@', '').trim().toLowerCase();
                    const isNewUser = userKey && !seenTikTokUsers.has(userKey);
                    if (isNewUser && seenTikTokUsers.size > 0) {
                        await sleep(3500); // Étalement entre comptes TikTok distincts
                    }
                    if (userKey) seenTikTokUsers.add(userKey);
                    await checkTikTok(client, account, cycleCache);
                }
            }
        } catch (error) {
            console.error('Notification Service Error:', error.message);
        }

        setTimeout(runCheck, getInterval());
    };

    runCheck();
};

module.exports = { initNotifications };
