'use strict';
// Serveur local : la TV (localhost) affiche, les deux téléphones jouent. Chaque connexion reçoit sa propre vue.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { exec } = require('child_process');
const { Jeu, IDS } = require('./jeu');
const jeu = new Jeu(require('./questions'));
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
const estHote = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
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

const clients = new Set();
const enLigne = () => IDS.filter(e => [...clients].some(c => jeu.equipeDe(c.jeton) === e));
function diffuser() {
  const urls = adresses(), on = enLigne();
  for (const c of clients) c.res.write('data: ' + JSON.stringify({ ...jeu.vue(jeu.equipeDe(c.jeton)), urls, enLigne: on }) + '\n\n');
}
setInterval(() => { for (const c of clients) c.res.write(': ping\n\n'); }, 15000);
setInterval(() => { if (jeu.tic()) diffuser(); }, 400); // chrono de la phase « deviner » écoulé

function lire(req) {
  return new Promise((ok, ko) => { let b = ''; req.on('data', d => { if (b.length <= 4000) b += d; }); req.on('end', () => (b.length > 4000 ? ko(Error('Envoi trop lourd.')) : ok(b))); req.on('error', ko); });
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET') {
      if (url.pathname === '/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        const c = { res, jeton: url.searchParams.get('jeton') || null };
        clients.add(c); res.write('retry: 2000\n\n');
        req.on('close', () => { clients.delete(c); diffuser(); });
        return diffuser();
      }
      if (statique(res, url.pathname)) return;
      return envoyer(res, 404, { erreur: 'introuvable' });
    }
    if (req.method !== 'POST') return envoyer(res, 404, { erreur: 'introuvable' });
    let a; try { a = JSON.parse((await lire(req)) || '{}'); } catch (e) { throw Error(e.message === 'Envoi trop lourd.' ? e.message : 'Envoi illisible.'); }
    if (!a || typeof a !== 'object' || Array.isArray(a)) throw Error('Envoi illisible.');
    if (url.pathname === '/rejoindre') {
      // en pleine partie, un 2e téléphone ne vole pas une équipe connectée : il verrait la vraie réponse
      if (!['lobby', 'fin'].includes(jeu.phase) && enLigne().includes(a.equipe) && jeu.equipeDe(a.jeton) !== a.equipe) throw Error('Cette équipe a déjà son téléphone.');
      const jeton = jeu.rejoindre(a.equipe, a.jeton); envoyer(res, 200, { jeton }); return diffuser(); }
    if (url.pathname === '/hote') {
      if (!estHote(req)) throw Error('Réservé à l\'ordinateur de la TV.');
      jeu.hote(a); envoyer(res, 200, { ok: true }); return diffuser();
    }
    if (url.pathname === '/action') {
      const e = jeu.equipeDe(a.jeton);
      if (!e) throw Error('Choisissez à nouveau votre équipe.');
      jeu.action(e, a); envoyer(res, 200, { ok: true }); return diffuser();
    }
    envoyer(res, 404, { erreur: 'introuvable' });
  } catch (e) { if (!res.headersSent) envoyer(res, 400, { erreur: e.message }); }
}).listen(PORT, '0.0.0.0', () => {
  console.log('\n  Vrai ou Bluff\n');
  console.log('  Écran TV   : http://localhost:' + PORT + '/tv');
  console.log('  Téléphones : ' + (adresses()[0] || '(aucun réseau détecté)'));
  console.log('\n  Gardez cette fenêtre ouverte pendant la partie.\n');
  if (process.platform === 'win32' && !process.env.NO_OPEN) exec('start "" http://localhost:' + PORT + '/tv');
}).on('error', e => { console.log(e.code === 'EADDRINUSE' ? 'Le jeu est déjà lancé (port ' + PORT + ' occupé).' : e.message); process.exitCode = 1; });
