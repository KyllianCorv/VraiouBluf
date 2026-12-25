'use strict';
// Trois bases qui parlent le même Redis : Redis Cloud ou Upstash (sur Vercel), ou une petite imitation en mémoire (jeu lancé sur le PC, tests).

function upstash(url, cle) {
  const appel = async (chemin, corps) => {
    const r = await fetch(url.replace(/\/$/, '') + chemin, { method: 'POST', headers: { Authorization: 'Bearer ' + cle }, body: JSON.stringify(corps) });
    const j = await r.json().catch(() => ({ error: 'réponse illisible (' + r.status + ')' }));
    if (j.error) throw Error('Base Redis : ' + j.error);
    return j;
  };
  return {
    cmd: async (...c) => (await appel('', c.map(String))).result,
    pipe: async l => (await appel('/pipeline', l.map(c => c.map(String)))).map(x => { if (x.error) throw Error('Base Redis : ' + x.error); return x.result; }),
    compteur: 500000, // offre Free : 500 000 commandes par mois, puis la base refuse tout ; salles.js s'arrête avant
  };
}

// Redis Cloud gratuit (Vercel > Storage > Redis, variable REDIS_URL) : 30 Mo, 100 commandes/s, 30 connexions, 5 Go de réseau par mois.
function redis(url) {
  // chargé seulement ici : le jeu sur le PC n'en a pas besoin. Pas de reconnexion en boucle ni de file d'attente : une demande échoue vite, la suivante rouvre la connexion.
  const client = require('redis').createClient({ url, disableOfflineQueue: true, socket: { connectTimeout: 4000, reconnectStrategy: false } });
  client.on('error', () => {}); // déjà renvoyées par cmd ; sans écouteur, Node arrêterait la fonction
  let pret = null;
  const cmd = async (...c) => {
    let t;
    try {
      if (!client.isReady) await (pret ||= client.connect().finally(() => { pret = null; }));
      return await Promise.race([client.sendCommand(c.map(String)), new Promise((_, non) => { t = setTimeout(non, 4000, Error('pas de réponse en 4 s')); })]);
    } catch (e) {
      if (client.isOpen && /4 s/.test(e.message)) client.destroy(); // connexion morte (instance Vercel endormie) : on la jette
      throw Error('Base Redis : ' + e.message);
    } finally { clearTimeout(t); }
  };
  // shortcut: le réseau gratuit (5 Go/mois) est suivi en commandes, en supposant au plus 5 Ko chacune (une partie rangée pèse ~2 Ko) ; compter les octets si les parties grossissent.
  return { cmd, pipe: l => Promise.all(l.map(c => cmd(...c))), compteur: 1000000 }; // pipe : envoyées dans le même tour, dans l'ordre, sur la même connexion
}
let tcp = null; // un seul client par instance : la base gratuite n'accepte que 30 connexions

function memoire() { // seulement les commandes dont salles.js se sert
  const m = new Map();
  const vivant = k => { const x = m.get(k); if (x && x.fin && x.fin <= Date.now()) { m.delete(k); return null; } return x || null; };
  const cmd = async (op, k, ...r) => {
    const x = vivant(k);
    if (op === 'GET') return x ? x.v : null;
    if (op === 'DEL') return +m.delete(k);
    if (op === 'EXPIRE') { if (x) x.fin = Date.now() + r[0] * 1000; return x ? 1 : 0; }
    if (op === 'HSET') { const h = x ? x.v : {}; h[r[0]] = String(r[1]); m.set(k, { v: h, fin: x && x.fin }); return 1; }
    if (op === 'HGETALL') return x ? Object.entries(x.v).flat() : [];
    if (op === 'INCRBY') { const v = (x ? +x.v : 0) + +r[0]; m.set(k, { v: String(v), fin: x && x.fin }); return v; }
    if (op === 'SET') {
      const o = r.slice(1).map(String), i = o.findIndex(t => t === 'EX' || t === 'PX');
      if (o.includes('NX') && x) return null;
      m.set(k, { v: String(r[0]), fin: i < 0 ? null : Date.now() + Number(o[i + 1]) * (o[i] === 'EX' ? 1000 : 1) });
      return 'OK';
    }
    throw Error('Commande non imitée : ' + op);
  };
  return { cmd, pipe: async l => { const out = []; for (const c of l) out.push(await cmd(...c)); return out; } };
}

// Variables fournies par Vercel > Storage (Redis : REDIS_URL ; Upstash : KV_REST_API_*) ou ajoutées à la main ; sans elles, en local, la mémoire suffit.
function base() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, cle = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && cle) return upstash(url, cle);
  if (process.env.REDIS_URL) return tcp ||= redis(process.env.REDIS_URL);
  return process.env.VERCEL ? null : memoire(); // sur Vercel, chaque instance aurait sa propre mémoire : les téléphones ne verraient pas la même partie
}

module.exports = { base, memoire, upstash, redis };
