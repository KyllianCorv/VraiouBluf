'use strict';
// Partie « 1 vrai, 2 bluffs » : une équipe voit la vraie réponse et invente deux fausses, les autres doivent retrouver la vraie.
const crypto = require('crypto');
const IDS = ['A', 'B', 'C'], MAX = 60;
// Réglages choisis sur la TV : manches par équipe, secondes pour inventer et pour deviner (0 : sans chrono).
const REGLAGES = { tours: [1, 2, 3, 4, 5, 6, 8, 10], ecrire: [0, 45, 60, 90, 120, 180], deviner: [0, 15, 20, 30, 45, 60, 90], ambiance: ['noel', 'ile'] };
const norm = s => String(s).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');

class Jeu {
  constructor(questions, hasard = Math.random) {
    this.Q = questions; this.rnd = hasard; this.n = 0; this.reglages = { tours: 4, ecrire: 90, deviner: 30, ambiance: 'noel' };
    this.liberer(); this.pioche = []; this.reset();
  }
  liberer() { this.equipes = Object.fromEntries(IDS.map((e, i) => [e, { nom: 'Équipe ' + (i + 1), jeton: null, score: 0 }])); } // oublie téléphones et noms : chaque équipe est à reprendre
  reset() {
    this.phase = 'lobby'; this.manche = 0; this.manches = 0; this.joueurs = []; this.auteur = null; this.carte = null; this.tirage = 0;
    this.choix = null; this.picks = {}; this.gains = {}; this.n++;
    for (const e of IDS) this.equipes[e].score = 0;
  }
  melange(l) { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; }
  piocher() { // une question ne revient qu'une fois la pioche épuisée
    if (!this.pioche.length) this.pioche = this.melange(this.Q.map((_, i) => i));
    this.carte = this.Q[this.pioche.pop()]; this.tirage++; this.minuter('ecrire');
  }
  // Sauvegarde entre deux appels (Vercel) : tout sauf la pioche de questions et le hasard, remis au chargement.
  toJSON() { const { Q, rnd, ...o } = this; return o; }
  static depuis(questions, o) { return Object.assign(new Jeu(questions), o); }
  rejoindre(e, jeton) { // shortcut: avec le code de la partie, le dernier téléphone qui rejoint une équipe la prend ; ajouter un code d'équipe si des inconnus ont le code
    if (!IDS.includes(e)) throw Error('Équipe inconnue.');
    const eq = this.equipes[e];
    for (const k of IDS) if (k !== e && jeton && this.equipes[k].jeton === jeton) this.equipes[k].jeton = null; // changement d'équipe : libère l'ancienne
    if (!(jeton && eq.jeton === jeton)) eq.jeton = crypto.randomBytes(12).toString('hex');
    return eq.jeton;
  }
  minuter(phase) { const d = this.reglages[phase]; this.duree = d; this.limite = d ? Date.now() + d * 1000 : null; }
  tic(t = Date.now()) { // appelé à chaque demande d'état : temps écoulé pour deviner, on révèle avec les choix déjà faits
    // shortcut: le chrono « ecrire » est seulement affiché (personne ne peut inventer les bluffs à leur place) ; passer la question à 0 si les équipes traînent.
    if (this.phase !== 'deviner' || !this.limite || t < this.limite) return false;
    this.reveler(); return true;
  }
  equipeDe(jeton) { return (jeton && IDS.find(e => this.equipes[e].jeton === jeton)) || null; }
  chercheurs() { return this.joueurs.filter(e => e !== this.auteur); }
  demarrer() {
    const j = IDS.filter(e => this.equipes[e].jeton);
    if (j.length < 2) throw Error('Il faut au moins deux équipes.');
    this.reset(); this.joueurs = j; this.manches = j.length * this.reglages.tours;
    this.auteur = j[Math.floor(this.rnd() * j.length)]; this.nouvelleManche();
  }
  nouvelleManche() {
    if (this.manche++) this.auteur = this.joueurs[(this.joueurs.indexOf(this.auteur) + 1) % this.joueurs.length];
    this.choix = null; this.picks = {}; this.gains = {};
    this.piocher(); this.phase = 'ecrire';
  }
  suivant() {
    if (this.phase !== 'reveler') return;
    if (this.manche >= this.manches) this.phase = 'fin'; else this.nouvelleManche();
  }
  action(e, a) {
    const t = a.type;
    if (t === 'nom') {
      const nom = String(a.nom || '').trim().slice(0, 20);
      if (!nom) throw Error('Donnez un nom à votre équipe.');
      this.equipes[e].nom = nom;
    } else if (t === 'lancer' && (this.phase === 'lobby' || this.phase === 'fin')) this.demarrer();
    else if (t === 'changer' && this.phase === 'ecrire' && e === this.auteur) this.piocher();
    else if (t === 'bluffs' && this.phase === 'ecrire' && e === this.auteur) {
      if (!Array.isArray(a.faux) || a.faux.length !== 2) throw Error('Il faut deux fausses réponses.');
      const faux = a.faux.map(f => String(f ?? '').trim().replace(/\s+/g, ' ').replace(/^./, c => c.toUpperCase())); // une minuscule trahirait le bluff
      if (faux.some(f => !f)) throw Error('Remplissez les deux fausses réponses.');
      if (faux.some(f => f.length > MAX)) throw Error('Réponse trop longue (' + MAX + ' caractères au plus).');
      if (faux.some(f => norm(f) === norm(this.carte.r))) throw Error('C\'est la vraie réponse, ça ! Inventez autre chose.');
      if (norm(faux[0]) === norm(faux[1])) throw Error('Les deux bluffs sont identiques.');
      this.choix = this.melange([{ t: this.carte.r, vrai: true }, { t: faux[0] }, { t: faux[1] }]);
      this.phase = 'deviner'; this.minuter('deviner');
    } else if (t === 'choisir' && this.phase === 'deviner' && this.chercheurs().includes(e) && !(e in this.picks)) {
      const i = a.i;
      if (![0, 1, 2].includes(i)) throw Error('Choix inconnu.');
      this.picks[e] = i;
      if (this.chercheurs().every(c => c in this.picks)) this.reveler();
    } else if (t === 'suivant') this.suivant();
    else throw Error('Pas maintenant.');
  }
  reveler() { // trouvé : +1 pour l'équipe qui cherche ; bluffée : +1 pour les bluffeurs
    for (const c of this.chercheurs()) if (c in this.picks) { // la TV peut révéler sans attendre un téléphone en panne
      const g = this.choix[this.picks[c]].vrai ? c : this.auteur;
      this.gains[g] = (this.gains[g] || 0) + 1; this.equipes[g].score++;
    }
    this.phase = 'reveler'; this.limite = null;
  }
  hote(a) { // boutons de la TV
    if (a.type === 'lancer') { if (this.phase === 'lobby' || this.phase === 'fin') this.demarrer(); } // un double-clic ne relance pas la partie
    else if (a.type === 'suivant') this.suivant();
    else if (a.type === 'reveler' && this.phase === 'deviner') this.reveler();
    else if (a.type === 'passer' && this.phase === 'ecrire') this.piocher();
    else if (a.type === 'accueil') this.reset();
    else if (a.type === 'liberer') {
      if (!['lobby', 'fin'].includes(this.phase)) throw Error('Libérer les équipes : possible entre deux parties.');
      this.liberer(); this.reset();
    }
    else if (a.type === 'reglages') {
      if (!['lobby', 'fin'].includes(this.phase)) throw Error('Réglages possibles entre deux parties.');
      const ks = Object.keys(REGLAGES).filter(k => k in a);
      if (ks.some(k => !REGLAGES[k].includes(a[k]))) throw Error('Réglage inconnu.');
      for (const k of ks) this.reglages[k] = a[k];
    }
    else throw Error('Pas maintenant.');
  }
  // Ce que voit chacun : e = 'A', 'B' ou 'C' pour un téléphone, null pour la TV.
  // La vraie réponse ne sort que pour les bluffeurs, puis pour tous à la révélation ; les choix des autres restent cachés jusque-là.
  vue(e) {
    const v = {
      phase: this.phase, manche: this.manche, manches: this.manches, auteur: this.auteur, joueurs: this.joueurs, n: this.n, tirage: this.tirage, moi: e,
      equipes: Object.fromEntries(IDS.map(k => [k, { nom: this.equipes[k].nom, score: this.equipes[k].score, inscrite: !!this.equipes[k].jeton }])),
      reglages: this.reglages,
    };
    if (this.phase === 'lobby') return Object.assign(v, { options: REGLAGES });
    if (this.limite && ['ecrire', 'deviner'].includes(this.phase)) Object.assign(v, { reste: Math.max(0, this.limite - Date.now()), duree: this.duree });
    v.q = this.carte.q; v.theme = this.carte.theme;
    if (this.choix) { v.choix = this.choix.map(c => c.t); v.ontChoisi = Object.keys(this.picks); }
    if (e && e in this.picks) v.monChoix = this.picks[e];
    const tout = this.phase === 'reveler' || this.phase === 'fin';
    if (tout || e === this.auteur) {
      v.r = this.carte.r;
      if (this.choix) v.vrai = this.choix.findIndex(c => c.vrai);
    }
    if (tout) { v.picks = this.picks; v.gains = this.gains; }
    return v;
  }
}

module.exports = { Jeu, IDS, REGLAGES, norm };
