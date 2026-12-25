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
const toutes = require('./questions');
assert.ok(toutes.length >= 300 && toutes.every(x => x.q && x.r && x.theme), 'pioche complète');
console.log('ok : parties à 2 et 3 équipes, saisies et secrets vérifiés,', toutes.length, 'questions');
