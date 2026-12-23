/**
 * Cloudflare Worker — Relais gratuit pour les requêtes TikTok du bot Discord.
 *
 * Pourquoi ? Les IP de datacenters cloud (Render / AWS / GCP) sont souvent
 * bloquées en 403/429 par TikTok. Ce Worker tourne sur le réseau Edge de
 * Cloudflare (100 000 requêtes/jour gratuites) et relaie uniquement :
 *   - GET /live?user=<username>   -> https://www.tiktok.com/api-live/user/room/...
 *   - GET /embed?user=<username>  -> https://www.tiktok.com/embed/@<username>
 *
 * Déploiement (2 minutes, gratuit) :
 *   1. Va sur https://dash.cloudflare.com -> Workers & Pages -> Create Worker
 *   2. Colle ce fichier et clique "Deploy"
 *   3. (Optionnel) Ajoute une variable d'environnement RELAY_SECRET dans le Worker
 *   4. Sur Render, ajoute :
 *        TIKTOK_RELAY_URL=https://<ton-worker>.workers.dev
 *        TIKTOK_RELAY_SECRET=<le-meme-secret> (optionnel)
 */

const USER_AGENTS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
];

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        // Vérification optionnelle du secret partagé
        if (env.RELAY_SECRET) {
            const provided = request.headers.get('x-relay-secret');
            if (provided !== env.RELAY_SECRET) {
                return new Response(JSON.stringify({ error: 'Unauthorized' }), {
                    status: 401,
                    headers: { 'Content-Type': 'application/json' }
                });
            }
        }

        const rawUser = (url.searchParams.get('user') || '').replace('@', '').trim();
        if (!rawUser || !/^[\w.]{1,50}$/.test(rawUser)) {
            return new Response(JSON.stringify({ error: 'Invalid user parameter' }), {
                status: 400,
                headers: { 'Content-Type': 'application/json' }
            });
        }

        const ua = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
        let targetUrl = null;
        let accept = '*/*';

        if (url.pathname === '/live') {
            targetUrl = `https://www.tiktok.com/api-live/user/room/?aid=1988&sourceType=54&uniqueId=${encodeURIComponent(rawUser)}`;
            accept = 'application/json, text/plain, */*';
        } else if (url.pathname === '/embed') {
            targetUrl = `https://www.tiktok.com/embed/@${encodeURIComponent(rawUser)}`;
            accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
        } else {
            return new Response(JSON.stringify({ ok: true, routes: ['/live?user=...', '/embed?user=...'] }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });
        }

        const upstream = await fetch(targetUrl, {
            headers: {
                'User-Agent': ua,
                'Accept': accept,
                'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
                'Referer': 'https://www.tiktok.com/'
            }
        });

        const body = await upstream.text();
        return new Response(body, {
            status: upstream.status,
            headers: {
                'Content-Type': upstream.headers.get('content-type') || 'text/plain; charset=utf-8',
                'Cache-Control': 'no-store'
            }
        });
    }
};
