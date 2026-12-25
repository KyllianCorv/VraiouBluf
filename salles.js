'use strict';
// Parties par code. Rien ne reste en mémoire entre deux appels (Vercel) : chaque demande recharge la partie depuis la base, la modifie, la range.
// Demandes, toutes en POST /api/jeu : { op: 'creer' } (la TV), puis { op: 'etat' | 'rejoindre' | 'action' | 'hote', code, jeton | hote, … }.
// shortcut: chaque écran redemande 'etat' toutes les 2 s (~15 000 commandes Redis/heure avec la TV et 3 téléphones, 4 commandes/s), passer à un service de push (Ably, Pusher) s'il en faut plus.
const crypto = require('crypto');
const { Jeu, IDS } = require('./jeu');
const Q = require('./questions');
const DUREE = 12 * 3600, VU = 5000; // une partie oubliée s'efface après 12 h ; un téléphone muet depuis 5 s est « déconnecté »
const LETTRES = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // sans I ni O, qu'on confond avec 1 et 0
// Garde-fous des bases gratuites (db.compteur = commandes gratuites par mois, donné par stockage.js) : plus de nouvelle partie à 80 % du mois, plus rien à 95 %,
// et au plus PAR_HEURE nouvelles parties par heure (une partie ~4 commandes/s : 10 parties restent sous les 100/s de Redis Cloud gratuit).
const NOUVELLES = 0.8, TOUT = 0.95, PAR_HEURE = 10, LIMITE = /requests? limit exceeded/i; // LIMITE : « ERR max requests limit exceeded » d'Upstash
const mois = () => new Date().toISOString().slice(0, 7), cleQuota = () => 'vob:quota:' + mois();
const PLEIN = 'Quota gratuit du mois atteint : le jeu en ligne reprend le 1er du mois prochain. Rien n\'est facturé.';
let plein = null; // mois où le quota est atteint : cette instance ne dépense plus une seule commande jusqu'au mois suivant
const cle = c => 'vob:' + c;
const perdue = () => Object.assign(Error('Partie introuvable : vérifiez le code affiché sur la TV.'), { perdue: true });

async function charger(db, code) {
  const s = await db.cmd('GET', cle(code));
  if (!s) throw perdue();
  const o = JSON.parse(s);
  return { hote: o.hote, jeu: Jeu.depuis(Q, o.jeu) };
}
const ranger = (db, code, p) => db.cmd('SET', cle(code), JSON.stringify(p), 'EX', DUREE);

// Une écriture à la fois par partie : deux téléphones qui appuient ensemble ne s'écrasent pas.
// shortcut: verrou de 3 s sans propriétaire, qu'une écriture plus lente pourrait perdre ; passer à un script Lua si ça arrive.
async function verrouille(db, code, f) {
  const v = cle(code) + ':verrou';
  for (let i = 0; !(await db.cmd('SET', v, '1', 'NX', 'PX', 3000)); i++) {
    if (i > 60) throw Error('Le jeu est occupé, réessayez.');
    await new Promise(r => setTimeout(r, 50));
  }
  try { const p = await charger(db, code), r = await f(p); await ranger(db, code, p); return r; } // une erreur de jeu ne range rien
  finally { await db.cmd('DEL', v); }
}

// Dernier passage de chaque téléphone (jeton → ms) ; `jeton` signale celui qui demande.
async function passages(db, code, jeton) {
  const k = cle(code) + ':vu', r = await db.pipe([...(jeton ? [['HSET', k, jeton, Date.now()]] : []), ['HGETALL', k]]);
  const l = r[r.length - 1] || [], vus = {};
  for (let i = 0; i < l.length; i += 2) vus[l[i]] = +l[i + 1];
  return vus;
}
const enLigne = (jeu, vus) => IDS.filter(e => jeu.equipes[e].jeton && Date.now() - (vus[jeu.equipes[e].jeton] || 0) < VU);
const vue = (jeu, jeton, vus, code) => ({ ...jeu.vue(jeu.equipeDe(jeton)), enLigne: vus && enLigne(jeu, vus), code });

async function traiter(a, db) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) throw Error('Envoi illisible.');
  if (a.op === 'creer') {
    if (db.compteur && +(await db.cmd('GET', cleQuota())) >= db.compteur * NOUVELLES) throw Object.assign(Error('Quota gratuit du mois presque épuisé : pas de nouvelle partie avant le 1er du mois prochain (les parties en cours continuent). Rien n\'est facturé.'), { pause: true });
    if (db.compteur) {
      const h = 'vob:creees:' + new Date().toISOString().slice(0, 13), n = +(await db.cmd('INCRBY', h, 1));
      if (n === 1) await db.cmd('EXPIRE', h, 3600);
      if (n > PAR_HEURE) throw Object.assign(Error('Déjà ' + PAR_HEURE + ' parties créées cette heure-ci (limite de l\'offre gratuite) : réessayez dans un moment. Rien n\'est facturé.'), { pause: true });
    }
    const p = { hote: crypto.randomBytes(12).toString('hex'), jeu: new Jeu(Q) };
    for (let i = 0; i < 20; i++) {
      const code = Array.from(crypto.randomBytes(4), b => LETTRES[b % LETTRES.length]).join('');
      if (await db.cmd('SET', cle(code), JSON.stringify(p), 'EX', DUREE, 'NX')) return { hote: p.hote, ...vue(p.jeu, null, {}, code) };
    }
    throw Error('Pas de code libre, réessayez.');
  }
  const code = String(a.code || '').trim().toUpperCase(), jeton = typeof a.jeton === 'string' ? a.jeton.slice(0, 40) : null;
  if (!/^[A-Z]{4}$/.test(code)) throw Error('Le code de la partie fait 4 lettres.');
  if (a.op === 'etat') {
    let p = await charger(db, code);
    if (p.jeu.tic()) p = await verrouille(db, code, async q => (q.jeu.tic(), q)); // chrono « deviner » écoulé : on révèle
    if (jeton) { await db.cmd('HSET', cle(code) + ':vu', jeton, Date.now()); return vue(p.jeu, jeton, null, code); } // le téléphone signale son passage ; seule la TV affiche qui est en ligne
    return vue(p.jeu, null, await passages(db, code, null), code);
  }
  if (a.op === 'rejoindre') return verrouille(db, code, async p => {
    // en pleine partie, un 2e téléphone ne vole pas une équipe connectée : il verrait la vraie réponse
    if (!['lobby', 'fin'].includes(p.jeu.phase) && enLigne(p.jeu, await passages(db, code, null)).includes(a.equipe) && p.jeu.equipeDe(jeton) !== a.equipe) throw Error('Cette équipe a déjà son téléphone.');
    const j = p.jeu.rejoindre(a.equipe, jeton);
    const vus = await passages(db, code, j); await db.cmd('EXPIRE', cle(code) + ':vu', DUREE);
    return { jeton: j, ...vue(p.jeu, j, vus, code) };
  });
  if (a.op === 'action') return verrouille(db, code, async p => {
    const e = p.jeu.equipeDe(jeton);
    if (!e) throw Error('Choisissez à nouveau votre équipe.');
    p.jeu.action(e, a);
    return vue(p.jeu, jeton, await passages(db, code, jeton), code);
  });
  if (a.op === 'hote') return verrouille(db, code, async p => {
    if (typeof a.hote !== 'string' || a.hote !== p.hote) throw Error('Réservé à l\'écran TV de cette partie.');
    p.jeu.hote(a);
    return vue(p.jeu, null, await passages(db, code, null), code);
  });
  throw Error('Demande inconnue.');
}

// Compte les commandes de la demande dans vob:quota:AAAA-MM (seulement sur les bases en ligne : db.compteur).
// shortcut: comptage tiré au sort (1 demande sur 10, comptée ×10) et remise à zéro supposée le 1er du mois (UTC) ; lire l'usage exact dans la console de la base si l'écart gêne.
async function compter(db, n, hasard) {
  if (!db.compteur || !n || hasard() >= 0.1) return;
  const inc = n * 10 + 1, v = +(await db.cmd('INCRBY', cleQuota(), inc)); // + 1 : ce INCRBY est facturé lui aussi
  if (v === inc) await db.cmd('EXPIRE', cleQuota(), 40 * 86400); // première demande du mois
  if (v >= db.compteur * TOUT) plein = mois();
}

// [statut HTTP, corps] : 404 + perdue quand le code ne correspond à aucune partie (la TV en recrée une, le téléphone redemande le code) ;
// 503 + pause quand le quota est atteint (les écrans ne redemandent plus qu'une fois par minute).
async function repondre(a, db, hasard = Math.random) {
  if (plein === mois()) return [503, { erreur: PLEIN, pause: true }];
  let n = 0;
  const d = { compteur: db.compteur, cmd: (...c) => (n++, db.cmd(...c)), pipe: l => (n += l.length, db.pipe(l)) };
  try { return [200, await traiter(a, d)]; }
  catch (e) {
    if (LIMITE.test(e.message)) { plein = mois(); return [503, { erreur: PLEIN, pause: true }]; } // la base gratuite a dit stop
    return [e.perdue ? 404 : e.pause ? 503 : 400, { erreur: e.message, perdue: !!e.perdue, pause: !!e.pause }];
  }
  finally { await compter(db, n, hasard).catch(e => { if (LIMITE.test(e.message)) plein = mois(); }); }
}

module.exports = { repondre };
