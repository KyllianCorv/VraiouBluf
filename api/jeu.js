'use strict';
// Fonction Vercel : POST /api/jeu, mêmes demandes que le serveur local (voir salles.js). Les parties vivent dans Upstash Redis.
const { repondre } = require('../salles');
const { base } = require('../stockage');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ erreur: 'POST seulement.' });
  const db = base();
  if (!db) return res.status(500).json({ erreur: 'Base Redis non branchée : dans Vercel > Storage, ajoutez Redis (offre Free, 30 Mo) et connectez-le au projet, puis redéployez.', pause: true });
  let a = req.body;
  if (typeof a === 'string') try { a = JSON.parse(a); } catch { a = null; }
  if (JSON.stringify(a ?? null).length > 4000) return res.status(413).json({ erreur: 'Envoi trop lourd.' });
  const [code, corps] = await repondre(a, db);
  res.status(code).json(corps);
};
