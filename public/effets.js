'use strict';
// Effets de la TV : sons synthétisés (WebAudio, aucun fichier), neige et feux d'artifice sur un canvas, annonces, « +1 », étincelles, secousse.
// Tout passe par l'objet global fx ; tv.js décide quand. Mouvement réduit demandé par le système : ni neige, ni feux, ni secousse.
const fx = (() => {
  const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let ctx = null, sortie = null, muet = localStorage.getItem('vob-muet') === '1';

  // --- Sons. Le navigateur n'autorise le son qu'après un premier geste sur la page : on réveille l'audio au premier clic ou à la première touche.
  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor(); sortie = ctx.createGain(); sortie.gain.value = .8; // pas de saturation quand plusieurs sons se superposent
      sortie.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  addEventListener('pointerdown', audio, { once: true });
  addEventListener('keydown', audio, { once: true });

  function note(f, t0, d, type = 'sine', vol = .2, f2) {
    const t = ctx.currentTime + t0, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g).connect(sortie); o.start(t); o.stop(t + d + .05);
  }
  let blanc = null;
  function souffle(t0, d, vol, freq, q = 1, f2) { // bruit filtré : carte qui glisse, tampon, rideau
    if (!blanc) { blanc = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const c = blanc.getChannelData(0); for (let i = 0; i < c.length; i++) c[i] = Math.random() * 2 - 1; }
    const t = ctx.currentTime + t0, s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = blanc; fl.type = 'bandpass'; fl.Q.value = q; fl.frequency.setValueAtTime(freq, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    s.connect(fl).connect(g).connect(sortie); s.start(t); s.stop(t + d + .05);
  }
  const SONS = {
    clic: () => note(880, 0, .05, 'square', .04),
    carte: () => souffle(0, .14, .35, 1800, .9, 4200),
    tic: () => { note(1500, 0, .045, 'square', .05); note(750, 0, .05, 'sine', .08); },
    gong: () => { note(196, 0, 1.4, 'triangle', .35); note(294, 0, 1, 'sine', .15); note(392, .02, .8, 'sine', .1); },
    pop: () => note(420, 0, .13, 'sine', .3, 1200),
    grelots: () => [2093, 2637, 2349, 2794, 3136].forEach((f, i) => { note(f, i * .06, .18, 'triangle', .06); souffle(i * .06, .08, .05, 7000, 2); }),
    nouvelle: () => { souffle(0, .45, .12, 600, .6, 3000); [784, 988, 1175].forEach((f, i) => note(f, .2 + i * .1, .45, 'sine', .14)); },
    tampon: () => { souffle(0, .12, .6, 250, .8); note(120, 0, .22, 'sine', .5, 55); },
    vrai: () => [523, 659, 784, 1047, 1319].forEach((f, i) => { note(f, i * .08, .6, 'triangle', .16); note(f * 2, i * .08, .3, 'sine', .04); }),
    bluff: () => [[311, .32], [294, .32], [277, .32], [262, 1]].forEach(([f, d], i) => note(f, i * .34, d, 'sawtooth', .07, i === 3 ? 196 : null)),
    point: () => { note(988, 0, .09, 'square', .06); note(1319, .08, .4, 'square', .06); },
    tambour: () => { for (let i = 0; i < 14; i++) souffle(i * .07, .09, .12 + i * .02, 180, 1.2); }, // roulement avant les tampons
    fanfare: () => [[392, 0, .16], [523, .16, .16], [659, .32, .16], [784, .48, .5], [659, .98, .16], [784, 1.14, 1.1]].forEach(([f, t, d]) => {
      note(f, t, d, 'sawtooth', .06); note(f / 2, t, d, 'triangle', .1); note(f * 1.5, t, d, 'sine', .03);
    }),
  };
  function son(n) {
    if (muet || !SONS[n]) return;
    const c = audio(); if (c && c.state === 'running') SONS[n]();
  }

  // --- Ciel : neige permanente et feux d'artifice, dessinés sur un seul canvas par-dessus la scène (clics traversants).
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.id = 'ciel'; cv.setAttribute('aria-hidden', 'true');
  let W = 0, H = 0, dpr = 1;
  const flocons = [], etincelles = [];
  function taille() {
    dpr = Math.min(devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  if (!reduit) {
    document.body.append(cv); taille(); addEventListener('resize', taille);
    for (let i = 0; i < 110; i++) flocons.push({ x: Math.random() * W, y: Math.random() * H, r: .8 + Math.random() * 2.6, v: .25 + Math.random() * .7, p: Math.random() * 6.3, a: .35 + Math.random() * .5 });
    requestAnimationFrame(dessine);
  }
  let avant = 0;
  function dessine(t) {
    const dt = Math.min(3, (t - avant) / 16.7 || 1); avant = t;
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    for (const f of flocons) {
      f.y += f.v * dt * (H / 900); f.p += .012 * dt; f.x += Math.sin(f.p) * .35 * dt;
      if (f.y > H + 5) { f.y = -5; f.x = Math.random() * W; }
      g.globalAlpha = f.a; g.fillStyle = '#fff'; g.beginPath(); g.arc(f.x, f.y, f.r * (H / 900), 0, 6.283); g.fill();
    }
    g.globalCompositeOperation = 'lighter';
    for (let i = etincelles.length - 1; i >= 0; i--) {
      const e = etincelles[i];
      e.vie -= dt;
      if (e.vie <= 0) { etincelles.splice(i, 1); continue; }
      if (e.fusee) { e.x += e.vx * dt; e.y += e.vy * dt; e.vy += .05 * dt; if (e.vie < 1 || e.vy > -1) { eclate(e); e.vie = 0; } }
      else { e.vx *= .985; e.vy = e.vy * .985 + .035 * dt; e.x += e.vx * dt; e.y += e.vy * dt; }
      g.globalAlpha = Math.min(1, e.vie / 30); g.fillStyle = e.c;
      g.beginPath(); g.arc(e.x, e.y, e.fusee ? 2.5 : 2 * (H / 900) + 1, 0, 6.283); g.fill();
    }
    g.globalAlpha = 1;
    requestAnimationFrame(dessine);
  }
  const COULEURS = ['#ffd84a', '#ff6b4a', '#6fd3ff', '#b98cff', '#7dffb2', '#ffffff', '#ff9ad5'];
  function eclate(e) {
    const c = COULEURS[Math.random() * COULEURS.length | 0], n = 70, v = (2.2 + Math.random() * 1.6) * (H / 900);
    for (let i = 0; i < n; i++) { const a = i / n * 6.283, k = v * (.6 + Math.random() * .5); etincelles.push({ x: e.x, y: e.y, vx: Math.cos(a) * k, vy: Math.sin(a) * k, vie: 55 + Math.random() * 35, c }); }
    son('pop');
  }
  function feux(n = 6, etale = 3500) {
    if (reduit) return;
    for (let i = 0; i < n; i++) setTimeout(() => etincelles.push({ fusee: 1, x: W * (.15 + Math.random() * .7), y: H, vx: (Math.random() - .5) * 1.5, vy: -(9 + Math.random() * 4) * (H / 900), vie: 90, c: '#ffe9b0' }), Math.random() * etale);
  }

  // --- Effets posés sur la page (HTML + CSS) : annonce géante, « +1 » qui s'envole, étincelles autour d'un élément, secousse de la scène.
  const div = (cls, txt) => { const d = document.createElement('div'); d.className = cls; if (txt != null) d.textContent = txt; d.addEventListener('animationend', () => d.remove()); return d; };
  const centre = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r]; };
  function annonce(titre, sous, cls = '') {
    document.querySelectorAll('.annonce').forEach(x => x.remove());
    const d = div('annonce ' + cls, titre);
    if (sous) { const s = document.createElement('small'); s.textContent = sous; d.append(s); }
    document.body.append(d);
  }
  function flotte(el, txt) {
    const [x, y] = centre(el), d = div('flotte', txt);
    Object.assign(d.style, { left: x + 'px', top: y + 'px' }); document.body.append(d);
  }
  function brille(el, n = 18) {
    const [x, y, r] = centre(el);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, d = div('etincelle'), k = .55 + Math.random() * .5;
      Object.assign(d.style, { left: x + Math.cos(a) * r.width * .45 + 'px', top: y + Math.sin(a) * r.height * .45 + 'px', animationDelay: Math.random() * .35 + 's' });
      d.style.setProperty('--dx', Math.cos(a) * r.width * .3 * k + 'px'); d.style.setProperty('--dy', Math.sin(a) * r.height * .5 * k + 'px');
      document.body.append(d);
    }
  }
  function secousse() {
    if (reduit) return;
    const s = document.getElementById('scene'); s.classList.remove('secoue'); void s.offsetWidth; s.classList.add('secoue');
  }

  return { son, muet: v => { if (v === undefined) return muet; muet = v; localStorage.setItem('vob-muet', v ? '1' : '0'); return v; }, feux, annonce, flotte, brille, secousse };
})();
