// Découpe la planche img/kit.webp : chaque élément devient une image détourée, exposée en variable CSS (--k-nom).
// Le fond gris clair de la planche est retiré par remplissage depuis les bords, donc les clairs intérieurs restent.
// Tant que ce n'est pas prêt (ou si ça échoue), le CSS garde ses bois et parchemins dessinés en dégradés.
(() => {
  const BOITES = { // x, y, largeur, hauteur dans la planche 1672×941 (mesurées)
    parchemin: [20, 813, 368, 118], bois: [410, 829, 290, 93], vert: [732, 834, 180, 83],
    rouge: [935, 835, 187, 83],
  };
  const fond = (d, i) => d[i + 3] < 40 || Math.min(d[i], d[i + 1], d[i + 2]) > 222 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 20;

  function detoure(img, [x, y, w, h], m = 3) {
    w += 2 * m; h += 2 * m;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.drawImage(img, x - m, y - m, w, h, 0, 0, w, h);
    const im = g.getImageData(0, 0, w, h), d = im.data, vu = new Uint8Array(w * h), pile = [];
    for (let i = 0; i < w; i++) pile.push(i, (h - 1) * w + i);
    for (let j = 0; j < h; j++) pile.push(j * w, j * w + w - 1);
    while (pile.length) {
      const p = pile.pop();
      if (vu[p] || !fond(d, p * 4)) continue;
      vu[p] = 1; d[p * 4 + 3] = 0;
      const px = p % w;
      if (px > 0) pile.push(p - 1); if (px < w - 1) pile.push(p + 1);
      if (p >= w) pile.push(p - w); if (p < w * (h - 1)) pile.push(p + w);
    }
    console.assert(d[3] === 0, 'kit : détourage raté', x, y);
    g.putImageData(im, 0, 0);
    return c.toDataURL();
  }

  const img = new Image();
  img.onload = () => {
    const r = document.documentElement;
    for (const [nom, b] of Object.entries(BOITES)) r.style.setProperty('--k-' + nom, `url(${detoure(img, b)})`);
    r.classList.add('kit');
  };
  img.src = 'img/kit.webp';
})();
