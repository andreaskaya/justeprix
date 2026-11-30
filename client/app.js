/* JustePrix — application (vanilla JS, aucune dépendance). Design premium. */

const $ = (id) => document.getElementById(id);

let deviceId = localStorage.getItem('deviceId');
if (!deviceId) {
  deviceId = 'dev-' + Math.random().toString(36).slice(2, 10);
  localStorage.setItem('deviceId', deviceId);
}

/* ---------- utilitaires ---------- */
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function fmtCdf(v) { return Math.round(v).toLocaleString('fr-FR') + ' FC'; }
function fmtUsd(v) { return '$' + v.toFixed(2); }

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Erreur ' + res.status), { data });
  return data;
}

function token() { return localStorage.getItem('merchantToken'); }
function authHeaders() { return token() ? { Authorization: 'Bearer ' + token() } : {}; }

/* ---------- navigation ---------- */
function showTab(name) {
  document.querySelectorAll('nav.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('main section').forEach(s => s.hidden = (s.id !== 'tab-' + name));
  if (name === 'list') renderList();
  if (name === 'history') renderHistory();
  if (name === 'shops') loadShops();
  if (name === 'merchant') checkMerchantSession();
  if (name === 'settings') loadPlans();
  window.scrollTo(0, 0);
}

function toggleLang() { setLang((localStorage.getItem('lang') || 'fr') === 'fr' ? 'ln' : 'fr'); }
function setLang(lang) {
  localStorage.setItem('lang', lang);
  $('langBtn').textContent = lang === 'fr' ? 'LN' : 'FR';
  $('searchBtn').textContent = t('search');
  $('t_list').textContent = t('list');
  $('t_hist').textContent = t('history');
}

function fillArticle(a) { $('q').value = a; doSearch(); }

/* ---------- recherche ---------- */
async function doSearch() {
  const article = $('q').value.trim();
  if (!article) return;
  const body = {
    article,
    quantity: parseFloat($('qty').value) || 1,
    unitCode: $('unit').value,
    location: $('place').value.trim() || 'Kinshasa',
    deviceId,
  };
  localStorage.setItem('place', body.location);
  $('result').innerHTML = '<div class="card"><p>⏳ ' + t('loading') + '</p></div>';
  $('searchBtn').disabled = true;
  let r = null;
  try {
    r = await api('/api/search', { method: 'POST', body: JSON.stringify(body) });
    renderResult(r, body);
    saveHistory(r, body);
  } catch (e) {
    if (e.data && e.data.upgrade) {
      $('result').innerHTML = '<div class="card"><div class="error">' + esc(e.message) + '</div><p class="muted">Les clients anonymes gardent 10 recherches/jour ; les commerçants avec un plan payant ont un accès illimité.</p></div>';
    } else {
      $('result').innerHTML = '<div class="card"><div class="error">' + esc(e.message) + '</div></div>';
    }
  } finally {
    $('searchBtn').disabled = false;
    if (r && typeof r.searchesLeft === 'number') showQuota(r.searchesLeft);
  }
}

function showQuota(left) {
  $('quotaInfo').textContent = left >= 0 ? ('Recherches restantes aujourd\u2019hui (plan gratuit) : ' + left) : '';
}

function renderResult(r, q) {
  if (r.status === 'pas_de_donnee') {
    $('result').innerHTML =
      '<div class="card"><div class="result-head"><span class="badge pas_de_donnee">' + t('noData') + '</span></div>' +
      '<p class="result-title">' + esc(q.article) + ' — ' + esc(q.location) + '</p>' +
      '<p class="muted">' + esc(r.message) + '</p>' +
      (r.notes && r.notes.length ? '<ul class="notes">' + r.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '') +
      '</div>';
    return;
  }
  const badge = r.status === 'trouve'
    ? '<span class="badge trouve">✔ ' + t('found') + '</span>'
    : '<span class="badge estimation">≈ ' + t('estimate') + '</span>';
  const stale = r.stale ? ' <span class="badge stale">⚠ ' + t('stale') + '</span>' : '';
  const kindBadge = k => k === 'commercant' ? ' <span class="badge commercant">Commerçant</span>'
    : k === 'utilisateur' ? ' <span class="badge utilisateur">Contribution</span>' : '';
  const listArg = JSON.stringify({ article: q.article, quantity: q.quantity, unitCode: q.unitCode, medianCdf: r.price.medianCdf, medianUsd: r.price.medianUsd });

  $('result').innerHTML =
    '<div class="card">' +
    '<div class="result-head">' + badge + stale + '</div>' +
    '<p class="result-title">' + esc(q.article) + ' — ' + esc(q.quantity) + ' ' + esc(unitLabel(q.unitCode)) + ' — ' + esc(q.location) + '</p>' +
    '<div class="price-grid">' +
      '<div class="cell"><small>' + t('min') + '</small><b>' + fmtCdf(r.price.minCdf) + '</b><span class="usd">' + fmtUsd(r.price.minUsd) + '</span></div>' +
      '<div class="cell hl"><small>' + t('median') + '</small><b>' + fmtCdf(r.price.medianCdf) + '</b><span class="usd">' + fmtUsd(r.price.medianUsd) + '</span></div>' +
      '<div class="cell"><small>' + t('max') + '</small><b>' + fmtCdf(r.price.maxCdf) + '</b><span class="usd">' + fmtUsd(r.price.maxUsd) + '</span></div>' +
    '</div>' +
    '<p class="meta-line">' + t('confidence') + ' : <b>' + esc(r.confidence) + '</b> — ' + t('rate') + ' : 1 USD = ' + r.rate.value.toLocaleString('fr-FR') + ' CDF (' + esc(r.rate.source) + (r.rate.date ? ', ' + r.rate.date : '') + ')</p>' +
    (r.notes && r.notes.length ? '<ul class="notes">' + r.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '') +
    '<h2 style="margin-top:.8rem">' + t('sources') + '</h2>' +
    '<ul class="sources">' + r.sources.map(s =>
      '<li>' + (s.url && s.url.startsWith('http') ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.name) + '</a>' : esc(s.name)) +
      ' — ' + esc(s.date || 'sans date') + kindBadge(s.kind) + '</li>').join('') + '</ul>' +
    '<button class="btn btn-gold" onclick="addToList(' + esc(listArg) + ')">➕ ' + t('list') + '</button>' +
    '</div>';
}

function unitLabel(code) {
  return { kg: 'kg', g: 'g', L: 'litre', ml: 'ml', sac25: 'sac de 25 kg', sac50: 'sac de 50 kg', sac: 'sac', gobelet: 'gobelet', sakombi: 'sakombi', tas: 'tas', unite: 'pièce', service: 'service' }[code] || code;
}

/* ---------- liste de courses ---------- */
function getList() { return JSON.parse(localStorage.getItem('shoppingList') || '[]'); }
function setList(l) { localStorage.setItem('shoppingList', JSON.stringify(l)); renderList(); }
function addToList(item) {
  const l = getList();
  const ex = l.find(x => x.article === item.article && x.unitCode === item.unitCode);
  if (ex) ex.quantity += item.quantity; else l.push(item);
  setList(l);
}
function renderList() {
  const l = getList();
  if (!l.length) { $('listItems').innerHTML = '<p class="muted">Liste vide. Ajoutez des articles depuis les résultats de recherche.</p>'; $('listTotal').textContent = ''; return; }
  let totCdf = 0, totUsd = 0;
  $('listItems').innerHTML = l.map((x, i) => {
    const c = x.medianCdf * x.quantity, u = x.medianUsd * x.quantity;
    totCdf += c; totUsd += u;
    return '<div class="list-item"><span>' + esc(x.article) + ' — ' + x.quantity + ' ' + unitLabel(x.unitCode) +
      '<br><small class="muted">' + fmtCdf(c) + ' (' + fmtUsd(u) + ')</small></span>' +
      '<button class="btn small btn-ghost" onclick="removeFromList(' + i + ')">✕</button></div>';
  }).join('');
  $('listTotal').textContent = t('total') + ' : ' + fmtCdf(totCdf) + ' (' + fmtUsd(totUsd) + ')';
}
function removeFromList(i) { const l = getList(); l.splice(i, 1); setList(l); }
function clearList() { setList([]); }

/* ---------- historique ---------- */
function getHistory() { return JSON.parse(localStorage.getItem('history') || '[]'); }
function saveHistory(r, q) {
  const h = getHistory();
  h.unshift({ at: new Date().toISOString(), article: q.article, unitCode: q.unitCode, location: q.location,
    status: r.status, medianCdf: r.price ? r.price.medianCdf : null, rate: r.rate ? r.rate.value : null });
  localStorage.setItem('history', JSON.stringify(h.slice(0, 100)));
}
function renderHistory() {
  const h = getHistory();
  if (!h.length) { $('histItems').innerHTML = '<p class="muted">Aucune recherche pour le moment.</p>'; return; }
  $('histItems').innerHTML = h.map(x =>
    '<div class="list-item"><span><b>' + esc(x.article) + '</b> — ' + esc(x.location) +
    '<br><small class="muted">' + new Date(x.at).toLocaleString('fr-FR') +
    (x.medianCdf ? ' — ' + fmtCdf(x.medianCdf) : ' — ' + esc(x.status)) + '</small></span>' +
    '<button class="btn small" onclick="refill(this.dataset.a)" data-a="' + esc(x.article) + '">↻</button></div>').join('');
}
function refill(article) { $('q').value = article; showTab('search'); doSearch(); }

/* ---------- contribution ---------- */
async function doContribute() {
  const body = {
    article: $('c_article').value.trim(),
    unitCode: $('c_unit').value,
    location: $('c_place').value.trim() || 'Kinshasa',
    priceCdf: parseFloat($('c_price').value),
    contributor: $('c_name').value.trim(),
  };
  if (!body.article || !body.priceCdf) { $('c_msg').innerHTML = '<div class="error">Article et prix requis.</div>'; return; }
  try {
    const r = await api('/api/contribute', { method: 'POST', body: JSON.stringify(body) });
    $('c_msg').innerHTML = '<div class="ok">' + esc(r.message) + '</div>';
  } catch (e) { $('c_msg').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

/* ---------- boutiques + WhatsApp + chat ---------- */
let currentShop = null;

function waLink(phone, text) {
  return 'https://wa.me/' + String(phone).replace(/[^0-9]/g, '') +
    '?text=' + encodeURIComponent(text || 'Bonjour, je vous contacte depuis l\u2019application JustePrix.');
}
function contactWa(phone, name) {
  window.open(waLink(phone, 'Bonjour ' + (name || '') + ', je vous contacte depuis JustePrix. Je souhaite des informations sur vos produits.'), '_blank');
}

function initials(name) {
  return String(name || 'JP').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

async function loadShops() {
  try {
    const r = await api('/api/merchants');
    currentShop = null;
    $('shopsList').innerHTML = r.merchants.length
      ? r.merchants.map(m => '<div class="shop-card">' +
        '<div class="shop-avatar">' + esc(initials(m.shopName)) + '</div>' +
        '<div class="shop-info"><b>' + esc(m.shopName) + '</b> ' + (m.verified ? '<span class="badge trouve">✔ Vérifié</span>' : '') +
        '<small>' + esc(m.shopType) + ' — ' + esc(m.address) + ' — plan ' + esc(m.plan) + '</small></div>' +
        '<div class="actions">' +
        '<button class="btn small btn-wa" onclick="contactWa(' + JSON.stringify(m.whatsapp) + ', ' + JSON.stringify(m.shopName) + ')">💬 WhatsApp</button>' +
        '<button class="btn small" onclick="openChat(' + m.id + ', ' + JSON.stringify(m.shopName) + ')">🔒 Chat</button>' +
        '<button class="btn small" onclick="loadShopProducts(' + m.id + ')">Produits</button>' +
        '</div></div>').join('')
      : '<p class="muted">Aucune boutique pour le moment.</p>';
  } catch (e) { $('shopsList').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

function openChat(merchantId, shopName) {
  $('shopsList').innerHTML =
    '<h2 style="color:var(--green-900)">💬 Discuter avec ' + esc(shopName) + '</h2>' +
    '<p class="muted">Message envoyé via l\u2019application — votre numéro n\u2019est pas exigé.</p>' +
    '<div class="row-2"><div><label>Votre prénom</label><input id="m_prenom"></div>' +
    '<div><label>Votre nom</label><input id="m_nom"></div></div>' +
    '<label>Votre message</label><textarea id="m_text" placeholder="Bonjour, le sac de riz de 25 kg est-il disponible ?"></textarea>' +
    '<button class="btn btn-primary" onclick="sendMessage(' + merchantId + ')">Envoyer</button>' +
    '<div id="m_msg"></div>' +
    '<div style="margin-top:.8rem"><button class="btn small" onclick="loadShops()">← Retour</button></div>';
}

async function sendMessage(merchantId) {
  const sender = { prenom: $('m_prenom').value.trim(), nom: $('m_nom').value.trim() };
  const text = $('m_text').value.trim();
  if (!sender.prenom || !sender.nom || !text) { $('m_msg').innerHTML = '<div class="error">Prénom, nom et message requis.</div>'; return; }
  try {
    const r = await api('/api/messages', { method: 'POST', body: JSON.stringify({ merchantId, sender, text }) });
    $('m_msg').innerHTML = '<div class="ok">' + esc(r.message) + '</div>';
    $('m_text').value = '';
  } catch (e) { $('m_msg').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

function productImg(p) {
  return p.imageUrl
    ? '<img class="product-img" src="' + esc(p.imageUrl) + '" alt="' + esc(p.name) + '" loading="lazy" onerror="this.outerHTML=\'<div class=&quot;product-noimg&quot;>🛍️</div>\'">'
    : '<div class="product-noimg">🛍️</div>';
}

async function loadShopProducts(id) {
  try {
    const shops = (await api('/api/merchants')).merchants;
    currentShop = shops.find(s => s.id === id) || null;
    const r = await api('/api/merchants/' + id + '/products');
    $('shopsList').innerHTML =
      '<div style="margin-bottom:.6rem"><button class="btn small" onclick="loadShops()">← Boutiques</button></div>' +
      (r.products.length
        ? '<div class="product-grid">' + r.products.map(p =>
          '<div class="product-card">' + productImg(p) +
          '<div class="product-body"><b>' + esc(p.name) + '</b>' +
          '<div class="product-price">' + fmtCdf(p.priceCdf) + ' / ' + unitLabel(p.unitCode) + '</div>' +
          (p.note ? '<div class="product-note">' + esc(p.note) + '</div>' : '') +
          '</div><div class="product-actions">' +
          '<button class="btn small btn-primary" onclick="orderProduct(' + p.id + ')">Commander</button>' +
          (currentShop ? '<button class="btn small btn-wa" title="WhatsApp" onclick="contactWa(' + JSON.stringify(currentShop.whatsapp) + ', ' + JSON.stringify(currentShop.shopName) + ')">💬</button>' : '') +
          '</div></div>').join('') + '</div>'
        : '<p class="muted">Aucun produit affiché.</p>');
  } catch (e) { $('shopsList').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

async function orderProduct(productId) {
  const nom = prompt('Votre nom :'); if (!nom) return;
  const postnom = prompt('Votre postnom :'); if (!postnom) return;
  const prenom = prompt('Votre prénom :'); if (!prenom) return;
  const adresse = prompt('Adresse de livraison (vide = retrait en boutique) :') || '';
  const telephone = prompt('Votre téléphone :') || '';
  try {
    const r = await api('/api/orders', { method: 'POST', body: JSON.stringify({ productId, quantity: 1, delivery: !!adresse, client: { nom, postnom, prenom, adresse, telephone } }) });
    alert(r.message);
  } catch (e) { alert(e.message); }
}

/* ---------- commerçant ---------- */
async function doRegister() {
  const body = {
    nom: $('r_nom').value.trim(), postnom: $('r_postnom').value.trim(), prenom: $('r_prenom').value.trim(),
    telephone: $('r_tel').value.trim(), whatsapp: $('r_wa').value.trim(),
    shopName: $('r_shop').value.trim(), shopType: $('r_type').value,
    address: $('r_addr').value.trim(), password: $('r_pass').value,
  };
  try {
    const r = await api('/api/auth/register', { method: 'POST', body: JSON.stringify(body) });
    localStorage.setItem('merchantToken', r.token);
    checkMerchantSession();
  } catch (e) { alert(e.message); }
}

async function doLogin() {
  try {
    const r = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ telephone: $('l_tel').value.trim(), password: $('l_pass').value }) });
    localStorage.setItem('merchantToken', r.token);
    checkMerchantSession();
  } catch (e) { alert(e.message); }
}

function logout() { localStorage.removeItem('merchantToken'); checkMerchantSession(); }

async function checkMerchantSession() {
  if (!token()) { $('merchantLogged').hidden = true; $('merchantLogin').hidden = false; return; }
  $('merchantLogged').hidden = false; $('merchantLogin').hidden = true;
  try {
    const r = await api('/api/my/subscription', { headers: authHeaders() });
    const p = r.plan;
    $('planInfo').innerHTML = 'Plan actuel : <b>' + esc(p.label) + '</b>' +
      (p.sell ? ' — vente autorisée (' + (p.maxProducts === Infinity ? 'produits illimités' : p.maxProducts + ' produits max') + ')' : ' — pour vendre, passez au plan Premium (7,5 USD) ou VIP (20 USD)');
    if (merchantBoxView !== 'messages') showMerchantBox('products');
  } catch (e) { if (String(e.message).includes('requise')) logout(); }
}

let merchantBoxView = null;
function showMerchantBox(which) {
  merchantBoxView = which;
  if (which === 'products') renderMerchantProducts();
  if (which === 'orders') renderMerchantOrders();
  if (which === 'messages') renderMerchantMessages();
  if (which === 'sub') renderSubscription();
}

async function renderMerchantProducts() {
  const box = $('merchantBox');
  box.innerHTML = '<h2>Ajouter un produit</h2>' +
    '<label>Nom</label><input id="p_name" placeholder="ex. Télévision Samsung 32 pouces">' +
    '<label>Catégorie</label><select id="p_cat"><option>alimentation</option><option>mode (vêtements, chaussures, sacs à main)</option><option>hygiène et beauté</option><option>électronique (TV, téléphones, accessoires)</option><option>construction</option><option>énergie</option><option>transport (moto, vélo, pièces)</option><option>logement (location, meubles)</option><option>santé</option><option>autres</option></select>' +
    '<label>Unité</label><select id="p_unit"><option value="unite">pièce</option><option value="kg">kg</option><option value="L">litre</option><option value="sac25">sac de 25 kg</option><option value="sac50">sac de 50 kg</option></select>' +
    '<label>Prix en CDF</label><input id="p_price" type="number" min="1">' +
    '<label>Lieu</label><input id="p_place" value="Kinshasa">' +
    '<label>Lien image du produit (https, facultatif)</label><input id="p_img" placeholder="https://… photo du produit">' +
    '<button class="btn btn-primary" onclick="addProduct()">Ajouter</button><div id="p_msg"></div>';
  try {
    const r = await api('/api/merchants/' + merchantIdFromToken() + '/products');
    box.innerHTML += '<h2 style="margin-top:.8rem">Mes produits (' + r.products.length + ')</h2>' +
      (r.products.map(p => '<div class="list-item"><span>' + esc(p.name) + ' — ' + fmtCdf(p.priceCdf) + '</span></div>').join('') || '<p class="muted">Aucun produit.</p>');
  } catch (e) { box.innerHTML += '<div class="error">' + esc(e.message) + '</div>'; }
}

function merchantIdFromToken() {
  try { return JSON.parse(atob(token().split('.')[0])).merchantId; } catch { return 0; }
}

async function addProduct() {
  try {
    await api('/api/products', { method: 'POST', headers: authHeaders(), body: JSON.stringify({
      name: $('p_name').value.trim(), category: $('p_cat').value, unitCode: $('p_unit').value,
      priceCdf: parseFloat($('p_price').value), location: $('p_place').value.trim() || 'Kinshasa',
      imageUrl: $('p_img').value.trim(),
    }) });
    $('p_msg').innerHTML = '<div class="ok">Produit ajouté ✔</div>';
    renderMerchantProducts();
  } catch (e) {
    $('p_msg').innerHTML = '<div class="error">' + esc(e.message) + (e.data && e.data.upgrade ? ' — voir l\u2019onglet Abonnement.' : '') + '</div>';
  }
}

async function renderMerchantOrders() {
  const box = $('merchantBox');
  try {
    const r = await api('/api/my/orders', { headers: authHeaders() });
    let html = '<p class="muted">Ventes cumulées : <b>' + (r.salesTotalUsd || 0).toFixed(2) + ' USD</b> — taxes plateforme payées : <b>' + (r.feesTotalUsd || 0).toFixed(2) + ' USD</b></p>';
    html += r.orders.length ? r.orders.map(o =>
      '<div class="list-item"><span><b>Commande #' + o.id + '</b> (' + esc(o.status) + ')' +
      '<br><small class="muted">' + esc(o.client.prenom + ' ' + o.client.nom) + ' — ' + esc(o.client.adresse || 'retrait') +
      (o.amountUsd ? ' — ' + o.amountUsd.toFixed(2) + ' USD' : '') + '</small>' +
      (o.feeNote ? '<br><small class="muted">' + esc(o.feeNote) + '</small>' : '') + '</span>' +
      (o.status === 'nouvelle' ? '<button class="btn small btn-primary" onclick="markSold(' + o.id + ')">Vendu</button>' : '') + '</div>').join('')
      : '<p class="muted">Aucune commande.</p>';
    box.innerHTML = html;
  } catch (e) { box.innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

async function markSold(id) {
  const amount = parseFloat(prompt('Montant de la vente en USD :'));
  if (!isFinite(amount) || amount <= 0) return;
  try {
    const r = await api('/api/orders/' + id + '/sold', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ amountUsd: amount }) });
    alert(r.order.feeNote);
    renderMerchantOrders();
  } catch (e) { alert(e.message); }
}

async function renderMerchantMessages() {
  const box = $('merchantBox');
  try {
    const r = await api('/api/my/messages', { headers: authHeaders() });
    box.innerHTML = r.messages.length
      ? r.messages.map(m =>
        '<div class="list-item"><span><b>' + esc(m.sender.prenom + ' ' + m.sender.nom) + '</b>' +
        (m.sender.telephone ? ' — <small class="muted">tél : ' + esc(m.sender.telephone) + '</small>' : '') +
        '<br>' + esc(m.text) +
        '<br><small class="muted">' + new Date(m.createdAt).toLocaleString('fr-FR') + '</small></span>' +
        (m.sender.telephone ? '<button class="btn small btn-wa" onclick="contactWa(' + JSON.stringify(m.sender.telephone) + ', ' + JSON.stringify(m.sender.prenom) + ')">💬 Répondre</button>' : '') +
        '</div>').join('')
      : '<p class="muted">Aucun message pour le moment.</p>';
  } catch (e) { box.innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

function renderSubscription() {
  const box = $('merchantBox');
  box.innerHTML = '<h2>Choisir un plan</h2>' +
    '<p class="muted">Paiement Mobile Money (M-Pesa, Orange Money, Airtel Money, Wave) : payez puis collez le code de transaction.</p>' +
    '<label>Plan</label><select id="s_plan"><option value="economique">Économique — 2,2 USD/mois (vitrine, pas de vente)</option><option value="premium">Premium — 7,5 USD/mois (vente, 50 produits)</option><option value="vip">VIP — 20 USD/mois (vente illimitée, SMS, stats)</option></select>' +
    '<label>Code de transaction Mobile Money</label><input id="s_code" placeholder="ex. MP2611.1234.A12345">' +
    '<button class="btn btn-gold" onclick="subscribe()">Envoyer le paiement</button><div id="s_msg"></div>';
}

async function subscribe() {
  try {
    const r = await api('/api/subscription', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ plan: $('s_plan').value, transactionCode: $('s_code').value.trim() }) });
    $('s_msg').innerHTML = '<div class="ok">' + esc(r.message || 'Paiement enregistré.') + (r.autoActivated ? ' Activé automatiquement (mode test).' : '') + '</div>';
    checkMerchantSession();
  } catch (e) { $('s_msg').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

/* ---------- plans publics + support ---------- */
async function loadPlans() {
  try {
    const r = await api('/api/plans');
    $('plansBox').innerHTML = Object.values(r.plans).filter(p => p.code !== 'gratuit').map(p =>
      '<div class="plan' + (p.code === 'premium' ? ' reco" ><span class="reco-tag">⭐ RECOMMANDÉ</span>' : '">') +
      '<h3>' + esc(p.label) + '</h3>' +
      '<div class="price">' + p.priceUsd + ' USD <small>/mois (~' + p.priceCdf.toLocaleString('fr-FR') + ' CDF)</small></div>' +
      '<ul>' +
      (p.vitrine ? '<li>Boutique vitrine visible</li>' : '') +
      (p.sell ? '<li>Vente et commandes ✔' + (p.maxProducts === Infinity ? ' (illimité)' : ' (' + p.maxProducts + ' produits max)') + '</li>' : '<li>Pas de vente</li>') +
      (p.verified ? '<li>Badge « Vendeur vérifié »</li>' : '') +
      (p.priority ? '<li>Priorité dans les résultats</li>' : '') +
      (p.sms ? '<li>Notifications commandes par SMS</li>' : '') +
      (p.stats ? '<li>Statistiques</li>' : '') +
      '</ul></div>').join('');
  } catch (e) { $('plansBox').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
  try {
    const cfg = await api('/api/config');
    if (cfg.adminWhatsapp) {
      $('supportBox').innerHTML = '<label>Support JustePrix</label>' +
        '<button class="btn btn-wa" onclick="contactWa(' + JSON.stringify(cfg.adminWhatsapp) + ', \u0027Support JustePrix\u0027)">💬 Contacter le support sur WhatsApp</button>';
    }
  } catch (e) { /* pas de support configuré */ }
}

/* ---------- init ---------- */
(function init() {
  const place = localStorage.getItem('place');
  if (place) $('place').value = place;
  const dp = $('defPlace');
  if (dp) dp.value = place || 'Kinshasa';
  setLang(localStorage.getItem('lang') || 'fr');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
})();
