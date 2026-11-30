/* JustePrix — stockage JSON simple (dev / petit usage).
 * En production, remplacer ce module par Supabase/PostgreSQL sans changer
 * le reste du code (les fonctions exposées servent d'interface). */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

function blank() {
  return { merchants: [], products: [], orders: [], contributions: [], subscriptions: [], messages: [] };
}
function load() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch { return blank(); }
}
let db = load();

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1));
}

function nextId(arr) { return arr.reduce((m, x) => Math.max(m, x.id || 0), 0) + 1; }

/* ---------- commerçants ---------- */
function createMerchant({ nom, postnom, prenom, telephone, whatsapp, shopType, shopName, address, passwordHash }) {
  const m = {
    id: nextId(db.merchants), nom, postnom, prenom, telephone,
    whatsapp: whatsapp || telephone,
    shopType, shopName: shopName || (prenom + ' ' + nom), address, passwordHash,
    createdAt: new Date().toISOString(),
    salesTotalUsd: 0, feesTotalUsd: 0,
  };
  db.merchants.push(m); save(); return m;
}
function getMerchant(id) { return db.merchants.find(m => m.id === id) || null; }
function findMerchantByPhone(tel) { return db.merchants.find(m => m.telephone === tel) || null; }

/* ---------- abonnements ---------- */
function addSubscription({ merchantId, plan, transactionCode }) {
  const s = {
    id: nextId(db.subscriptions), merchantId, plan, transactionCode,
    status: 'pending', createdAt: new Date().toISOString(), activeUntil: null,
  };
  db.subscriptions.push(s); save(); return s;
}
function activateSubscription(id) {
  const s = db.subscriptions.find(x => x.id === id);
  if (!s) return null;
  s.status = 'active';
  s.activeUntil = new Date(Date.now() + 31 * 24 * 3600 * 1000).toISOString();
  save(); return s;
}
function activeSubscription(merchantId) {
  const list = db.subscriptions
    .filter(s => s.merchantId === merchantId && s.status === 'active' && s.activeUntil && new Date(s.activeUntil) > new Date())
    .sort((a, b) => new Date(b.activeUntil) - new Date(a.activeUntil));
  return list[0] || null;
}

/* ---------- produits ---------- */
/* imageUrl : lien d'une photo du produit (photo du vendeur, image libre de droits
 * ou image publique du produit sur le web). Optionnel. */
function createProduct({ merchantId, name, category, unitCode, priceCdf, note, location, imageUrl }) {
  const p = {
    id: nextId(db.products), merchantId, name, category,
    unitCode, priceCdf, note: note || '', location: location || 'Kinshasa',
    imageUrl: imageUrl || '',
    createdAt: new Date().toISOString(), active: true,
  };
  db.products.push(p); save(); return p;
}
function productsByMerchant(merchantId) { return db.products.filter(p => p.merchantId === merchantId); }
function countProducts(merchantId) { return productsByMerchant(merchantId).length; }

function findProducts(article, unitCode, location) {
  const words = String(article).toLowerCase().split(/\s+/).filter(w => w.length > 2);
  const out = [];
  for (const p of db.products) {
    if (!p.active) continue;
    if (location && p.location && p.location.toLowerCase() !== String(location).toLowerCase()) continue;
    const name = p.name.toLowerCase();
    const hit = words.some(w => name.includes(w)) || (name.length > 2 && String(article).toLowerCase().includes(name));
    if (!hit) continue;
    const m = getMerchant(p.merchantId);
    if (!m) continue;
    out.push({
      kind: 'commercant',
      valueCdf: p.priceCdf, unitCode: p.unitCode, quantity: 1,
      date: p.createdAt, market: p.location, sameLocation: true,
      source: { name: 'Commerçant : ' + (m.shopName || m.prenom + ' ' + m.nom), url: '/shop/' + m.id, date: p.createdAt },
    });
  }
  return out;
}

/* ---------- contributions ---------- */
function addContribution({ article, unitCode, location, priceCdf, contributor, note }) {
  const c = {
    id: nextId(db.contributions), article, unitCode, location,
    priceCdf, contributor: contributor || 'anonyme', note: note || '',
    createdAt: new Date().toISOString(),
  };
  db.contributions.push(c); save(); return c;
}
function findContributions(article, unitCode, location) {
  return db.contributions
    .filter(c => c.location.toLowerCase() === String(location).toLowerCase())
    .filter(c => {
      const words = String(article).toLowerCase().split(/\s+/).filter(w => w.length > 2);
      return words.some(w => c.article.toLowerCase().includes(w));
    })
    .map(c => ({
      kind: 'utilisateur',
      valueCdf: c.priceCdf, unitCode: c.unitCode, quantity: 1,
      date: c.createdAt, market: c.location, sameLocation: true,
      source: { name: 'Contribution utilisateur (' + c.contributor + ')', url: '/contributions', date: c.createdAt },
    }));
}

/* ---------- commandes et taxe plateforme ---------- */
/* Taxe : dès que les ventes cumulées du vendeur atteignent 15 USD,
 * chaque vente est taxée à 2 %, plafonnée à 2 USD par vente. */
function createOrder({ productId, merchantId, quantity, client, delivery }) {
  const o = {
    id: nextId(db.orders), productId, merchantId, quantity,
    client, delivery: !!delivery,
    status: 'nouvelle', createdAt: new Date().toISOString(),
    amountUsd: null, feeUsd: null,
  };
  db.orders.push(o); save(); return o;
}
function ordersByMerchant(merchantId) { return db.orders.filter(o => o.merchantId === merchantId); }

function markSold(orderId, amountUsd) {
  const { TAX } = require('./plans');
  const o = db.orders.find(x => x.id === orderId);
  if (!o) return null;
  o.status = 'vendu';
  o.amountUsd = amountUsd;
  o.feeUsd = 0;
  const m = getMerchant(o.merchantId);
  if (m) {
    m.salesTotalUsd += amountUsd;
    if (m.salesTotalUsd >= TAX.thresholdUsd) {
      o.feeUsd = Math.min(amountUsd * TAX.rate, TAX.capUsd);
      m.feesTotalUsd += o.feeUsd;
      o.feeNote = 'Taxe plateforme : 2 % de ' + amountUsd.toFixed(2) + ' USD = ' + o.feeUsd.toFixed(2) + ' USD (plafond 2 USD/vente).';
    } else {
      o.feeNote = 'Aucune taxe : ventes cumulées (' + m.salesTotalUsd.toFixed(2) + ' USD) < seuil de ' + TAX.thresholdUsd + ' USD.';
    }
  }
  save();
  return { order: o, merchant: m };
}

/* ---------- messages (chat intégré, sans inscription client) ---------- */
function addMessage({ merchantId, productId, sender, text }) {
  const msg = {
    id: nextId(db.messages), merchantId, productId: productId || null,
    sender: { nom: sender.nom || '', postnom: sender.postnom || '', prenom: sender.prenom || '', telephone: sender.telephone || '' },
    text, read: false,
    createdAt: new Date().toISOString(),
  };
  db.messages.push(msg); save(); return msg;
}
function messagesByMerchant(merchantId) { return db.messages.filter(x => x.merchantId === merchantId); }

/* Accès brut (usage interne serveur) */
function __raw() { return db; }

module.exports = {
  createMerchant, getMerchant, findMerchantByPhone,
  addSubscription, activateSubscription, activeSubscription,
  createProduct, productsByMerchant, countProducts, findProducts,
  addContribution, findContributions,
  createOrder, ordersByMerchant, markSold,
  addMessage, messagesByMerchant,
  __raw,
};
