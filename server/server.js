/* JustePrix — serveur API + hébergement du frontend PWA.
 * Node.js >= 18. Démarrage : npm install && npm start
 * RÈGLE ABSOLUE : aucun prix n'est inventé ; aucune clé API dans le client. */

require('dotenv') ; // absent volontairement : Node 20.6+ -> node --env-file ; sinon voir README
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const store = require('./store');
const pricing = require('./pricing');
const bcc = require('./bcc');
const wfp = require('./wfp');
const { PLANS, TAX } = require('./plans');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.use(express.static(path.join(__dirname, '..', 'client')));

const SECRET = process.env.SECRET || 'justeprix-dev-secret';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const ALLOW_AUTO_SUB = process.env.ALLOW_AUTO_SUB === '1';

/* ---------- sessions commerçants (JWT-like, HMAC) ---------- */
function sign(obj) {
  const p = Buffer.from(JSON.stringify(obj)).toString('base64url');
  return p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
}
function verify(token) {
  try {
    const [p, s] = String(token).split('.');
    const exp = crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
    if (s !== exp) return null;
    return JSON.parse(Buffer.from(p, 'base64url').toString());
  } catch { return null; }
}
function authMerchant(req) {
  const v = verify((req.headers.authorization || '').replace(/^Bearer /, ''));
  if (!v || v.role !== 'merchant') return null;
  return store.getMerchant(v.merchantId);
}
function activePlan(merchant) {
  const sub = store.activeSubscription(merchant.id);
  return sub ? PLANS[sub.plan] : PLANS.gratuit;
}

/* ---------- cache 24 h des recherches + quota anonyme ---------- */
const searchCache = new Map();
const CACHE_MS = 24 * 60 * 60 * 1000;
const quotas = new Map(); // deviceId -> { date, n }

function quotaOk(deviceId) {
  const today = new Date().toISOString().slice(0, 10);
  const q = quotas.get(deviceId);
  if (!q || q.date !== today) { quotas.set(deviceId, { date: today, n: 1 }); return { ok: true, left: 9 }; }
  if (q.n >= PLANS.gratuit.searchPerDay) return { ok: false, left: 0 };
  q.n++;
  return { ok: true, left: PLANS.gratuit.searchPerDay - q.n };
}

/* ---------- routes utilitaires ---------- */
app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

app.get('/api/rate', async (req, res) => {
  try { res.json(await bcc.getRate()); }
  catch (e) { res.status(503).json({ error: e.message }); }
});

app.get('/api/plans', (req, res) => res.json({ plans: PLANS, tax: TAX }));

/* ---------- recherche de prix ---------- */
app.post('/api/search', async (req, res) => {
  const { article, unitCode = 'kg', quantity = 1, location = 'Kinshasa', deviceId = 'anon' } = req.body || {};
  if (!article || !String(article).trim()) return res.status(400).json({ error: 'Article requis' });
  const qty = Math.max(1, parseFloat(quantity) || 1);

  const q = quotaOk(deviceId);
  if (!q.ok) return res.status(429).json({
    error: 'Limite du plan gratuit atteinte (10 recherches/jour).',
    upgrade: true,
  });

  const key = article.toLowerCase().trim() + '|' + unitCode + '|' + qty + '|' + location.toLowerCase();
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_MS) {
    return res.json({ ...cached.result, fromCache: true, searchesLeft: q.left });
  }

  try {
    const rate = await bcc.getRate();
    const offers = [
      ...store.findProducts(article, unitCode, location),   // commerçants (même lieu)
      ...store.findContributions(article, unitCode, location), // contributions (même lieu)
      ...wfp.search(article, unitCode, location),              // PAM/WFP (même ville ou estimation)
    ];
    const result = pricing.buildResult({ article, unitCode, quantity: qty, location, offers, rate });
    searchCache.set(key, { ts: Date.now(), result });
    res.json({ ...result, searchesLeft: q.left });
  } catch (e) {
    res.status(500).json({ error: 'Recherche échouée : ' + e.message });
  }
});

/* ---------- contributions de prix (utilisateurs) ---------- */
app.post('/api/contribute', (req, res) => {
  const { article, unitCode = 'kg', location = 'Kinshasa', priceCdf, contributor, note } = req.body || {};
  if (!article || !priceCdf || priceCdf <= 0) return res.status(400).json({ error: 'Article et prix requis' });
  const c = store.addContribution({ article, unitCode, location, priceCdf: parseFloat(priceCdf), contributor, note });
  res.json({ ok: true, contribution: { ...c }, message: 'Merci ! Votre prix sera affiché avec le badge « Contribution utilisateur ».' });
});

/* ---------- commerçants ---------- */
app.post('/api/auth/register', async (req, res) => {
  const { nom, postnom, prenom, telephone, shopType, shopName, address, password } = req.body || {};
  if (!nom || !postnom || !prenom || !telephone || !shopType || !address || !password || password.length < 6) {
    return res.status(400).json({ error: 'Champs requis : nom, postnom, prénom, téléphone, type de boutique, adresse, mot de passe (6+ caractères)' });
  }
  if (store.findMerchantByPhone(telephone)) return res.status(409).json({ error: 'Un compte existe déjà avec ce téléphone' });
  const passwordHash = await bcrypt.hash(password, 10);
  const m = store.createMerchant({ nom, postnom, prenom, telephone, shopType, shopName, address, passwordHash });
  res.json({ ok: true, token: sign({ role: 'merchant', merchantId: m.id }), merchant: { id: m.id, shopName: m.shopName } });
});

app.post('/api/auth/login', async (req, res) => {
  const { telephone, password } = req.body || {};
  const m = store.findMerchantByPhone(telephone);
  if (!m || !(await bcrypt.compare(password, m.passwordHash))) {
    return res.status(401).json({ error: 'Téléphone ou mot de passe incorrect' });
  }
  res.json({ ok: true, token: sign({ role: 'merchant', merchantId: m.id }), merchant: { id: m.id, shopName: m.shopName } });
});

app.get('/api/merchants', (req, res) => {
  const list = require('./store') && store.getMerchant ? null : null;
  // vitrine publique : boutiques dont le commerçant a un abonnement actif avec vitrine
  const { PLANS } = require('./plans');
  const all = require('fs');
  // simple lecture via store interne
  res.json({ merchants: publicMerchants() });
});

function publicMerchants() {
  // exposé aussi pour /api/merchants
  const out = [];
  for (const m of listMerchants()) {
    const sub = store.activeSubscription(m.id);
    const plan = sub ? PLANS[sub.plan] : PLANS.gratuit;
    if (!plan.vitrine) continue;
    out.push({
      id: m.id, shopName: m.shopName, shopType: m.shopType, address: m.address,
      plan: plan.code, verified: !!plan.verified, priority: !!plan.priority,
    });
  }
  return out.sort((a, b) => (b.priority ? 1 : 0) - (a.priority ? 1 : 0));
}
function listMerchants() { return rawMerchants(); }
function rawMerchants() { return require('./store').__raw ? require('./store').__raw().merchants : []; }

app.get('/api/merchants/:id/products', (req, res) => {
  const m = store.getMerchant(parseInt(req.params.id, 10));
  if (!m) return res.status(404).json({ error: 'Boutique inconnue' });
  res.json({ products: store.productsByMerchant(m.id) });
});

app.post('/api/products', (req, res) => {
  const m = authMerchant(req);
  if (!m) return res.status(401).json({ error: 'Connexion commerçant requise' });
  const plan = activePlan(m);
  if (!plan.sell) {
    return res.status(403).json({ error: 'Pour vendre, un abonnement Premium (7,5 USD/mois) ou VIP (20 USD/mois) est requis.', upgrade: true });
  }
  if (store.countProducts(m.id) >= plan.maxProducts) {
    return res.status(403).json({ error: 'Limite de produits atteinte pour le plan ' + plan.label + (plan.maxProducts === 50 ? ' (50 produits). Passez en VIP pour un nombre illimité.' : '.') });
  }
  const { name, category = 'autres', unitCode = 'unite', priceCdf, note, location } = req.body || {};
  if (!name || !priceCdf || priceCdf <= 0) return res.status(400).json({ error: 'Nom et prix requis' });
  const p = store.createProduct({ merchantId: m.id, name, category, unitCode, priceCdf: parseFloat(priceCdf), note, location });
  res.json({ ok: true, product: p });
});

/* ---------- commandes (clients : sans inscription) ---------- */
app.post('/api/orders', (req, res) => {
  const { productId, quantity = 1, client = {}, delivery = true } = req.body || {};
  const product = rawProducts().find(p => p.id === productId && p.active);
  if (!product) return res.status(404).json({ error: 'Produit inconnu' });
  const { nom, postnom, prenom, adresse, telephone } = client;
  if (!nom || !postnom || !prenom) return res.status(400).json({ error: 'Nom, postnom et prénom requis' });
  if (delivery && !adresse) return res.status(400).json({ error: 'Adresse requise pour une livraison' });
  const order = store.createOrder({ productId, merchantId: product.merchantId, quantity, client: { nom, postnom, prenom, adresse, telephone }, delivery });
  res.json({ ok: true, orderId: order.id, message: 'Commande transmise au commerçant. Il vous contactera au numéro fourni.' });
});

function rawProducts() { return require('./store').__raw().products; }

app.get('/api/my/orders', (req, res) => {
  const m = authMerchant(req);
  if (!m) return res.status(401).json({ error: 'Connexion commerçant requise' });
  res.json({ orders: store.ordersByMerchant(m.id) });
});

app.post('/api/orders/:id/sold', (req, res) => {
  const m = authMerchant(req);
  if (!m) return res.status(401).json({ error: 'Connexion commerçant requise' });
  const id = parseInt(req.params.id, 10);
  const order = rawOrders().find(o => o.id === id && o.merchantId === m.id);
  if (!order) return res.status(404).json({ error: 'Commande inconnue' });
  const amountUsd = parseFloat((req.body || {}).amountUsd);
  if (!isFinite(amountUsd) || amountUsd <= 0) return res.status(400).json({ error: 'Montant de la vente en USD requis' });
  const r = store.markSold(id, amountUsd);
  res.json({ ok: true, order: r.order, salesTotalUsd: r.merchant.salesTotalUsd, feesTotalUsd: r.merchant.feesTotalUsd });
});

function rawOrders() { return require('./store').__raw().orders; }

/* ---------- abonnements ---------- */
app.post('/api/subscription', (req, res) => {
  const m = authMerchant(req);
  if (!m) return res.status(401).json({ error: 'Connexion commerçant requise' });
  const { plan, transactionCode } = req.body || {};
  if (!PLANS[plan] || plan === 'gratuit') return res.status(400).json({ error: 'Plan invalide (economique, premium ou vip)' });
  if (!transactionCode) return res.status(400).json({ error: 'Code de transaction Mobile Money requis (M-Pesa, Orange Money, Airtel Money ou Wave)' });
  const s = store.addSubscription({ merchantId: m.id, plan, transactionCode });
  if (ALLOW_AUTO_SUB) { store.activateSubscription(s.id); return res.json({ ok: true, subscription: s, autoActivated: true }); }
  res.json({ ok: true, subscription: s, message: 'Paiement enregistré. Votre abonnement sera activé après vérification du code de transaction.' });
});

app.get('/api/my/subscription', (req, res) => {
  const m = authMerchant(req);
  if (!m) return res.status(401).json({ error: 'Connexion commerçant requise' });
  const sub = store.activeSubscription(m.id);
  res.json({ subscription: sub, plan: sub ? PLANS[sub.plan] : PLANS.gratuit });
});

app.post('/api/admin/subscriptions/:id/activate', (req, res) => {
  if (!ADMIN_TOKEN || req.headers['x-admin-token'] !== ADMIN_TOKEN) {
    return res.status(403).json({ error: 'Jeton administrateur invalide' });
  }
  const s = store.activateSubscription(parseInt(req.params.id, 10));
  if (!s) return res.status(404).json({ error: 'Abonnement inconnu' });
  res.json({ ok: true, subscription: s });
});

/* ---------- SPA ---------- */
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Endpoint inconnu' });
  res.sendFile(path.join(__dirname, '..', 'client', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('JustePrix prêt sur http://localhost:' + PORT));
