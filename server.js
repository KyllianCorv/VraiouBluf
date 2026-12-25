'use strict';
// Serveur local : le même jeu que sur Vercel (salles.js), avec les parties gardées en mémoire tant que la fenêtre est ouverte.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { exec } = require('child_process');
const { repondre } = require('./salles');
const db = require('./stockage').memoire();
const PORT = Number(process.env.PORT) || 3000;
const PUB = path.join(__dirname, 'public');

function adresses() { // l'adresse Wi-Fi d'abord, les cartes virtuelles en dernier
  const out = [];
  for (const [nom, l] of Object.entries(os.networkInterfaces())) for (const a of l || [])
    if (a.family === 'IPv4' && !a.internal) {
      let s = a.address.startsWith('192.168.') ? 3 : a.address.startsWith('10.') ? 2 : 1;
      if (/wi-?fi|wlan|wireless/i.test(nom)) s += 5;
      if (/vethernet|virtual|vmware|vbox|wsl|docker|vpn|tailscale|zerotier/i.test(nom) || a.address.startsWith('192.168.56.')) s -= 10;
      out.push({ url: 'http://' + a.address + ':' + PORT, s });
    }
  return out.sort((a, b) => b.s - a.s).map(a => a.url);
}
const envoyer = (res, code, corps) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(corps)); };

// Fichiers statiques : liste blanche d'extensions, pas de sortie du dossier public.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const ROUTES = { '/': 'tel.html', '/tv': 'tv.html' };
function statique(res, p) {
  const f = path.normalize(path.join(PUB, ROUTES[p] || decodeURIComponent(p).replace(/^\/+/, '')));
  const type = TYPES[path.extname(f)];
  if (!type || !f.startsWith(PUB + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return false;
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(fs.readFileSync(f));
  return true;
}

function lire(req) {
  return new Promise((ok, ko) => { let b = ''; req.on('data', d => { if (b.length <= 4000) b += d; }); req.on('end', () => (b.length > 4000 ? ko(Error('Envoi trop lourd.')) : ok(b))); req.on('error', ko); });
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET') {
      if (statique(res, url.pathname)) return;
      return envoyer(res, 404, { erreur: 'introuvable' });
    }
    if (req.method !== 'POST' || url.pathname !== '/api/jeu') return envoyer(res, 404, { erreur: 'introuvable' });
    let a; try { a = JSON.parse((await lire(req)) || '{}'); } catch (e) { throw Error(e.message === 'Envoi trop lourd.' ? e.message : 'Envoi illisible.'); }
    const [code, corps] = await repondre(a, db);
    envoyer(res, code, { ...corps, urls: adresses() }); // le QR de la TV pointe vers l'adresse Wi-Fi du PC
  } catch (e) { if (!res.headersSent) envoyer(res, 400, { erreur: e.message }); }
}).listen(PORT, '0.0.0.0', () => {
  console.log('\n  Vrai ou Bluff\n');
  console.log('  Écran TV   : http://localhost:' + PORT + '/tv');
  console.log('  Téléphones : ' + (adresses()[0] || '(aucun réseau détecté)'));
  console.log('\n  Gardez cette fenêtre ouverte pendant la partie.\n');
  if (process.platform === 'win32' && !process.env.NO_OPEN) exec('start "" http://localhost:' + PORT + '/tv');
}).on('error', e => { console.log(e.code === 'EADDRINUSE' ? 'Le jeu est déjà lancé (port ' + PORT + ' occupé).' : e.message); process.exitCode = 1; });
