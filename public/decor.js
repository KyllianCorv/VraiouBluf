'use strict';
// Décor TV : tes maquettes (img/accueil.webp et img/jeu.webp, ou img/noel-*.webp pour l'ambiance Noël) servent de fond, donc personnages, logo et boutons restent nets.
// On y efface ce qui change pendant la partie (noms, scores, chrono, manche, question, boutons Vrai/Bluff) en le
// rebouchant avec les couleurs autour ; tv.html réécrit ces textes par-dessus. Sortie : window.decor(ambiance), qui pose --fond-accueil, --fond-jeu, --plaque-c.
(() => {
  const ecart = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b);
  const blanc = (r, g, b) => Math.min(r, g, b) > 165 && ecart(r, g, b) < 75;
  const fonce = (r, g, b) => r + g + b < 470;
  const clair = (r, g, b) => blanc(r, g, b) || (r > 170 && g > 120 && b < 120); // texte blanc + pastille jaune
  const sol = (r, g, b) => (r + g + b > 420 && ecart(r, g, b) < 80 && r >= b) || (b > r + 25 && b >= g); // sable, pierre, mer
  const violet = (r, g, b) => r > g + 12 && b > g + 25;
  const bouton = (r, g, b) => (g > r + 40 && g > b + 20) || (r > g + 90 && r > b + 80); // vert de VRAI, rouge de BLUFF, houx

  // [x, y, largeur, hauteur, pixels à effacer, boucher les trous, marge en px (2 par défaut)] dans les images 1672×941.
  const ZONES = {
    accueil: [[262, 634, 160, 52, blanc], [745, 642, 200, 58, blanc], [1316, 632, 150, 52, blanc]],
    jeu: [[214, 580, 130, 106, blanc], [1330, 590, 134, 98, blanc], [822, 38, 106, 78, (r, g, b) => r + g + b > 330, false, 4], [1428, 34, 176, 80, clair],
      [550, 324, 584, 140, fonce], [452, 594, 790, 192, (r, g, b) => !sol(r, g, b), true]],
  };
  ZONES['noel-accueil'] = ZONES.accueil; // mêmes emplacements que l'île
  // Boutons enneigés : leur vert/rouge, élargi de 26 px pour avaler les calottes de neige, puis leur texte enfermé.
  ZONES['noel-jeu'] = [[210, 578, 140, 110, blanc], [1326, 586, 146, 104, blanc], ...ZONES.jeu.slice(2, 5), [452, 594, 790, 206, bouton, true, 26]];

  // Efface les pixels choisis dans un rectangle : épluchage depuis les bords connus, puis lissage pour gommer les traînées.
  function efface(g, [x, y, w, h, test, boucher, marge = 2]) {
    const im = g.getImageData(x, y, w, h), d = im.data, n = w * h;
    const m = new Uint8Array(n);
    for (let p = 0; p < n; p++) m[p] = d[4 * p + 3] && test(d[4 * p], d[4 * p + 1], d[4 * p + 2]) ? 1 : 0;
    for (let k = 0; k < marge; k++) { const a = m.slice(); for (let p = 0; p < n; p++) if (!a[p] && d[4 * p + 3] && (a[p - 1] || a[p + 1] || a[p - w] || a[p + w])) m[p] = 1; } // jamais sur du transparent
    const bord = p => p < w || p >= n - w || p % w === 0 || p % w === w - 1;
    for (let p = 0; p < n; p++) if (bord(p)) m[p] = 0;
    if (boucher) { // ce qui est enfermé dans un bouton (son texte blanc) part aussi
      const vu = new Uint8Array(n), pile = [];
      for (let p = 0; p < n; p++) if (bord(p)) pile.push(p);
      while (pile.length) {
        const p = pile.pop();
        if (vu[p] || m[p]) continue;
        vu[p] = 1;
        const px = p % w;
        if (px) pile.push(p - 1); if (px < w - 1) pile.push(p + 1); if (p >= w) pile.push(p - w); if (p < n - w) pile.push(p + w);
      }
      for (let p = 0; p < n; p++) if (!vu[p]) m[p] = 1;
    }
    const zone = []; for (let p = 0; p < n; p++) if (m[p]) zone.push(p);
    let trous = zone;
    while (trous.length) {
      const prets = [], reste = [];
      for (const p of trous) {
        let r = 0, v = 0, b = 0, k = 0;
        for (const q of [p - 1, p + 1, p - w, p + w, p - w - 1, p - w + 1, p + w - 1, p + w + 1]) if (!m[q] && d[4 * q + 3]) { r += d[4 * q]; v += d[4 * q + 1]; b += d[4 * q + 2]; k++; }
        if (k) prets.push(p, r / k, v / k, b / k); else reste.push(p); // le transparent (plaque détourée) ne compte pas comme une couleur
      }
      console.assert(prets.length, 'decor : zone sans bord connu', x, y);
      if (!prets.length) break;
      for (let i = 0; i < prets.length; i += 4) { const p = prets[i]; d[4 * p] = prets[i + 1]; d[4 * p + 1] = prets[i + 2]; d[4 * p + 2] = prets[i + 3]; m[p] = 0; }
      trous = reste;
    }
    for (let it = 0; it < 30; it++) for (const p of zone) {
      let r = 0, v = 0, b = 0, k = 0;
      for (const q of [p - 1, p + 1, p - w, p + w]) if (d[4 * q + 3]) { r += d[4 * q]; v += d[4 * q + 1]; b += d[4 * q + 2]; k++; }
      if (k) { d[4 * p] = r / k; d[4 * p + 1] = v / k; d[4 * p + 2] = b / k; }
    }
    for (const p of zone) for (let c = 0; c < 3; c++) d[4 * p + c] += (Math.random() - .5) * 5; // grain de peinture
    g.putImageData(im, x, y);
  }

  const toile = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const versUrl = c => new Promise(ok => c.toBlob(b => ok(`url(${URL.createObjectURL(b)})`), 'image/webp', .95));

  // Plaque violette de l'équipe 3, prise sur l'accueil : détourée depuis les bords, nom et pictogramme effacés.
  function plaqueC(img) {
    const [x, y, w, h] = [690, 585, 305, 132], c = toile(w, h), g = c.getContext('2d');
    g.drawImage(img, x, y, w, h, 0, 0, w, h);
    const im = g.getImageData(0, 0, w, h), d = im.data, vu = new Uint8Array(w * h), pile = [];
    for (let i = 0; i < w; i++) pile.push(i, (h - 1) * w + i);
    for (let j = 0; j < h; j++) pile.push(j * w, j * w + w - 1);
    while (pile.length) {
      const p = pile.pop();
      if (vu[p] || (d[4 * p] > 70 && violet(d[4 * p], d[4 * p + 1], d[4 * p + 2]))) continue; // violet sombre (contour, ombre) = fond
      vu[p] = 1; d[4 * p + 3] = 0;
      const px = p % w;
      if (px) pile.push(p - 1); if (px < w - 1) pile.push(p + 1); if (p >= w) pile.push(p - w); if (p < w * (h - 1)) pile.push(p + w);
    }
    const garde = new Uint8Array(w * h); pile.push((h >> 1) * w + (w >> 1)); // seul le morceau du milieu reste : pas de miettes de décor autour
    while (pile.length) {
      const p = pile.pop();
      if (garde[p] || !d[4 * p + 3]) continue;
      garde[p] = 1;
      const px = p % w;
      if (px) pile.push(p - 1); if (px < w - 1) pile.push(p + 1); if (p >= w) pile.push(p - w); if (p < w * (h - 1)) pile.push(p + w);
    }
    for (let p = 0; p < w * h; p++) if (!garde[p]) d[4 * p + 3] = 0;
    g.putImageData(im, 0, 0);
    efface(g, [0, 0, w, h, blanc]);
    return c;
  }

  // Accueil Noël : la plaque verte de l'équipe 1 prend le bleu de sa bannière en jeu (51,108,178), ombres gardées.
  function bleuit(g) {
    const [x, y, w, h] = [190, 570, 300, 150], im = g.getImageData(x, y, w, h), d = im.data, vu = new Uint8Array(w * h), pile = [(650 - y) * w + 240 - x];
    const peint = p => { const s = (d[4 * p] + d[4 * p + 1] + d[4 * p + 2]) / 205; d[4 * p] = 51 * s; d[4 * p + 1] = 108 * s; d[4 * p + 2] = 178 * s; vu[p] = 1; };
    let n = 0;
    while (pile.length) {
      const p = pile.pop(), q = 4 * p;
      if (vu[p] || Math.abs(d[q] - 58) + Math.abs(d[q + 1] - 84) + Math.abs(d[q + 2] - 64) > 60) continue;
      peint(p); n++;
      const px = p % w;
      if (px) pile.push(p - 1); if (px < w - 1) pile.push(p + 1); if (p >= w) pile.push(p - w); if (p < w * (h - 1)) pile.push(p + w);
    }
    console.assert(n > 10000, 'decor : plaque verte introuvable', n);
    const fait = vu.slice(); // liseré anti-crénelage autour du texte et du pictogramme
    for (let p = w; p < w * (h - 1); p++) if (!fait[p] && (fait[p - 1] || fait[p + 1] || fait[p - w] || fait[p + w]) && d[4 * p + 1] > d[4 * p] && d[4 * p + 1] > d[4 * p + 2]) peint(p);
    g.putImageData(im, x, y);
  }

  const charge = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
  const prets = {}, html = document.documentElement;
  let voulu;
  // Ambiance 'noel' (img/noel-*.webp) ou 'ile' (images d'origine) : préparée une fois, puis posée en variables CSS.
  window.decor = amb => {
    const p = amb === 'noel' ? 'noel-' : '';
    if (!voulu) for (const nom of ['accueil', 'jeu']) html.style.setProperty('--fond-' + nom, `url(img/${p}${nom}.webp)`); // en attendant le nettoyage
    voulu = amb; html.classList.toggle('noel', amb === 'noel');
    prets[amb] ??= Promise.all(['accueil', 'jeu'].map(async nom => {
      const img = await charge(`img/${p}${nom}.webp`), c = toile(img.width, img.height), g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const v = {};
      if (nom === 'accueil') v['--plaque-c'] = await versUrl(plaqueC(img));
      if (p + nom === 'noel-accueil') bleuit(g);
      for (const z of ZONES[p + nom]) efface(g, z);
      v['--fond-' + nom] = await versUrl(c);
      return v;
    })).then(l => Object.assign({}, ...l));
    prets[amb].then(v => { if (voulu === amb) for (const k in v) html.style.setProperty(k, v[k]); }, e => console.error('decor', e));
  };
  decor('noel'); // ambiance par défaut du serveur (jeu.js), sans attendre son premier message
})();
