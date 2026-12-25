'use strict';
// Téléphone d'une équipe. L'écran n'est redessiné que quand l'étape change, pour ne pas effacer ce qu'on tape.
const $ = s => document.querySelector(s);
// Partie rejointe : son code (4 lettres, sur la TV ou dans le QR) et le jeton de l'équipe, gardés si la page se recharge.
let salle = JSON.parse(localStorage.getItem('vob-salle') || 'null') || {}, S = null, cle = null, sel = null, choisir = false, seq = 0, vu = 0;
const garder = () => localStorage.setItem('vob-salle', JSON.stringify(salle));
const lien = (new URLSearchParams(location.search).get('c') || '').toUpperCase();
if (lien) { if (lien !== salle.code) { salle = { code: lien }; garder(); } history.replaceState(null, '', location.pathname); } // QR scanné : nouvelle partie

function h(tag, props, ...enfants) { // textContent partout : les noms d'équipe et les bluffs viennent des joueurs
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const x of enfants.flat()) if (x != null && x !== false) el.append(typeof x === 'string' ? x.replace(/ ([!?:;])/g, '\u00a0$1') : x); // pas de « ! » seul en début de ligne
  return el;
}
let minuteur;
function toast(t, doux) { if (!doux) document.activeElement.blur(); /* le clavier masquerait le message */ const el = $('#toast'); el.textContent = t; el.classList.add('vu'); clearTimeout(minuteur); minuteur = setTimeout(() => el.classList.remove('vu'), 3500); }
async function post(a, sondage) { // sondage : pas de clavier fermé en pleine saisie si le réseau flanche
  const id = ++seq;
  const r = await fetch('/api/jeu', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...a, code: salle.code, jeton: salle.jeton }) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({ erreur: 'Le jeu ne répond pas.' })) : { erreur: 'Connexion perdue, nouvel essai…' };
  if (j.perdue) { salle = {}; garder(); S = null; ecranCode(); }
  if (j.erreur) { toast(j.erreur, sondage && !j.perdue); throw Object.assign(Error(j.erreur), { pause: j.pause }); }
  if (j.jeton) { salle.jeton = j.jeton; garder(); }
  if (id > vu) { vu = id; S = j; rendre(); } // une réponse partie avant une autre plus récente ne fait pas revenir l'écran en arrière
  return j;
}
const act = a => { // boutons bloqués pendant l'envoi : un double appui n'envoie pas deux fois
  const b = [...document.querySelectorAll('#ecran button')]; b.forEach(x => x.disabled = true);
  return post({ op: 'action', ...a }).finally(() => b.forEach(x => x.disabled = false));
};
// Pas de flux continu sur Vercel : le téléphone redemande l'état toutes les 2 s (une fois par minute si le quota est atteint), et dès qu'il sort de veille.
async function sonder() { let t = 2000; if (salle.code) await post({ op: 'etat' }, true).catch(e => { if (e.pause) t = 60000; }); setTimeout(sonder, t); }
document.addEventListener('visibilitychange', () => { if (!document.hidden && salle.code) post({ op: 'etat' }, true).catch(() => {}); });
async function rejoindre(e) { await post({ op: 'rejoindre', equipe: e }); cle = null; choisir = false; rendre(); }
function ecranCode() {
  cle = null; $('#entete').classList.add('cache');
  const champ = h('input', { class: 'code', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'ABCD', 'aria-label': 'Code de la partie' });
  $('#ecran').replaceChildren(
    h('h1', { class: 'titre-or' }, 'Vrai ou Bluff'),
    h('form', { onsubmit: ev => {
      ev.preventDefault(); const c = champ.value.trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(c)) return toast('Le code fait 4 lettres : il est affiché sur la TV.');
      salle = { code: c }; garder(); post({ op: 'etat' }).catch(() => {});
    } }, h('label', {}, 'Code de la partie, affiché sur la TV', champ), h('button', { class: 'gros', style: 'margin-top:.6em' }, 'Rejoindre')),
    h('p', { class: 'attente' }, 'Ou scannez le QR code de la TV avec l\'appareil photo.'));
  champ.focus();
}

const IDS = ['A', 'B', 'C'];
const nom = e => S.equipes[e].nom;
const question = () => h('div', { class: 'qtel' }, h('small', {}, S.theme), S.q);
const tableau = () => h('div', { class: 'tableau verre' }, [...S.joueurs].sort((a, b) => S.equipes[b].score - S.equipes[a].score)
  .map(e => h('div', { class: e }, h('span', {}, nom(e)), h('span', {}, S.equipes[e].score + ' pt' + (S.equipes[e].score > 1 ? 's' : '')))));

function rendre() {
  document.documentElement.classList.toggle('noel', S.reglages.ambiance === 'noel');
  const moi = choisir ? null : S.moi;
  $('#entete').classList.toggle('cache', !moi);
  if (moi) {
    $('#entete').className = moi;
    $('#moi').textContent = nom(moi);
    $('#score').textContent = S.phase === 'lobby' || !S.joueurs.includes(moi) ? '' : S.equipes[moi].score + ' pt' + (S.equipes[moi].score > 1 ? 's' : '') + (S.phase === 'fin' ? '' : '  ·  manche ' + S.manche + '/' + S.manches);
  }
  const k = [moi, S.phase, S.n, S.tirage, S.monChoix, S.phase === 'lobby' && (moi ? nom(moi) + (IDS.filter(e => S.equipes[e].inscrite).length > 1) : IDS.map(e => S.equipes[e].nom + S.equipes[e].inscrite))].join('|'); // ne pas effacer le nom en cours de saisie
  const fin = S.reste != null ? Date.now() + S.reste : null;
  if (fin === null || finTemps === null || Math.abs(fin - finTemps) > 1000) finTemps = fin; // la réponse arrive avec un peu de retard : le chrono ne saute pas
  if (k === cle) return;
  if (navigator.vibrate && moi && S.joueurs.includes(moi)) { // le téléphone vibre quand c'est à nous ou au verdict
    if (S.phase === 'ecrire' && moi === S.auteur) navigator.vibrate(200);
    if (S.phase === 'reveler') navigator.vibrate((S.gains[moi] || 0) ? [60, 40, 60, 40, 120] : 350);
  }
  cle = k; sel = null;
  $('#ecran').replaceChildren(...ecran(moi));
  window.scrollTo(0, 0);
}

function ecran(moi) {
  if (!moi) return [
    h('h1', { class: 'titre-or' }, 'Vrai ou Bluff'),
    h('p', { class: 'attente' }, 'Choisissez votre équipe : un seul téléphone par équipe.'),
    ...IDS.map(e => h('button', { class: 'gros equipe ' + e, onclick: () => rejoindre(e).catch(() => {}) },
      nom(e), S.equipes[e].inscrite && e !== S.moi ? h('small', {}, 'déjà prise : touchez pour la reprendre') : null)),
    h('button', { class: 'lien', onclick: () => { salle = {}; garder(); S = null; ecranCode(); } }, 'Partie ' + S.code + ' : changer de code'),
  ];
  const changer = h('button', { class: 'lien', onclick: () => { choisir = true; rendre(); } }, 'Changer d\'équipe');
  if (S.phase === 'lobby') {
    const champ = h('input', { value: nom(moi), maxlength: 20, autocomplete: 'off', 'aria-label': 'Nom de l\'équipe' });
    const n = IDS.filter(e => S.equipes[e].inscrite).length;
    return [
      h('h2', {}, 'Bienvenue dans l\'équipe !'),
      h('form', { onsubmit: ev => { ev.preventDefault(); act({ type: 'nom', nom: champ.value }).then(() => toast('Nom enregistré !'), () => {}); } },
        h('label', {}, 'Trouvez-vous un nom qui claque', champ), h('button', { class: 'gros discret', style: 'margin-top:.6em' }, 'Renommer')),
      n >= 2 ? h('button', { class: 'gros', onclick: () => act({ type: 'lancer' }).catch(() => {}) }, 'Lancer la partie')
        : h('p', { class: 'attente' }, h('span', { class: 'point' }), 'En attente d\'une autre équipe…'),
      h('p', { class: 'attente' }, 'À chaque manche, une équipe voit la vraie réponse et invente deux bluffs. Les autres doivent retrouver la vraie. Regardez la TV !'),
      changer,
    ];
  }
  if (!S.joueurs.includes(moi) && S.phase !== 'fin') return [
    h('h2', {}, 'Partie en cours'),
    h('p', { class: 'attente' }, 'Vous êtes arrivés en cours de partie : vous jouerez à la prochaine partie. En attendant, profitez du spectacle sur la TV !'),
    changer,
  ];
  const auteur = S.auteur;
  if (S.phase === 'ecrire' && moi === auteur) {
    const f = [0, 1].map(() => h('input', { maxlength: 60, autocomplete: 'off', required: true, placeholder: 'Une réponse fausse mais crédible' }));
    return [
      h('h2', {}, 'À vous de bluffer !'),
      question(),
      h('div', { class: 'vraie-rep verre' }, 'La vraie réponse (chut !)', h('b', {}, S.r)),
      h('form', { onsubmit: ev => { ev.preventDefault(); act({ type: 'bluffs', faux: f.map(x => x.value) }).catch(() => {}); } },
        h('label', {}, 'Bluff n°1', f[0]), h('label', { style: 'margin-top:.8em' }, 'Bluff n°2', f[1]),
        h('button', { class: 'gros', style: 'margin-top:1em' }, 'Envoyer nos bluffs')),
      h('p', { class: 'attente' }, 'Astuce : imitez la vraie réponse (même genre, même longueur).'),
      h('button', { class: 'lien', onclick: () => act({ type: 'changer' }).catch(() => {}) }, 'Question trop dure ? En piocher une autre'),
    ];
  }
  if (S.phase === 'ecrire') return [
    h('p', { class: 'attente' }, h('span', { class: 'point' }), nom(auteur) + ' prépare ses bluffs…'),
    question(),
    h('p', { class: 'attente' }, 'Réfléchissez déjà à la réponse !'),
  ];
  if (S.phase === 'deviner' && moi !== auteur && S.monChoix == null) {
    const valider = h('button', { class: 'gros', disabled: true, onclick: () => act({ type: 'choisir', i: sel }).catch(() => {}) }, 'C\'est notre choix');
    const boutons = S.choix.map((t, i) => h('button', { class: 'choix', onclick: () => {
      sel = i; boutons.forEach((b, j) => b.classList.toggle('sel', j === i)); valider.disabled = false; valider.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } }, h('span', { class: 'l' }, 'ABC'[i]), t));
    return [h('h2', {}, 'Laquelle est la vraie ?'), question(), ...boutons, valider];
  }
  if (S.phase === 'deviner' && moi !== auteur) return [
    h('p', { class: 'resultat' }, 'Choix envoyé !'),
    h('p', { class: 'attente' }, h('span', { class: 'point' }), 'On attend les autres équipes…'),
    h('div', { class: 'qtel' }, h('small', {}, 'Votre choix'), S.choix[S.monChoix]),
  ];
  if (S.phase === 'deviner') return [
    h('p', { class: 'attente' }, h('span', { class: 'point' }), 'Les autres équipes cherchent la vraie réponse…'),
    h('h2', { style: 'text-align:center' }, 'Gardez votre sérieux !'),
    question(),
  ];
  if (S.phase === 'reveler') {
    const g = S.gains[moi] || 0;
    const titre = moi === auteur ? (g ? 'Bluff réussi !' : 'Démasqués !') : (S.picks[moi] === S.vrai ? 'Bien vu !' : 'Bluffés !');
    return [
      h('p', { class: 'resultat' }, titre),
      h('p', { class: 'attente' }, g ? '+' + g + ' point' + (g > 1 ? 's' : '') + ' pour vous' : 'Pas de point cette fois'),
      h('div', { class: 'vraie-rep verre' }, 'La vraie réponse', h('b', {}, S.r)),
      tableau(),
      h('button', { class: 'gros', onclick: () => act({ type: 'suivant' }).catch(() => {}) }, S.manche >= S.manches ? 'Résultat final' : 'Manche suivante'),
    ];
  }
  // fin
  const top = Math.max(...S.joueurs.map(e => S.equipes[e].score)), premiers = S.joueurs.filter(e => S.equipes[e].score === top);
  return [
    h('p', { class: 'resultat' }, !S.joueurs.includes(moi) ? 'Partie finie !' : !premiers.includes(moi) ? 'Perdu…' : premiers.length > 1 ? 'Égalité !' : 'Victoire !'),
    tableau(),
    h('button', { class: 'gros', onclick: () => act({ type: 'lancer' }).catch(() => {}) }, 'Rejouer'),
  ];
}

// Temps restant, envoyé par le serveur en ms (rien si la partie est réglée « sans chrono »).
let finTemps = null;
setInterval(() => {
  const r = finTemps ? Math.max(0, Math.ceil((finTemps - Date.now()) / 1000)) : null, t = r === null || $('#entete').classList.contains('cache') ? '' : r + ' s';
  if ($('#temps').textContent !== t) $('#temps').textContent = t;
  $('#temps').classList.toggle('urgent', r !== null && r <= 5);
}, 250);
if (!salle.code) ecranCode();
sonder();
