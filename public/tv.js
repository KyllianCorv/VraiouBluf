'use strict';
// Écran TV : tes maquettes en fond, le texte vivant posé dessus. N'affiche que ce que le serveur envoie (jamais la vraie réponse avant la révélation).
const $ = s => document.querySelector(s);
const IDS = ['A', 'B', 'C'];
const cartes = [...document.querySelectorAll('.rep')];
let S = null, cleQ = null, cleRev = null, cleFin = null, qrPour = null, reveleQ = null, mancheVue = null;

// La TV crée la partie et garde son code et son secret d'animateur ; elle redemande l'état chaque seconde (Vercel n'a pas de flux continu).
let salle = JSON.parse(localStorage.getItem('vob-salle-tv') || 'null'), seq = 0, vu = 0;
async function api(a) {
  const id = ++seq;
  const r = await fetch('/api/jeu', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({ erreur: 'Le jeu ne répond pas.' })) : { erreur: 'Connexion perdue… nouvel essai dans un instant.' };
  if (j.perdue) { salle = null; localStorage.removeItem('vob-salle-tv'); } // partie effacée (12 h sans jouer) : on en crée une autre
  if (j.erreur) throw Object.assign(Error(j.erreur), { perdue: j.perdue, pause: j.pause });
  if (id > vu) { vu = id; maj(j); } // une réponse partie avant une autre plus récente ne fait pas revenir l'écran en arrière
  return j;
}
const post = a => api({ op: 'hote', ...salle, ...a }).catch(e => { $('#statut').textContent = e.message; });
async function sonder() { // toutes les 2 s : de quoi jouer ~30 h par mois dans le quota gratuit ; quota atteint ou base absente : une fois par minute
  let attente = 2000;
  try {
    if (!salle) { const j = await api({ op: 'creer' }); salle = { code: j.code, hote: j.hote }; localStorage.setItem('vob-salle-tv', JSON.stringify(salle)); }
    else await api({ op: 'etat', code: salle.code });
    $('#coupure').classList.add('cache');
  } catch (e) { if (e.pause) attente = 60000; if (!e.perdue) { $('#coupure').textContent = e.message; $('#coupure').classList.remove('cache'); } }
  setTimeout(sonder, attente);
}

// --- Plein écran : roue dentée, touche F, ou tout premier clic sur la TV.
const plein = () => document.fullscreenElement || document.webkitFullscreenElement;
function basculeEcran() {
  const d = document.documentElement;
  const p = plein() ? (document.exitFullscreen || document.webkitExitFullscreen).call(document) : (d.requestFullscreen || d.webkitRequestFullscreen).call(d);
  if (p && p.catch) p.catch(() => {});
}
$('#btn-plein').onclick = basculeEcran;
document.addEventListener('pointerdown', e => { if (!plein() && !e.target.closest('#reglages, #btn-ecran')) basculeEcran(); }, { once: true });
document.addEventListener('keydown', e => { if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) basculeEcran(); });

// --- Accueil : boutons dessinés sur la maquette, panneaux règles / stats sur le décor assombri.
const PANNEAUX = ['regles', 'stats', 'reglages'];
const panneau = id => {
  for (const x of PANNEAUX) $('#' + x).classList.toggle('cache', x !== id || !$('#' + x).classList.contains('cache'));
  $('#voile').classList.toggle('cache', !PANNEAUX.some(x => !$('#' + x).classList.contains('cache')));
};
$('#jouer').onclick = () => post({ type: 'lancer' });
$('#btn-regles').onclick = () => panneau('regles');
$('#btn-stats').onclick = () => { stats(); panneau('stats'); };
$('#btn-ecran').onclick = () => panneau('reglages');
$('#btn-accueil').onclick = $('#voile').onclick = $('#fermer-stats').onclick = $('#fermer-regles').onclick = $('#fermer-reglages').onclick = () => panneau(null);

// Réglages : chaque « − / + » passe à la valeur voisine dans la liste du serveur (jeu.js REGLAGES), qui la valide.
const duree = v => v ? (v >= 60 && v % 60 === 0 ? v / 60 + ' min' : v >= 60 ? Math.floor(v / 60) + ' min ' + v % 60 : v + ' s') : 'Sans';
document.querySelectorAll('.reglage[data-k] button').forEach(b => b.onclick = () => {
  const k = b.parentNode.dataset.k, l = S.options[k], i = l.indexOf(S.reglages[k]) + +b.dataset.d;
  if (i >= 0 && i < l.length) { fx.son('clic'); post({ type: 'reglages', [k]: l[i] }); }
});
$('#son').onclick = () => { fx.muet(!fx.muet()); fx.son('clic'); reglages(S); };
$('#ambiance').onclick = () => { fx.son('clic'); post({ type: 'reglages', ambiance: S.reglages.ambiance === 'noel' ? 'ile' : 'noel' }); };
$('#liberer').onclick = () => { // 2 clics : on ne vide pas les équipes par mégarde
  const b = $('#liberer'); fx.son('clic');
  if (b.dataset.sur) { delete b.dataset.sur; return post({ type: 'liberer' }); }
  b.dataset.sur = 1; b.textContent = 'Sûr ? Recliquez'; setTimeout(() => { delete b.dataset.sur; reglages(S); }, 3000);
};
function reglages(s) {
  for (const r of document.querySelectorAll('.reglage[data-k]')) {
    const k = r.dataset.k, l = s.options[k], v = s.reglages[k];
    r.querySelector('b').textContent = k === 'tours' ? v : duree(v);
    r.querySelector('[data-d="-1"]').disabled = v === l[0]; r.querySelector('[data-d="1"]').disabled = v === l[l.length - 1];
  }
  const n = Math.max(2, IDS.filter(e => s.equipes[e].inscrite).length);
  $('#reglages .total').textContent = 'soit ' + n * s.reglages.tours + ' manches à ' + n + ' équipes';
  $('#son').textContent = fx.muet() ? 'Coupés' : 'Activés';
  $('#ambiance').textContent = s.reglages.ambiance === 'noel' ? 'Noël' : 'Île au soleil';
  const prises = IDS.filter(e => s.equipes[e].inscrite).length;
  if (!$('#liberer').dataset.sur) { $('#liberer').textContent = prises ? 'Libérer (' + prises + ')' : 'Toutes libres'; $('#liberer').disabled = !prises; }
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') panneau(null); });

// Texte trop long : on réduit la police jusqu'à ce qu'il tienne dans sa boîte (refait au redimensionnement et quand les polices arrivent).
const ajustes = new Set();
function ajuste(el) {
  ajustes.add(el); el.style.fontSize = '';
  let f = parseFloat(getComputedStyle(el).fontSize); const min = f * .4;
  while ((el.scrollHeight > el.clientHeight + f * .35 || el.scrollWidth > el.clientWidth + 2) && f > min) { f *= .93; el.style.fontSize = f + 'px'; } // .35em : les jambages de Baloo dépassent sans qu'une ligne manque
}
const reajuste = () => ajustes.forEach(ajuste);
addEventListener('resize', reajuste);
document.fonts && document.fonts.addEventListener('loadingdone', reajuste);

const nom = e => S.equipes[e].nom;
const colle = t => String(t).replace(/-/g, '-\u2060'); // pas de retour à la ligne après un trait d'union (« bat- / il »)
const el = (tag, cls, txt) => { const x = document.createElement(tag); if (cls) x.className = cls; if (txt != null) x.textContent = txt; return x; };
function statut(...m) { $('#statut').replaceChildren(...m); }
function etat(x, txt, cls) { x.textContent = txt; x.className = 'etat' + (cls ? ' ' + cls : ''); }

function maj(s) {
  const avant = S; S = s;
  if (s.reglages.ambiance !== avant?.reglages.ambiance) decor(s.reglages.ambiance);
  const fin = s.reste != null ? Date.now() + s.reste : null;
  if (fin === null || chronoFin === null || Math.abs(fin - chronoFin) > 1000) chronoFin = fin; // la réponse arrive avec un peu de retard : le chrono ne saute pas d'une seconde
  document.body.dataset.phase = s.phase;
  const lobby = s.phase === 'lobby';
  $('#accueil').classList.toggle('cache', !lobby);
  $('#jeu').classList.toggle('cache', lobby);
  if (lobby) accueil(s, avant);
  else {
    if (!$('#voile').classList.contains('cache')) panneau(null);
    $('#manche .txt').textContent = s.phase === 'fin' ? 'Partie finie !' : 'Manche ' + s.manche + ' / ' + s.manches;
    $('#manche .points').style.setProperty('--n', s.manches);
    $('#manche .points').replaceChildren(...Array.from({ length: s.manches }, (_, i) => el('i', i < s.manche ? 'on' : '')));
    if (s.phase === 'fin') finale(s, avant); else jeu(s, avant);
    plaques(s, avant);
  }
  boutons(s);
}

function accueil(s, avant) {
  const site = s.urls ? s.urls[0] : location.origin, url = site ? site + '/?c=' + s.code : ''; // urls : adresses Wi-Fi du PC, seulement en local
  if (url !== qrPour) {
    qrPour = url;
    const q = qrcode(0, 'M'); q.addData(url || 'http://localhost'); q.make();
    $('#qr').innerHTML = url ? q.createSvgTag({ scalable: true, margin: 2 }) : '';
    $('#url').replaceChildren(el('span', '', site ? site.replace(/^https?:\/\//, '') : 'Aucun Wi-Fi détecté sur ce PC'), el('b', '', 'Code ' + s.code));
  }
  for (const e of IDS) {
    const d = $('.eq.' + e), ok = s.equipes[e].inscrite && s.enLigne.includes(e);
    d.querySelector('.nom').textContent = nom(e); ajuste(d.querySelector('.nom'));
    etat(d.querySelector('.etat'), ok ? 'Prête' : s.equipes[e].inscrite ? 'Reconnexion…' : 'En attente…', ok ? 'pret' : '');
    if (ok && avant && avant.phase === 'lobby' && !(avant.equipes[e].inscrite && avant.enLigne.includes(e))) { fx.son('grelots'); fx.brille(d, 14); }
  }
  const assez = IDS.filter(e => s.equipes[e].inscrite).length >= 2;
  reglages(s);
  $('#jouer').disabled = !assez;
  $('#astuce').classList.toggle('cache', assez);
  cleQ = cleRev = cleFin = reveleQ = mancheVue = null;
}

// Plaques fixes : A à gauche, B à droite, C en bas au centre (violette) ; nom, score, état de l'équipe, « Bluffe ! » pour l'équipe qui ment.
function plaques(s, avant) {
  const kq = s.n + '-' + s.tirage, revele = s.phase === 'reveler' && reveleQ === kq;
  for (const e of IDS) {
    const d = $('.plaque.' + e), joue = s.joueurs.includes(e), pts = d.querySelector('.pts');
    const sc = s.phase === 'reveler' && !revele && pts.textContent ? pts.textContent : String(s.equipes[e].score); // pas de point avant les tampons : ça vendrait la mèche
    d.className = 'plaque p ' + e + (joue ? '' : ' absente') + (joue && s.auteur === e && ['ecrire', 'deviner', 'reveler'].includes(s.phase) ? ' auteur' : '');
    d.querySelector('.nom').textContent = nom(e); ajuste(d.querySelector('.nom'));
    if (avant && avant.phase !== 'lobby' && pts.textContent !== sc) {
      pts.classList.remove('bump'); void pts.offsetWidth; pts.classList.add('bump');
      const gain = sc - pts.textContent; if (joue && gain > 0) { fx.son('point'); fx.flotte(pts, '+' + gain); }
    }
    if (s.phase === 'deviner' && avant && avant.phase === 'deviner' && s.ontChoisi.includes(e) && !avant.ontChoisi.includes(e)) { fx.son('pop'); fx.brille(d, 10); }
    pts.textContent = joue ? sc : '';
    const x = d.querySelector('.etat');
    if (!joue) etat(x, 'Absente');
    else if (!s.enLigne.includes(e) && s.phase !== 'fin') etat(x, 'Téléphone déconnecté', 'rate');
    else if (s.phase === 'deviner' && e !== s.auteur) s.ontChoisi.includes(e) ? etat(x, 'A choisi', 'pret') : etat(x, 'Réfléchit…', 'attend');
    else if (revele && e !== s.auteur) s.picks[e] === s.vrai ? etat(x, 'Trouvé ! +1', 'bon') : etat(x, 'Bluffée !', 'rate');
    else if (revele && s.gains[e]) etat(x, 'Bluff réussi ! +' + s.gains[e], 'bon');
    else etat(x, '');
  }
}

function jeu(s, avant) {
  const auteur = s.auteur, chercheurs = s.joueurs.filter(e => e !== auteur), kq = s.n + '-' + s.tirage;
  if (kq !== cleQ) { // nouvelle question : les trois cartes repassent faces cachées
    cleQ = kq; cleRev = null;
    $('#question .theme').textContent = s.theme || '';
    $('#question .q').textContent = colle(s.q);
    $('#podium').replaceChildren();
    for (const c of cartes) { // rien de la manche précédente ne reste sur une carte retournée
      c.className = 'card rep' + (s.phase === 'ecrire' ? ' distribue' : '');
      c.querySelector('p').textContent = ''; c.querySelector('.etiquettes').replaceChildren(); c.querySelector('.tampon').replaceChildren();
    }
    const q = $('#question'); q.classList.remove('pop'); void q.offsetWidth; q.classList.add('pop');
    if (s.phase === 'ecrire') {
      fx.son('nouvelle');
      if (mancheVue !== s.manche) fx.annonce('Manche ' + s.manche, nom(auteur) + ' bluffe !', auteur);
    }
    mancheVue = s.manche;
  }
  ajuste($('#question .q'));
  if (s.choix && !cartes[0].classList.contains('donne')) { // elles se retournent l'une après l'autre (délais en CSS)
    cartes.forEach((c, i) => {
      const p = c.querySelector('p');
      p.textContent = colle(s.choix[i]); c.querySelector('.etiquettes').replaceChildren(); c.querySelector('.tampon').replaceChildren();
      c.classList.remove('distribue'); c.classList.add('donne'); ajuste(p);
      setTimeout(() => fx.son('carte'), i * 200);
    });
  }
  if (s.phase === 'reveler' && cleRev !== kq) {
    cleRev = kq; fx.son('tambour');
    const noel = s.reglages.ambiance === 'noel'; // les cartes s'emballent en cadeaux pendant le tambour (style.css)
    if (noel) for (const c of cartes) c.classList.add('emballe');
    for (const e of chercheurs) if (e in s.picks) cartes[s.picks[e]].querySelector('.etiquettes').append(el('span', e, nom(e)));
    setTimeout(() => { // suspense : les choix d'abord, les tampons ensuite
      if (cleRev !== kq) return;
      cartes.forEach((x, i) => {
        const vraie = i === s.vrai;
        x.classList.add(vraie ? 'vraie' : 'bluff');
        x.querySelector('.tampon').innerHTML = `<svg aria-hidden="true"><use href="#i-${vraie ? 'vrai' : 'bluff'}"/></svg>${vraie ? 'VRAI' : 'BLUFF'}`;
      });
      if (noel) { fx.son('grelots'); fx.brille(cartes[s.vrai], 30); }
      setTimeout(() => fx.son('tampon'), noel ? 450 : 0); // en Noël, le tampon attend que le paquet soit ouvert
      const trouve = chercheurs.filter(e => s.picks[e] === s.vrai), rates = chercheurs.filter(e => !trouve.includes(e));
      if (trouve.length) { confettis(40); setTimeout(() => { fx.son('vrai'); fx.brille(cartes[s.vrai], 24); }, 250); }
      if (!trouve.length) { setTimeout(() => { fx.son('bluff'); fx.secousse(); }, 250); fx.annonce('Bluffés !', nom(auteur) + ' vous a bien eus', 'rate'); }
      else if (!rates.length) fx.annonce('Bien vu !', 'Personne n\'est tombé dans le piège', 'bon');
      else fx.annonce('Piégée !', nom(rates[0]) + ' s\'est fait avoir', rates[0]);
      reveleQ = kq; if (S && S.phase === 'reveler') { jeu(S, S); plaques(S, S); }
    }, 1500);
  }
  if (s.phase === 'ecrire') statut(el('b', auteur, nom(auteur)), ' invente deux bluffs en secret…');
  else if (s.phase === 'deviner') statut('Trouvez la vraie réponse sur vos téléphones !');
  else {
    const trouve = chercheurs.filter(e => s.picks[e] === s.vrai).length;
    if (reveleQ !== kq) statut('Et la vraie réponse est…'); // le verdict attend les tampons
    else statut(trouve === chercheurs.length ? 'Bien vu, personne n\'est tombé dans le piège !' : trouve ? 'Le bluff a fait une victime !' : 'Tout le monde s\'est fait bluffer !');
  }
}

function finale(s, avant) {
  const classe = [...s.joueurs].sort((a, b) => s.equipes[b].score - s.equipes[a].score);
  const top = s.equipes[classe[0]].score, gagnants = classe.filter(e => s.equipes[e].score === top);
  $('#question .theme').textContent = 'Partie terminée';
  $('#question .q').textContent = gagnants.length > 1 ? 'Égalité !' : nom(gagnants[0]) + ' gagne !';
  ajuste($('#question .q'));
  let rang = 0;
  $('#podium').replaceChildren(...classe.map((e, i) => {
    if (!i || s.equipes[e].score < s.equipes[classe[i - 1]].score) rang = i + 1; // ex aequo : même rang
    const d = el('div', e + ' r' + rang);
    d.append(el('span', 'rang', rang === 1 ? '1er' : rang + 'e'), el('span', 'nom', nom(e)), el('b', '', s.equipes[e].score + ' pt' + (s.equipes[e].score > 1 ? 's' : '')));
    return d;
  }));
  statut('Joyeux Noël et merci d\'avoir joué !');
  for (const c of cartes) c.className = 'card rep';
  cleQ = cleRev = null;
  if (cleFin !== s.n) {
    cleFin = s.n; confettis(120);
    if (avant && avant.phase !== 'fin') { fx.son('fanfare'); fx.feux(8); setTimeout(() => S && S.phase === 'fin' && fx.feux(8), 4500); }
    if (avant && avant.phase !== 'fin') { const h = historique(); h.push(Object.fromEntries(s.joueurs.map(e => [nom(e), s.equipes[e].score]))); localStorage.setItem('vob-stats', JSON.stringify(h)); }
  }
}

function confettis(n) {
  const couleurs = ['#3d6fb6', '#e2672e', '#7d4cb5', '#f4c542', '#23a38f', '#fff4dc'];
  for (let i = 0; i < n; i++) {
    const d = el('div', 'confetti');
    Object.assign(d.style, { left: Math.random() * 100 + 'vw', background: couleurs[i % couleurs.length],
      animationDuration: 2.5 + Math.random() * 2.5 + 's', animationDelay: Math.random() * 1.2 + 's' });
    d.addEventListener('animationend', () => d.remove());
    document.body.append(d);
  }
}

// Boutons de l'animateur, en bas à droite de la scène.
function boutons(s) {
  const k = s.phase + s.manche + '/' + s.manches;
  if (boutons.k === k) return; // pas de bouton remplacé sous le doigt à chaque seconde
  boutons.k = k; const l = [];
  const b = (txt, a, petit) => { const x = el('button', 'bois' + (petit ? ' petit' : ''), txt); x.onclick = () => post({ type: a }); l.push(x); };
  if (s.phase === 'ecrire') b('Passer la question', 'passer', true);
  if (s.phase === 'deviner') b('Révéler maintenant', 'reveler', true);
  if (s.phase === 'reveler') b(s.manche >= s.manches ? 'Résultat final' : 'Manche suivante', 'suivant');
  if (s.phase === 'fin') b('Rejouer', 'lancer');
  if (s.phase !== 'lobby') b('Accueil', 'accueil', true);
  $('#boutons').replaceChildren(...l);
}

// Stats de la soirée : parties gardées dans ce navigateur (victoires par nom d'équipe).
function historique() { try { return JSON.parse(localStorage.getItem('vob-stats')) || []; } catch { return []; } }
function stats() {
  const h = historique(), v = {};
  for (const p of h) { const top = Math.max(...Object.values(p)); for (const [n, sc] of Object.entries(p)) v[n] = (v[n] || 0) + (sc === top ? 1 : 0); }
  const lignes = h.length ? Object.entries(v).sort((a, b) => b[1] - a[1]).map(([n, k]) => n + ' : ' + k + ' victoire' + (k > 1 ? 's' : '')) : ["Aucune partie terminée pour l'instant."];
  if (h.length) lignes.unshift(h.length + (h.length > 1 ? ' parties jouées' : ' partie jouée') + ' ce soir');
  $('#tabstats').replaceChildren(...lignes.map(t => el('p', '', t)));
}

// Chrono : le serveur envoie le temps restant (reste, en ms) ; à 0 pendant « deviner », c'est lui qui révèle.
let chronoFin = null;
setInterval(() => {
  if (!S) return;
  const r = chronoFin ? Math.max(0, Math.ceil((chronoFin - Date.now()) / 1000)) : null, t = r === null ? '–' : String(r);
  if ($('#chrono').textContent !== t) { $('#chrono').textContent = t; if (r !== null && r <= 5) fx.son(r ? 'tic' : 'gong'); }
  $('#chrono').classList.toggle('urgent', r !== null && r <= 5);
}, 250);
sonder();
