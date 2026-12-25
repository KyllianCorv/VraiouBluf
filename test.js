'use strict';
// Auto-contrôle : parties à 2 et 3 équipes, règles de saisie, secret de la vraie réponse et des choix. Lancer : node test.js
const assert = require('assert');
const { Jeu } = require('./jeu');
const Q = [{ q: 'Combien de cœurs a une pieuvre ?', r: '3', theme: 'Animaux' }, { q: 'Q2 ?', r: 'Paris', theme: 'Géo' }];

function partie(nb) {
  const j = new Jeu(Q, () => 0.3);
  assert.throws(() => j.demarrer(), /deux équipes/);
  const jetons = ['A', 'B', 'C'].slice(0, nb).map(e => j.rejoindre(e));
  assert.strictEqual(j.rejoindre('A', jetons[0]), jetons[0], 'un téléphone qui revient garde son jeton');
  assert.throws(() => j.rejoindre('D'), /inconnue/);
  j.action('A', { type: 'lancer' });
  assert.strictEqual(j.manches, nb * j.reglages.tours);
  const auteurs = new Set();
  for (let m = 1; m <= j.manches; m++) {
    const aut = j.auteur, ch = j.chercheurs(), r = j.carte.r;
    auteurs.add(aut);
    assert.strictEqual(ch.length, nb - 1);
    assert.strictEqual(j.vue(null).r, undefined, 'la TV ne voit pas la réponse');
    for (const c of ch) assert.strictEqual(j.vue(c).r, undefined, 'les chercheurs non plus');
    assert.strictEqual(j.vue(aut).r, r, 'les bluffeurs la voient');
    assert.throws(() => j.action(ch[0], { type: 'bluffs', faux: ['x', 'y'] }), /Pas maintenant/);
    assert.throws(() => j.action(aut, { type: 'bluffs', faux: ['x'] }), /deux/);
    assert.throws(() => j.action(aut, { type: 'bluffs', faux: ['x', ' '] }), /Remplissez/);
    assert.throws(() => j.action(aut, { type: 'bluffs', faux: [' ' + r.toUpperCase(), 'y'] }), /vraie réponse/);
    assert.throws(() => j.action(aut, { type: 'bluffs', faux: ['Été', 'ete'] }), /identiques/);
    j.action(aut, { type: 'bluffs', faux: ['faux un', 'faux deux'] });
    assert.strictEqual(j.vue(null).vrai, undefined, 'pas d\'indice pour la TV');
    const vrai = j.vue(aut).vrai;
    assert.throws(() => j.action(ch[0], { type: 'choisir', i: 3 }), /inconnu/);
    assert.throws(() => j.action(aut, { type: 'choisir', i: 0 }), /Pas maintenant/, 'les bluffeurs ne votent pas');
    ch.forEach((c, k) => {
      j.action(c, { type: 'choisir', i: k === 0 ? vrai : (vrai + 1) % 3 });
      if (k < ch.length - 1) {
        assert.strictEqual(j.phase, 'deviner', 'on attend toutes les équipes');
        assert.strictEqual(j.vue(ch[k + 1]).picks, undefined, 'le choix des autres reste caché');
        assert.deepStrictEqual(j.vue(null).ontChoisi, ch.slice(0, k + 1));
        assert.throws(() => j.action(c, { type: 'choisir', i: 0 }), /Pas maintenant/, 'un seul vote');
      }
    });
    assert.strictEqual(j.phase, 'reveler');
    assert.strictEqual(j.vue(null).gains[ch[0]], 1, 'trouvé : +1');
    assert.strictEqual(j.vue(null).gains[aut] || 0, nb - 2, 'chaque équipe bluffée rapporte +1 aux bluffeurs');
    assert.strictEqual(j.vue(null).r, r, 'révélée à tous');
    j.action(aut, { type: 'suivant' });
  }
  assert.strictEqual(j.phase, 'fin');
  assert.strictEqual(auteurs.size, nb, 'chaque équipe bluffe à son tour');
  const total = ['A', 'B', 'C'].reduce((s, e) => s + j.equipes[e].score, 0);
  assert.strictEqual(total, j.manches * (nb - 1), 'un point par équipe qui cherche, à chaque manche');
  return j;
}
partie(2);
const j = partie(3);
j.action('B', { type: 'lancer' });
assert.strictEqual(j.phase, 'ecrire'); assert.strictEqual(j.equipes.A.score + j.equipes.B.score + j.equipes.C.score, 0);
j.action('A', { type: 'nom', nom: '  Les Rennes  ' }); assert.strictEqual(j.equipes.A.nom, 'Les Rennes');
assert.throws(() => j.action('A', { type: 'nom', nom: ' ' }), /nom/);
// TV : « Révéler maintenant » sans attendre un téléphone en panne ; un 2e clic sur Jouer ne relance pas la partie ; bluffs remis en majuscule.
const n0 = j.n; j.hote({ type: 'lancer' }); assert.strictEqual(j.n, n0, 'lancer en pleine partie ne fait rien');
const aut = j.auteur, [c1, c2] = j.chercheurs();
j.action(aut, { type: 'bluffs', faux: ['bof', 'truc'] }); assert.ok(j.choix.some(x => x.t === 'Bof'));
j.action(c1, { type: 'choisir', i: 0 }); j.hote({ type: 'reveler' });
assert.strictEqual(j.phase, 'reveler'); assert.ok(!(c2 in j.picks));
assert.strictEqual(j.equipes.A.score + j.equipes.B.score + j.equipes.C.score, 1, 'seule l\'équipe qui a choisi compte');
// Réglages : manches par équipe et chronos, refusés en pleine partie ; chrono de « deviner » écoulé = révélation automatique.
assert.throws(() => j.hote({ type: 'reglages', tours: 2 }), /entre deux parties/); assert.throws(() => j.hote({ type: 'liberer' }), /entre deux parties/);
j.hote({ type: 'suivant' }); while (j.phase !== 'fin') { j.action(j.auteur, { type: 'bluffs', faux: ['x1', 'x2'] }); j.hote({ type: 'reveler' }); j.hote({ type: 'suivant' }); }
assert.throws(() => j.hote({ type: 'reglages', tours: 7 }), /inconnu/);
assert.throws(() => j.hote({ type: 'reglages', deviner: '30' }), /inconnu/, 'un texte n\'est pas un nombre');
j.hote({ type: 'reglages', tours: 2, ecrire: 0, deviner: 15 });
assert.strictEqual(j.reglages.ambiance, 'noel', 'Noël par défaut'); j.hote({ type: 'reglages', ambiance: 'ile' }); assert.strictEqual(j.reglages.ambiance, 'ile');
assert.throws(() => j.hote({ type: 'reglages', ambiance: 'rose' }), /inconnu/); j.hote({ type: 'reglages', ambiance: 'noel' });
j.hote({ type: 'lancer' }); assert.strictEqual(j.manches, 6); assert.strictEqual(j.vue(null).reste, undefined, 'sans chrono pour inventer');
j.action(j.auteur, { type: 'bluffs', faux: ['y1', 'y2'] });
assert.ok(j.vue(null).reste > 14000 && j.vue(null).duree === 15, 'chrono de 15 s pour deviner');
assert.strictEqual(j.tic(), false, 'pas encore écoulé');
const [d1] = j.chercheurs(); j.action(d1, { type: 'choisir', i: 1 });
assert.strictEqual(j.tic(Date.now() + 16000), true); assert.strictEqual(j.phase, 'reveler'); assert.strictEqual(j.tic(Date.now() + 99999), false, 'une seule fois');
// TV : « Libérer les équipes » rend les trois équipes libres, noms d'origine, et les anciens téléphones ne sont plus reconnus.
const L = new Jeu(Q), jl = L.rejoindre('A'); L.rejoindre('B'); L.action('A', { type: 'nom', nom: 'Les Rennes' });
L.hote({ type: 'liberer' }); assert.strictEqual(L.equipeDe(jl), null); assert.strictEqual(L.equipes.A.nom, 'Équipe 1');
assert.ok(Object.values(L.vue(null).equipes).every(x => !x.inscrite)); assert.throws(() => L.demarrer(), /deux équipes/);
// Sauvegarde entre deux appels (Vercel) : une partie rechargée en pleine manche montre exactement la même chose à chacun.
const R = new Jeu(Q, () => 0.3); R.rejoindre('A'); R.rejoindre('B'); R.demarrer(); R.action(R.auteur, { type: 'bluffs', faux: ['u1', 'u2'] });
const R2 = Jeu.depuis(Q, JSON.parse(JSON.stringify(R))), sans = v => { delete v.reste; return v; };
for (const e of [null, 'A', 'B']) assert.deepStrictEqual(sans(R2.vue(e)), sans(R.vue(e)));
assert.ok(!('Q' in JSON.parse(JSON.stringify(R))), 'la pioche de questions n\'est pas sauvegardée');
const toutes = require('./questions');
assert.ok(toutes.length >= 300 && toutes.every(x => x.q && x.r && x.theme), 'pioche complète');

// Parties par code (salles.js) sur la base en mémoire : deux parties à la fois, secret de la TV, verrou, présence, chrono paresseux.
(async () => {
  const { repondre } = require('./salles'), m = require('./stockage').memoire();
  assert.strictEqual(await m.cmd('SET', 'k', '1', 'NX', 'PX', 30), 'OK'); assert.strictEqual(await m.cmd('SET', 'k', '2', 'NX', 'PX', 30), null);
  await new Promise(r => setTimeout(r, 40)); assert.strictEqual(await m.cmd('GET', 'k'), null, 'le verrou expire');
  const db = require('./stockage').memoire(), envoi = a => repondre(a, db);
  const ok = async a => { const [c, r] = await envoi(a); assert.strictEqual(c, 200, r.erreur); return r; };
  const t1 = await ok({ op: 'creer' }), t2 = await ok({ op: 'creer' }), code = t1.code;
  assert.match(code, /^[A-HJ-NP-Z]{4}$/); assert.notStrictEqual(code, t2.code);
  const a = await ok({ op: 'rejoindre', code: code.toLowerCase(), equipe: 'A' }), b = await ok({ op: 'rejoindre', code, equipe: 'B' });
  assert.strictEqual(a.moi, 'A'); assert.deepStrictEqual((await ok({ op: 'etat', code })).enLigne, ['A', 'B']);
  assert.deepStrictEqual((await ok({ op: 'etat', code: t2.code })).equipes.A.inscrite, false, 'l\'autre partie reste vide');
  await Promise.all([ok({ op: 'action', code, jeton: a.jeton, type: 'nom', nom: 'Rennes' }), ok({ op: 'action', code, jeton: b.jeton, type: 'nom', nom: 'Lutins' })]);
  const n = (await ok({ op: 'etat', code })).equipes; assert.deepStrictEqual([n.A.nom, n.B.nom], ['Rennes', 'Lutins'], 'deux appuis en même temps : aucun perdu');
  let [c, r] = await envoi({ op: 'hote', code, hote: t2.hote, type: 'lancer' }); assert.strictEqual(c, 400); assert.match(r.erreur, /Réservé/, 'le secret d\'une autre TV ne marche pas');
  [c, r] = await envoi({ op: 'etat', code: 'ZZZZ' }); assert.strictEqual(c, 404); assert.ok(r.perdue);
  [c, r] = await envoi({ op: 'etat', code: 'AB' }); assert.match(r.erreur, /4 lettres/);
  [c, r] = await envoi({ op: 'action', code, jeton: 'faux', type: 'lancer' }); assert.match(r.erreur, /équipe/);
  await ok({ op: 'hote', code, hote: t1.hote, type: 'reglages', deviner: 15 });
  await ok({ op: 'action', code, jeton: a.jeton, type: 'lancer' });
  [c, r] = await envoi({ op: 'rejoindre', code, equipe: 'A' }); assert.match(r.erreur, /déjà son téléphone/, 'pas de vol d\'équipe en pleine partie');
  const tv = await ok({ op: 'etat', code }), jAut = tv.auteur === 'A' ? a.jeton : b.jeton, jCh = tv.auteur === 'A' ? b.jeton : a.jeton;
  assert.strictEqual(tv.r, undefined); assert.strictEqual((await ok({ op: 'etat', code, jeton: jCh })).r, undefined, 'secret gardé');
  assert.ok((await ok({ op: 'etat', code, jeton: jAut })).r, 'les bluffeurs voient la réponse');
  assert.strictEqual((await ok({ op: 'action', code, jeton: jAut, type: 'bluffs', faux: ['x1', 'x2'] })).phase, 'deviner');
  const p = JSON.parse(await db.cmd('GET', 'vob:' + code)); p.jeu.limite = Date.now() - 1; await db.cmd('SET', 'vob:' + code, JSON.stringify(p));
  assert.strictEqual((await ok({ op: 'etat', code })).phase, 'reveler', 'chrono écoulé : révélé à la demande d\'état suivante');
  await db.cmd('HSET', 'vob:' + code + ':vu', b.jeton, Date.now() - 6000);
  assert.deepStrictEqual((await ok({ op: 'etat', code })).enLigne, ['A'], 'téléphone muet depuis 5 s : déconnecté');
  assert.strictEqual((await ok({ op: 'etat', code, jeton: b.jeton })).enLigne, null, 'le téléphone ne lit pas qui est en ligne (une commande de moins)');
  assert.deepStrictEqual((await ok({ op: 'etat', code })).enLigne, ['A', 'B'], 'le téléphone qui redemande l\'état revient en ligne');
  [c, r] = await envoi([1]); assert.match(r.erreur, /illisible/);
  // Quota Upstash : compté seulement sur Upstash, plus de nouvelle partie à 80 %, plus rien à 95 %, erreur de la base gratuite traduite.
  const cq = 'vob:quota:' + new Date().toISOString().slice(0, 7), frais = () => { delete require.cache[require.resolve('./salles')]; return require('./salles').repondre; };
  assert.strictEqual(await db.cmd('GET', cq), null, 'le jeu sur le PC ne compte rien');
  let rq = frais(); const dq = Object.assign(require('./stockage').memoire(), { compteur: 500000 });
  [c, r] = await rq({ op: 'creer' }, dq, () => 0); assert.strictEqual(c, 200); const cq2 = r.code;
  assert.strictEqual(+(await dq.cmd('GET', cq)), 41, 'creer = GET du compteur + INCRBY + EXPIRE de l\'heure + SET, comptés ×10, + le INCRBY');
  for (let i = 1; i < 10; i++) assert.strictEqual((await rq({ op: 'creer' }, dq, () => 0.5))[0], 200);
  [c, r] = await rq({ op: 'creer' }, dq, () => 0.5); assert.strictEqual(c, 503, '11e partie de l\'heure refusée'); assert.ok(r.pause); assert.match(r.erreur, /cette heure-ci/);
  [c, r] = await rq({ op: 'etat', code: cq2 }, dq, () => 0.5); assert.strictEqual(c, 200, 'les parties en cours continuent');
  await dq.cmd('DEL', 'vob:creees:' + new Date().toISOString().slice(0, 13));
  await rq({ op: 'etat', code: cq2 }, dq, () => 0.5); assert.strictEqual(+(await dq.cmd('GET', cq)), 41, '9 demandes sur 10 ne sont pas comptées');
  await dq.cmd('SET', cq, 400000);
  [c, r] = await rq({ op: 'creer' }, dq, () => 0.5); assert.strictEqual(c, 503); assert.ok(r.pause); assert.match(r.erreur, /presque épuisé/);
  [c, r] = await rq({ op: 'etat', code: cq2 }, dq, () => 0); assert.strictEqual(c, 200, 'à 80 %, la partie en cours continue');
  await dq.cmd('SET', cq, 474990); await rq({ op: 'etat', code: cq2 }, dq, () => 0);
  const plein = await dq.cmd('GET', cq);
  [c, r] = await rq({ op: 'etat', code: cq2 }, dq, () => 0); assert.strictEqual(c, 503); assert.ok(r.pause); assert.match(r.erreur, /Rien n'est facturé/);
  assert.strictEqual(await dq.cmd('GET', cq), plein, 'à 95 %, plus une seule commande');
  rq = frais(); const morte = { compteur: 500000, cmd: async () => { throw Error('Base Redis : ERR max requests limit exceeded'); }, pipe: async () => { throw Error('Base Redis : ERR max requests limit exceeded'); } };
  [c, r] = await rq({ op: 'etat', code: 'ABCD' }, morte, () => 0); assert.strictEqual(c, 503); assert.ok(r.pause); assert.match(r.erreur, /Quota gratuit/);
  [c, r] = await rq({ op: 'creer' }, require('./stockage').memoire()); assert.strictEqual(c, 503, 'après le refus d\'Upstash, cette instance ne redemande plus rien ce mois-ci');
  console.log('ok : parties à 2 et 3 équipes, saisies et secrets vérifiés, parties par code,', toutes.length, 'questions');
})().catch(e => { console.error(e); process.exitCode = 1; });
