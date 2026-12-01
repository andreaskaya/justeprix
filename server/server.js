/* JustePrix — serveur API + hébergement du frontend PWA (mobile ET desktop).
 * Node.js >= 18. Démarrage : npm install && npm start
 * RÈGLE ABSOLUE : aucun prix n'est inventé ; aucune clé API dans le client. */

const fs = require('fs');
const path = require('path');

/* Petit chargeur .env sans dépendance externe. */
(function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
})();

const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const store = require('./store');
const pricing = require('./pricing');
const bcc = require('./bcc');
const wfp = require('./wfp');
const websearch = require('./websearch');
const mobilemoney = require('./mobilemoney');
const { PLANS, TAX } = require('./plans');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.use(express.static(path.join(__dirname, '..', 'client')));

const SECRET = process.env.SECRET || 'justeprix-dev-secret';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const ALLOW_AUTO_SUB = process.env.ALLOW_AUTO_SUB === '1';
const ADMIN_WHATSAPP = (process.env.ADMIN_WHATSAPP || '').replace(/[^0-9]/g, '');
const ADMIN_MOMO_NUMBER = process.env.ADMIN_MOMO_NUMBER || '';
const MM_WEBHOOK_SECRET = process.env.MM_WEBHOOK_SECRET || '';

/* ---------- sessions commerçants (token signé HMAC) ---------- */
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
  return sub ? PLANS[sub.plan] : PLANS.basique;
}

/* ---------- cache 24 h + quotas par plan ---------- */
const searchCache = new Map();
const CACHE_MS = 24 * 60 * 60 * 1000;
const quotas = new Map();

function quotaOk(id, limit) {
  if (limit === Infinity) return { ok: true, left: null };
  const today = new Date().toISOString().slice(0, 10);
  const q = quotas.get(id);
  if (!q || q.date !== today) { quotas.set(id, { date: today, n: 1 }); return { ok: true, left: limit - 1 }; }
  if (q.n >= limit) return { ok: false, left: 0 };
  q.n++;
  return { ok: true, left: limit - q.n };
}

/* ---------- routes ---------- */
app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString(), webSearch: websearch.enabled(), mobileMoney: mobilemoney.gatewayConfigured() }));

app.get('/api/config', (req, res) => res.json({ adminWhatsapp: ADMIN_WHATSAPP || null, adminMomo: ADMIN_MOMO_NUMBER || null }));

app.get('/api/rate', async (req, res) => {
  try { res.json(await bcc.getRate()); }
  catch (e) { res.status(503).json({ error: e.message }); }
});

app.get('/api/plans', (req, res) => res.json({ plans: PLANS, tax: TAX, operators: mobilemoney.OPERATORS }));

const CATEGORIES = [
  'alimentation', 'mode (vêtements, chaussures, sacs à main)', 'hygiène et beauté',
  'électronique (TV, téléphones, accessoires)', 'construction', 'énergie',
  'transport (moto, vélo, pièces)', 'logement (location, meubles)', 'santé', 'autres',
];
app.get('/api/categories', (req, res) => res.json({ categories: CATEGORIES }));

/* ---------- recherche de prix ----------
 * Ordre : commerçants + contributions + WFP (local, gratuit) ;
 * puis, si le plan le permet, recherche web + extraction IA (payant). */
app.post('/api/search', async (req, res) => {
  const { article, unitCode = 'kg', quantity = 1, location = 'Kinshasa', deviceId = 'anon' } = req.body || {};
  if (!article || !String(article).trim()) return res.status(400).json({ error: 'Article requis' });
  const qty = Math.max(1, parseFloat(quantity) || 1);

  const merchant = authMerchant(req);
  const plan = merchant ? activePlan(merchant) : PLANS.basique;
  const quotaId = merchant ? 'm' + merchant.id : ('d:' + deviceId);
  const q = quotaOk(quotaId, plan.searchPerDay);
  if (!q.ok) {
    return res.status(429).json({
      error: 'Limite du plan ' + plan.label + ' atteinte (' + plan.searchPerDay + ' recherches/jour). Passez à un abonnement payant.',
      upgrade: true, plan: plan.code,
    });
  }

  const key = article.toLowerCase().trim() + '|' + unitCode + '|' + qty + '|' + location.toLowerCase() + '|' + (plan.webSearch ? 'w' : 'l');
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_MS) {
    return res.json({ ...cached.result, fromCache: true, searchesLeft: q.left });
  }

  try {
    const rate = await bcc.getRate();
    const offers = [
      ...store.findProducts(article, unitCode, location),
      ...store.findContributions(article, unitCode, location),
      ...wfp.search(article, unitCode, location),
    ];
    let result = pricing.buildResult({ article, unitCode, quantity: qty, location, offers, rate });
    let web = 'off'; /* off | unavailable | used | no_result | error */

    /* Recherche web + IA si aucune donnée locale et si le plan la permet. */
    if (result.status !== 'trouve' && plan.webSearch) {
      if (websearch.enabled()) {
        try {
          const webOffers = await websearch.searchWeb({ article, unitCode, quantity: qty, location, rate });
          web = webOffers.length ? 'used' : 'no_result';
          if (webOffers.length) {
            const all = [...offers, ...webOffers];
            result = pricing.buildResult({ article, unitCode, quantity: qty, location, offers: all, rate });
            result.notes.push('Recherche web + extraction IA utilisée (résultats en ligne datés du jour de consultation).');
          }
        } catch (e) {
          web = 'error';
          result.notes.push('Recherche web indisponible : ' + e.message);
        }
      } else {
        web = 'unavailable';
        result.notes.push('Recherche web non configurée (SERPER_API_KEY / clé IA manquantes). Seules les sources locales sont utilisées.');
      }
    }

    result.web = web;
    searchCache.set(key, { ts: Date.now(), result });
    res.json({ ...result, searchesLeft: q.left });
  } catch (e) {
    res.status(500).json({ error: 'Recherche échouée : ' + e.message });
  }
});

app.post('/api/contribute', (req, res) => {
  const { article, unitCode = 'kg', location = 'Kinshasa', priceCdf, contributor, note } = req.body || {};
  if (!article || !priceCdf || priceCdf <= 0) return res.status(400).json({ error: 'Article et prix requis' });
  const c = store.addContribution({ article, unitCode, location, priceCdf: parseFloat(priceCdf), contributor, note });
  res.json({ ok: true, contribution: c, message: 'Merci ! Votre prix sera affiché avec le badge « Contribution utilisateur ».' });
});

/* ---------- commerçants ---------- */
function cleanPhone(p) { return String(p || '').replace(/[^0-9]/g, ''); }

app.post('/api/auth/register', async (req, res) => {
  const { nom, postnom, prenom, telephone, whatsapp, shopType, shopName, address, password } = req.body || {};
  if (!nom || !postnom || !prenom || !telephone || !shopType || !address || !password || password.length < 6) {
    return res.status(400).json({ error: 'Champs requis : nom, postnom, prénom, téléphone, type de boutique, adresse, mot de passe (6+ caractères)' });
  }
  const tel = cleanPhone(telephone);
  if (tel.length < 8) return res.status(400).json({ error: 'Numéro de téléphone invalide' });
  const wa = cleanPhone(whatsapp) || tel;
  if (wa.length < 8) return res.status(400).json({ error: 'Numéro WhatsApp invalide' });
  if (store.findMerchantByPhone(tel)) return res.status(409).json({ error: 'Un compte existe déjà avec ce téléphone' });
  const passwordHash = await bcrypt.hash(password, 10);
  const m = store.createMerchant({ nom, postnom, prenom, telephone: tel, whatsapp: wa, shopType, shopName, address, passwordHash });
  res.json({ ok: true, token: sign({ role: 'merchant', merchantId: m.id }), merchant: { id: m.id, shopName: m.shopName, whatsapp: m.whatsapp } });
});

app.post('/api/auth/login', async (req, res) => {
  const { telephone, password } = req.body || {};
  const m = store.findMerchantByPhone(cleanPhone(telephone));
  if (!m || !(await bcrypt.compare(password, m.passwordHash))) {
    return res.status(401).json({ error: 'Téléphone ou mot de passe incorrect' });
  }
  res.json({ ok: true, token: sign({ role: 'merchant', merchantId: m.id }), merchant: { id: m.id, shopName: m.shopName, whatsapp: m.whatsapp } });
});

app.get('/api/merchants', (req, res) => {
  const out = [];
  for (const m of store.__raw().merchants) {
    const sub = store.activeSubscription(m.id);
    const plan = sub ? PLANS[sub.plan] : PLANS.basique;
    if (!plan.vitrine) continue;
    out.push({
      id: m.id, shopName: m.shopName, shopType: m.shopType, address: m.address,
      whatsapp: m.whatsapp,
      plan: plan.code, verified: !!plan.verified,
    });
  }
  out.sort((a, b) => (b.plan === 'vip' ? 1 : 0) - (a.plan === 'vip' ? 1 : 0));
  res.json({ merchants: out });
});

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
    return res.status(403).json({ error: 'Un abonnement payant est requis pour vendre.', upgrade: true });
  }
  if (store.countProducts(m.id) >= plan.maxProducts) {
    return res.status(403).json({
      error: 'Limite du plan ' + plan.label + ' atteinte (' + plan.maxProducts + ' article(s)). ' +
        (plan.code === 'basique' ? 'Le plan Basique (gratuit) permet 2 articles. Passez en Économique, Premium ou VIP pour en publier davantage.' : 'Passez à un plan supérieur pour publier davantage d\u2019articles.'),
      upgrade: true,
    });
  }
  const { name, category = 'autres', unitCode = 'unite', priceCdf, note, location, imageUrl } = req.body || {};
  if (!name || !priceCdf || priceCdf <= 0) return res.status(400).json({ error: 'Nom et prix requis' });
  let img = String(imageUrl || '').trim();
  if (img && !/^https:\/\//i.test(img)) {
    return res.status(400).json({ error: 'L\u2019image doit être un lien https:// valide (photo du produit ou image publique du web).' });
  }
  if (img.length > 500) img = '';
  const p = store.createProduct({ merchantId: m.id, name, category, unitCode, priceCdf: parseFloat(priceCdf), note, location, imageUrl: img });
  res.json({ ok: true, product: p });
});

/* ---------- commandes (clients sans inscription) ---------- */
app.post('/api/orders', (req, res) => {
  const { productId, quantity = 1, client = {}, delivery = true } = req.body || {};
  const product = store.__raw().products.find(p => p.id === productId && p.active);
  if (!product) return res.status(404).json({ error: 'Produit inconnu' });
  const { nom, postnom, prenom, adresse, telephone } = client;
  if (!nom || !postnom || !prenom) return res.status(400).json({ error: 'Nom, postnom et prénom requis' });
  if (delivery && !adresse) return res.status(400).json({ error: 'Adresse requise pour une livraison' });
  const order = store.createOrder({ productId, merchantId: product.merchantId, quantity, client: { nom, postnom, prenom, adresse, telephone }, delivery });
  res.json({ ok: true, orderId: order.id, message: 'Commande transmise au commerçant. Il vous contactera au numéro fourni.' });
});

app.get('/api/my/orders', (req, res) => {
  const m = authMerchant(req);
  if (!m) return res.status(401).json({ error: 'Connexion commerçant requise' });
  res.json({
    orders: store.ordersByMerchant(m.id),
    salesTotalUsd: m.salesTotalUsd, feesTotalUsd: m.feesTotalUsd,
  });
});

app.post('/api/orders/:id/sold', (req, res) => {
  const m = authMerchant(req);
  if (!m) return res.status(401).json({ error: 'Connexion commerçant requise' });
  const id = parseInt(req.params.id, 10);
  const order = store.__raw().orders.find(o => o.id === id && o.merchantId === m.id);
  if (!order) return res.status(404).json({ error: 'Commande inconnue' });
  const amountUsd = parseFloat((req.body || {}).amountUsd);
  if (!isFinite(amountUsd) || amountUsd <= 0) return res.status(400).json({ error: 'Montant de la vente en USD requis' });
  const r = store.markSold(id, amountUsd);
  res.json({ ok: true, order: r.order, salesTotalUsd: r.merchant.salesTotalUsd, feesTotalUsd: r.merchant.feesTotalUsd });
});

/* ---------- chat intégré ---------- */
app.post('/api/messages', (req, res) => {
  const { merchantId, productId, sender = {}, text } = req.body || {};
  if (!merchantId || !store.getMerchant(parseInt(merchantId, 10))) return res.status(404).json({ error: 'Boutique inconnue' });
  if (!text || !String(text).trim() || String(text).length > 1000) return res.status(400).json({ error: 'Message requis (1000 caractères max)' });
  if (!sender.nom || !sender.prenom) return res.status(400).json({ error: 'Nom et prénom requis pour discuter avec le vendeur' });
  const msg = store.addMessage({ merchantId: parseInt(merchantId, 10), productId: productId || null, sender, text: String(text).trim() });
  res.json({ ok: true, message: 'Message envoyé au vendeur. Il vous répondra sur WhatsApp ou dans l\u2019app.' });
});

app.get('/api/my/messages', (req, res) => {
  const m = authMerchant(req);
  if (!m) return res.status(401).json({ error: 'Connexion commerçant requise' });
  res.json({ messages: store.messagesByMerchant(m.id) });
});

/* ---------- abonnements — paiement Mobile Money ----------
 * Plan Basique : gratuit (2 articles, 5 recherches/jour, sans recherche web).
 * Plans payants : Économique (2,2 USD), Premium (7,5 USD), VIP (20 USD). */

/* Étape 1 : initier le paiement. */
app.post('/api/payment/init', async (req, res) => {
  const m = authMerchant(req);
  if (!m) return res.status(401).json({ error: 'Connexion commerçant requise' });
  const { plan, phone } = req.body || {};
  const P = PLANS[plan];
  if (!P || P.priceUsd <= 0) return res.status(400).json({ error: 'Plan invalide (economique, premium ou vip)' });
  const rate = await bcc.getRate();
  const amountCdf = Math.round(P.priceUsd * rate.value);

  if (mobilemoney.gatewayConfigured()) {
    const reference = 'JP-' + m.id + '-' + Date.now();
    try {
      const pay = await mobilemoney.initPayment({
        reference, amountCdf,
        phone: cleanPhone(phone) || m.telephone,
        description: 'JustePrix — abonnement ' + P.label + ' (1 mois)',
      });
      const s = store.addSubscription({ merchantId: m.id, plan, transactionCode: 'GW-' + pay.paymentId });
      return res.json({ ok: true, mode: 'gateway', checkoutUrl: pay.checkoutUrl, amountCdf, amountUsd: P.priceUsd, reference, subscriptionId: s.id, subscription: s });
    } catch (e) {
      if (!ADMIN_MOMO_NUMBER) return res.status(502).json({ error: 'Passerelle Mobile Money indisponible (' + e.message + '). Paiement manuel non configuré non plus.' });
      /* repli manuel si la passerelle échoue */
    }
  }

  if (!ADMIN_MOMO_NUMBER) return res.status(501).json({ error: 'Paiement Mobile Money non configuré. Définissez MM_GATEWAY_* (agrégateur) ou ADMIN_MOMO_NUMBER (paiement manuel).' });
  res.json({
    ok: true, mode: 'manual', plan: P.code, amountUsd: P.priceUsd, amountCdf,
    number: ADMIN_MOMO_NUMBER, operators: mobilemoney.OPERATORS,
    rate: { value: rate.value, date: rate.date, source: rate.source },
    message: 'Payez ' + P.priceUsd + ' USD (soit ' + amountCdf + ' CDF) par Mobile Money au numéro ci-dessus, puis saisissez le code de la transaction dans « Activer mon abonnement ».',
  });
});

/* Étape 2 (mode manuel) : enregistrement du code de transaction. */
app.post('/api/subscription', (req, res) => {
  const m = authMerchant(req);
  if (!m) return res.status(401).json({ error: 'Connexion commerçant requise' });
  const { plan, transactionCode } = req.body || {};
  if (!PLANS[plan] || plan === 'basique') return res.status(400).json({ error: 'Plan invalide (economique, premium ou vip)' });
  if (!transactionCode || String(transactionCode).trim().length < 4) return res.status(400).json({ error: 'Code de transaction Mobile Money requis (M-Pesa, Orange Money, Airtel Money ou Afrimoney)' });
  const s = store.addSubscription({ merchantId: m.id, plan, transactionCode: String(transactionCode).trim() });
  if (ALLOW_AUTO_SUB) { store.activateSubscription(s.id); return res.json({ ok: true, subscription: s, autoActivated: true }); }
  res.json({ ok: true, subscription: s, message: 'Paiement enregistré. Activation après vérification du code de transaction.' });
});

/* Webhook agrégateur (mode passerelle) : active l'abonnement après paiement réussi. */
app.post('/api/payment/webhook', (req, res) => {
  if (MM_WEBHOOK_SECRET && req.headers['x-webhook-secret'] !== MM_WEBHOOK_SECRET) {
    return res.status(403).json({ error: 'Secret webhook invalide' });
  }
  const body = req.body || {};
  const reference = body.reference || body.transaction_id || body.payment_id || (body.data && (body.data.reference || body.data.payment_id));
  const status = String(body.status || (body.data && body.data.status) || '').toLowerCase();
  if (!reference) return res.status(400).json({ error: 'Référence manquante' });
  const code = 'GW-' + String(reference);
  const sub = store.__raw().subscriptions.find(s => s.transactionCode === code);
  if (!sub) return res.status(404).json({ error: 'Abonnement inconnu' });
  if (['success', 'succeeded', 'completed', 'accepted', 'accepte', 'paye', 'paid'].includes(status)) {
    store.activateSubscription(sub.id);
    return res.json({ ok: true, activated: true });
  }
  res.json({ ok: true, activated: false, status });
});

app.get('/api/my/subscription', (req, res) => {
  const m = authMerchant(req);
  if (!m) return res.status(401).json({ error: 'Connexion commerçant requise' });
  const sub = store.activeSubscription(m.id);
  res.json({ subscription: sub, plan: sub ? PLANS[sub.plan] : PLANS.basique });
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
