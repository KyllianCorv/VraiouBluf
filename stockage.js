'use strict';
// Deux bases qui parlent le même Redis : Upstash par HTTPS (sur Vercel), ou une petite imitation en mémoire (jeu lancé sur le PC, tests).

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
    compteur: true, // chaque commande entame le quota gratuit : salles.js les compte
  };
}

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

// Upstash ajouté au projet Vercel (onglet Storage) fournit ces variables ; sans elles, en local, la mémoire suffit.
function base() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, cle = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && cle) return upstash(url, cle);
  return process.env.VERCEL ? null : memoire(); // sur Vercel, chaque instance aurait sa propre mémoire : les téléphones ne verraient pas la même partie
}

module.exports = { base, memoire, upstash };
