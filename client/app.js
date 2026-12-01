/* JustePrix — application (vanilla JS, aucune dépendance). Design premium. */

const $ = (id) => document.getElementById(id);

let deviceId = localStorage.getItem('deviceId');
if (!deviceId) {
  deviceId = 'dev-' + Math.random().toString(36).slice(2, 10);
  localStorage.setItem('deviceId', deviceId);
}

let lastQuery = null;   /* dernière recherche (pour « Ajouter à la liste ») */
let merchant = null;    /* commerçant connecté { id, shopName, whatsapp } */
let selectedProduct = null; /* produit sélectionné pour commande */
let selectedShop = null;    /* boutique ouverte dans l'onglet Boutiques */

/* ---------- utilitaires ---------- */
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function fmtCdf(v) { return Math.round(v).toLocaleString('fr-FR') + ' FC'; }
function fmtUsd(v) { return '$' + v.toFixed(2); }
function unitLabel(code) {
  return ({ kg: 'kg', g: 'g', L: 'litre', ml: 'ml', sac25: 'sac de 25 kg', sac50: 'sac de 50 kg',
    sac: 'sac', gobelet: 'gobelet', sakombi: 'sakombi', tas: 'tas', unite: 'pièce', service: 'service' })[code] || code;
}

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(opts.headers || {}) } });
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
  if (name === 'settings') { loadPlans(); loadSupport(); }
  window.scrollTo(0, 0);
}

function toggleLang() { setLang((localStorage.getItem('lang') || 'fr') === 'fr' ? 'ln' : 'fr'); }
function setLang(lang) {
  localStorage.setItem('lang', lang);
  $('langBtn').textContent = lang === 'fr' ? 'LN' : 'FR';
  $('langSel').value = lang;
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
    lastQuery = body;
    renderResult(r, body);
    saveHistory(r, body);
  } catch (e) {
    if (e.data && e.data.upgrade) {
      $('result').innerHTML = '<div class="card"><div class="error">' + esc(e.message) + '</div>' +
        '<p class="muted">Plan Basique (gratuit) : 5 recherches/jour. Les abonnements payants (Économique, Premium, VIP) offrent plus de recherches, la recherche web + IA et plus d\u2019articles en boutique.</p></div>';
    } else {
      $('result').innerHTML = '<div class="card"><div class="error">' + esc(e.message) + '</div></div>';
    }
  } finally {
    $('searchBtn').disabled = false;
    if (r && typeof r.searchesLeft === 'number') showQuota(r.searchesLeft);
  }
}

function showQuota(left) {
  $('quotaInfo').textContent = left >= 0 ? ('Recherches restantes aujourd\u2019hui : ' + left) : '';
}

function kindBadge(k) {
  if (k === 'commercant') return ' <span class="badge commercant">Commerçant</span>';
  if (k === 'utilisateur') return ' <span class="badge utilisateur">Contribution</span>';
  if (k === 'web') return ' <span class="badge web">Web</span>';
  if (k === 'wfp') return ' <span class="badge wfp">PAM/WFP</span>';
  return '';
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
  const stale = r.stale ? ' <span class="badge stale">⚠ ' + t('old') + '</span>' : '';
  const hasExemple = (r.sources || []).some(s => /EXEMPLE/i.test(s.name || ''));
  const exemple = hasExemple ? ' <span class="badge stale">' + t('example') + '</span>' : '';

  $('result').innerHTML =
    '<div class="card">' +
    '<div class="result-head">' + badge + stale + exemple + '</div>' +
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
    '<button class="btn btn-gold" style="margin-top:.8rem" onclick="addToShoppingList()">＋ ' + t('list') + '</button>' +
    '</div>';
}

function saveHistory(r, q) {
  const hist = JSON.parse(localStorage.getItem('history') || '[]');
  hist.unshift({
    article: q.article, quantity: q.quantity, unitCode: q.unitCode, location: q.location,
    status: r.status,
    medianCdf: r.price ? r.price.medianCdf : null,
    medianUsd: r.price ? r.price.medianUsd : null,
    searchedAt: new Date().toISOString(),
  });
  localStorage.setItem('history', JSON.stringify(hist.slice(0, 50)));
}

function renderHistory() {
  const hist = JSON.parse(localStorage.getItem('history') || '[]');
  if (!hist.length) { $('histItems').innerHTML = '<p class="muted">Aucune recherche pour le moment. Les dernières recherches restent consultables hors connexion.</p>'; return; }
  $('histItems').innerHTML = hist.map((h, i) =>
    '<div class="hist-item">' +
      '<b>' + esc(h.article) + '</b> — ' + esc(h.quantity) + ' ' + esc(unitLabel(h.unitCode)) + ' — ' + esc(h.location) +
      (h.medianCdf ? ' — <b>' + fmtCdf(h.medianCdf) + '</b> (' + fmtUsd(h.medianUsd) + ')' : '') +
      ' <span class="badge ' + esc(h.status) + '">' + esc(h.status) + '</span>' +
      ' <button class="pill" onclick="replaySearch(' + i + ')">↻</button>' +
    '</div>').join('');
}

function replaySearch(i) {
  const h = JSON.parse(localStorage.getItem('history') || '[]')[i];
  if (!h) return;
  $('q').value = h.article;
  $('qty').value = h.quantity;
  $('unit').value = h.unitCode;
  $('place').value = h.location;
  showTab('search');
  doSearch();
}

/* ---------- liste de courses ---------- */
function addToShoppingList() {
  if (!lastQuery) return;
  const list = JSON.parse(localStorage.getItem('list') || '[]');
  list.push({
    article: lastQuery.article, quantity: lastQuery.quantity, unitCode: lastQuery.unitCode,
    location: lastQuery.location,
  });
  localStorage.setItem('list', JSON.stringify(list));
  renderList();
  alert('Ajouté à la liste de courses.');
}

function removeFromList(i) {
  const list = JSON.parse(localStorage.getItem('list') || '[]');
  list.splice(i, 1);
  localStorage.setItem('list', JSON.stringify(list));
  renderList();
}

function clearList() {
  localStorage.removeItem('list');
  renderList();
}

async function renderList() {
  const list = JSON.parse(localStorage.getItem('list') || '[]');
  if (!list.length) { $('listItems').innerHTML = '<p class="muted">Liste vide. Cherchez un prix puis touchez « ＋ Liste de courses ».</p>'; $('listTotal').textContent = ''; return; }
  const rows = list.map((it, i) =>
    '<div class="hist-item"><b>' + esc(it.article) + '</b> × ' + esc(it.quantity) + ' ' + esc(unitLabel(it.unitCode)) +
    ' <button class="pill" onclick="removeFromList(' + i + ')">✕</button>' +
    '<span class="list-price" id="lp-' + i + '"></span></div>').join('');
  $('listItems').innerHTML = rows;

  /* Total : récupère le prix médian de chaque article (requêtes séparées, honnête) */
  let totalCdf = 0, found = 0;
  for (let i = 0; i < list.length; i++) {
    try {
      const r = await api('/api/search', { method: 'POST', body: JSON.stringify({ ...list[i], deviceId }) });
      if (r.price) { totalCdf += r.price.medianCdf; found++; $('lp-' + i).innerHTML = ' — <b>' + fmtCdf(r.price.medianCdf) + '</b>'; }
      else $('lp-' + i).textContent = ' — prix non disponible';
    } catch { $('lp-' + i).textContent = ' — prix non disponible'; }
  }
  let rate = null;
  try { rate = await api('/api/rate'); } catch {}
  $('listTotal').innerHTML = found
    ? 'Total estimé (' + found + '/' + list.length + ' articles avec prix) : <b>' + fmtCdf(totalCdf) + '</b>' + (rate ? ' ≈ <b>' + fmtUsd(totalCdf / rate.value) + '</b>' : '')
    : '';
}

/* ---------- contribution ---------- */
async function doContribute() {
  const body = {
    article: $('c_article').value.trim(),
    unitCode: $('c_unit').value,
    location: $('c_place').value.trim() || 'Kinshasa',
    priceCdf: parseFloat($('c_price').value),
    contributor: $('c_name').value.trim() || 'anonyme',
  };
  if (!body.article || !body.priceCdf) { $('c_msg').innerHTML = '<div class="error">Article et prix requis.</div>'; return; }
  try {
    const r = await api('/api/contribute', { method: 'POST', body: JSON.stringify(body) });
    $('c_msg').innerHTML = '<p class="muted">✔ ' + esc(r.message) + '</p>';
    $('c_article').value = ''; $('c_price').value = '';
  } catch (e) { $('c_msg').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

/* ---------- boutiques ---------- */
async function loadShops() {
  try {
    const r = await api('/api/merchants');
    if (!r.merchants.length) { $('shopsList').innerHTML = '<p class="muted">Aucune boutique publique pour le moment. Les commerçants avec un plan Économique, Premium ou VIP apparaissent ici.</p>'; return; }
    $('shopsList').innerHTML = r.merchants.map(m =>
      '<div class="card shop-card">' +
      '<h3>' + esc(m.shopName) + (m.verified ? ' <span class="badge trouve">✔ Vérifié</span>' : '') + '</h3>' +
      '<p class="muted">' + esc(m.shopType) + ' — ' + esc(m.address) + '</p>' +
      '<button class="btn btn-primary" onclick="openShop(' + m.id + ')">Voir les articles</button>' +
      '<a class="btn btn-ghost" href="https://wa.me/' + esc(m.whatsapp) + '" target="_blank" rel="noopener">💬 WhatsApp</a>' +
      '</div>').join('');
  } catch (e) { $('shopsList').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

async function openShop(id) {
  selectedShop = id;
  try {
    const r = await api('/api/merchants/' + id + '/products');
    if (!r.products.length) { $('shopsList').innerHTML = '<p class="muted">Cette boutique n\u2019a pas encore publié d\u2019article.</p><button class="btn btn-ghost" onclick="loadShops()">← Retour</button>'; return; }
    $('shopsList').innerHTML = '<button class="btn btn-ghost" onclick="loadShops()">← Retour aux boutiques</button>' +
      r.products.map(p =>
      '<div class="card">' +
      '<h3>' + esc(p.name) + (/EXEMPLE/i.test(p.name) ? ' <span class="badge stale">EXEMPLE</span>' : '') + '</h3>' +
      '<p><b>' + fmtCdf(p.priceCdf) + '</b> / ' + esc(unitLabel(p.unitCode)) + ' — ' + esc(p.location || 'Kinshasa') + '</p>' +
      (p.note ? '<p class="muted">' + esc(p.note) + '</p>' : '') +
      '<div class="pill-row">' +
      '<button class="pill" onclick="showOrderForm(' + p.id + ')">🛒 Commander</button>' +
      '<button class="pill" onclick="showChatForm(' + p.id + ')">💬 Discuter</button>' +
      '</div>' +
      '<div id="form-' + p.id + '"></div>' +
      '</div>').join('');
  } catch (e) { $('shopsList').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

function showOrderForm(pid) {
  selectedProduct = pid;
  $('form-' + pid).innerHTML =
    '<label>Quantité</label><input id="o_qty" type="number" min="1" value="1" inputmode="numeric">' +
    '<div class="row-2"><div><label>Nom</label><input id="o_nom"></div><div><label>Postnom</label><input id="o_post"></div></div>' +
    '<label>Prénom</label><input id="o_pre">' +
    '<label>Téléphone</label><input id="o_tel" inputmode="tel" placeholder="ex. 0810000000">' +
    '<label>Adresse de livraison</label><input id="o_adr">' +
    '<button class="btn btn-primary" onclick="submitOrder()">Envoyer la commande</button>' +
    '<p class="muted" id="o_msg"></p>';
}

async function submitOrder() {
  const body = {
    productId: selectedProduct,
    quantity: parseFloat($('o_qty').value) || 1,
    delivery: !!$('o_adr').value,
    client: { nom: $('o_nom').value, postnom: $('o_post').value, prenom: $('o_pre').value, adresse: $('o_adr').value, telephone: $('o_tel').value },
  };
  try {
    const r = await api('/api/orders', { method: 'POST', body: JSON.stringify(body) });
    $('o_msg').textContent = '✔ ' + r.message;
  } catch (e) { $('o_msg').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

function showChatForm(pid) {
  selectedProduct = pid;
  $('form-' + pid).innerHTML =
    '<div class="row-2"><div><label>Nom</label><input id="m_nom"></div><div><label>Prénom</label><input id="m_pre"></div></div>' +
    '<label>Téléphone (facultatif)</label><input id="m_tel" inputmode="tel">' +
    '<label>Message</label><textarea id="m_text" rows="2" placeholder="Bonjour, cet article est-il disponible ?"></textarea>' +
    '<button class="btn btn-primary" onclick="submitMessage()">Envoyer</button>' +
    '<p class="muted" id="m_msg"></p>';
}

async function submitMessage() {
  const body = {
    merchantId: selectedShop,
    productId: selectedProduct,
    sender: { nom: $('m_nom').value, prenom: $('m_pre').value, telephone: $('m_tel').value },
    text: $('m_text').value,
  };
  try {
    const r = await api('/api/messages', { method: 'POST', body: JSON.stringify(body) });
    $('m_msg').textContent = '✔ ' + r.message;
  } catch (e) { $('m_msg').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

/* ---------- commerçant ---------- */
async function checkMerchantSession() {
  merchant = JSON.parse(localStorage.getItem('merchantInfo') || 'null');
  if (!token()) { showMerchantLogin(); return; }
  try {
    const r = await api('/api/my/subscription');
    $('merchantLogged').hidden = false;
    $('merchantLogin').hidden = true;
    $('planInfo').textContent = 'Plan actuel : ' + r.plan.label +
      ' — ' + (r.plan.maxProducts === Infinity ? 'articles illimités' : r.plan.maxProducts + ' article(s) max') +
      ', ' + (r.plan.searchPerDay === Infinity ? 'recherches illimitées' : r.plan.searchPerDay + ' recherche(s)/jour') +
      (r.plan.webSearch ? ', recherche web + IA incluse.' : ', sans recherche web.');
    if (r.subscription) $('planInfo').textContent += ' Actif jusqu\u2019au ' + new Date(r.subscription.activeUntil).toLocaleDateString('fr-FR') + '.';
  } catch (e) {
    localStorage.removeItem('merchantToken');
    localStorage.removeItem('merchantInfo');
    merchant = null;
    showMerchantLogin();
  }
}

function showMerchantLogin() {
  $('merchantLogged').hidden = true;
  $('merchantLogin').hidden = false;
}

async function doLogin() {
  try {
    const r = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ telephone: $('l_tel').value, password: $('l_pass').value }) });
    localStorage.setItem('merchantToken', r.token);
    localStorage.setItem('merchantInfo', JSON.stringify(r.merchant));
    merchant = r.merchant;
    checkMerchantSession();
  } catch (e) { alert(e.message); }
}

async function doRegister() {
  const body = {
    nom: $('r_nom').value, postnom: $('r_postnom').value, prenom: $('r_prenom').value,
    telephone: $('r_tel').value, whatsapp: $('r_wa').value,
    shopType: $('r_type').value, shopName: $('r_shop').value, address: $('r_addr').value,
    password: $('r_pass').value,
  };
  try {
    const r = await api('/api/auth/register', { method: 'POST', body: JSON.stringify(body) });
    localStorage.setItem('merchantToken', r.token);
    localStorage.setItem('merchantInfo', JSON.stringify(r.merchant));
    merchant = r.merchant;
    checkMerchantSession();
  } catch (e) { alert(e.message); }
}

function logout() {
  localStorage.removeItem('merchantToken');
  localStorage.removeItem('merchantInfo');
  merchant = null;
  showMerchantLogin();
}

function showMerchantBox(box) {
  const el = $('merchantBox');
  if (box === 'products') {
    el.innerHTML =
      '<label>Nom de l\u2019article</label><input id="p_name">' +
      '<label>Catégorie</label><select id="p_cat">' +
      ['alimentation', 'mode (vêtements, chaussures, sacs à main)', 'hygiène et beauté', 'électronique (TV, téléphones, accessoires)', 'construction', 'énergie', 'transport (moto, vélo, pièces)', 'logement (location, meubles)', 'santé', 'autres'].map(c => '<option>' + esc(c) + '</option>').join('') +
      '</select>' +
      '<label>Unité</label><select id="p_unit">' +
      Object.entries({ unite: 'pièce', kg: 'kg', L: 'litre', sac25: 'sac de 25 kg', sac50: 'sac de 50 kg', sac: 'sac', gobelet: 'gobelet', sakombi: 'sakombi', tas: 'tas', service: 'service' }).map(([v, l]) => '<option value="' + v + '">' + l + '</option>').join('') +
      '</select>' +
      '<label>Prix en CDF</label><input id="p_price" type="number" min="1" inputmode="numeric">' +
      '<label>Lieu</label><input id="p_place" value="' + esc(localStorage.getItem('place') || 'Kinshasa') + '">' +
      '<label>Photo (lien https://, facultatif)</label><input id="p_img" placeholder="https://…">' +
      '<button class="btn btn-primary" onclick="addProduct()">Publier</button>' +
      '<p class="muted" id="p_msg"></p>' +
      '<div id="myProducts"></div>';
    loadMyProducts();
  } else if (box === 'orders') {
    el.innerHTML = '<div id="myOrders"></div>';
    loadMyOrders();
  } else if (box === 'messages') {
    el.innerHTML = '<div id="myMessages"></div>';
    loadMyMessages();
  } else if (box === 'sub') {
    el.innerHTML = '<div id="plansPayBox">Chargement des abonnements…</div>';
    loadSubPlans();
  }
}

async function addProduct() {
  const body = {
    name: $('p_name').value, category: $('p_cat').value, unitCode: $('p_unit').value,
    priceCdf: parseFloat($('p_price').value), location: $('p_place').value, imageUrl: $('p_img').value,
  };
  try {
    const r = await api('/api/products', { method: 'POST', body: JSON.stringify(body) });
    $('p_msg').textContent = '✔ Article publié.';
    $('p_name').value = ''; $('p_price').value = ''; $('p_img').value = '';
    loadMyProducts();
  } catch (e) { $('p_msg').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

async function loadMyProducts() {
  try {
    const r = await api('/api/merchants/' + (merchant && merchant.id) + '/products');
    $('myProducts').innerHTML = r.products.length
      ? r.products.map(p => '<div class="hist-item"><b>' + esc(p.name) + '</b> — ' + fmtCdf(p.priceCdf) + ' / ' + esc(unitLabel(p.unitCode)) + '</div>').join('')
      : '<p class="muted">Aucun article publié.</p>';
  } catch (e) { $('myProducts').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

async function loadMyOrders() {
  try {
    const r = await api('/api/my/orders');
    $('myOrders').innerHTML =
      '<p class="muted">Ventes cumulées : <b>$' + (r.salesTotalUsd || 0).toFixed(2) + '</b> — commissions payées : <b>$' + (r.feesTotalUsd || 0).toFixed(2) + '</b></p>' +
      (r.orders.length ? r.orders.map(o =>
        '<div class="hist-item"><b>Commande #' + o.id + '</b> — ' + esc(o.status) +
        ' — ' + esc(o.client ? o.client.prenom + ' ' + o.client.nom : '') +
        (o.client && o.client.telephone ? ' (☎ ' + esc(o.client.telephone) + ')' : '') +
        (o.delivery && o.client && o.client.adresse ? ' — livrer à ' + esc(o.client.adresse) : '') +
        (o.status === 'nouvelle'
          ? '<br>Montant encaissé (USD) : <input id="amt-' + o.id + '" type="number" step="0.01" min="0" style="max-width:120px">' +
            '<button class="pill" onclick="markSold(' + o.id + ')">✔ Marquer vendu</button>'
          : (o.amountUsd ? '<br> Vendu à $' + o.amountUsd.toFixed(2) + (o.feeUsd ? ' — commission $' + o.feeUsd.toFixed(2) : '') : '')) +
        '</div>').join('')
      : '<p class="muted">Aucune commande pour le moment.</p>');
  } catch (e) { $('myOrders').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

async function markSold(id) {
  const amountUsd = parseFloat($('amt-' + id).value);
  try {
    await api('/api/orders/' + id + '/sold', { method: 'POST', body: JSON.stringify({ amountUsd }) });
    loadMyOrders();
  } catch (e) { alert(e.message); }
}

async function loadMyMessages() {
  try {
    const r = await api('/api/my/messages');
    $('myMessages').innerHTML = r.messages.length
      ? r.messages.map(m =>
        '<div class="hist-item"><b>' + esc(m.sender.prenom + ' ' + m.sender.nom) +
        (m.sender.telephone ? ' (☎ ' + esc(m.sender.telephone) + ')' : '') + '</b> : ' + esc(m.text) +
        '<br><small class="muted">' + new Date(m.createdAt).toLocaleString('fr-FR') + '</small></div>').join('')
      : '<p class="muted">Aucun message.</p>';
  } catch (e) { $('myMessages').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

/* ---------- abonnements — paiement Mobile Money ---------- */
function planFeatures(P) {
  return [
    P.priceUsd > 0 ? P.priceUsd + ' USD/mois (≈ ' + P.priceCdf.toLocaleString('fr-FR') + ' CDF)' : 'Gratuit',
    'Articles en boutique : ' + (P.maxProducts === Infinity ? 'illimité' : P.maxProducts),
    'Recherches : ' + (P.searchPerDay === Infinity ? 'illimitées' : P.searchPerDay + '/jour'),
    (P.webSearch ? '✔' : '✘') + ' Recherche web + IA',
    (P.vitrine ? '✔' : '✘') + ' Vitrine publique',
    (P.verified ? '✔' : '✘') + ' Badge vérifié',
    P.stats ? '✔ Statistiques de vente' : '',
    P.sms ? '✔ Notifications SMS' : '',
    P.priority ? '✔ Mise en avant prioritaire' : '',
  ].filter(Boolean);
}

function planCardHtml(P, withPay) {
  return '<div class="card"><h3>' + esc(P.label) + '</h3><ul class="notes">' +
    planFeatures(P).map(f => '<li>' + esc(f) + '</li>').join('') + '</ul>' +
    (withPay && P.priceUsd > 0 ? '<button class="btn btn-gold" onclick="doPay(\'' + P.code + '\')">💳 Payer par Mobile Money</button>' : '') +
    '</div>';
}

async function loadSubPlans() {
  try {
    const r = await api('/api/plans');
    $('plansPayBox').innerHTML =
      '<p class="muted">Paiement par Mobile Money uniquement : ' + r.operators.join(', ') + '.</p>' +
      '<div class="plans-grid">' + Object.values(r.plans).map(P => planCardHtml(P, true)).join('') + '</div>';
  } catch (e) { $('plansPayBox').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

async function doPay(plan) {
  const phone = (merchant && merchant.whatsapp) || prompt('Votre numéro de téléphone Mobile Money (ex. 0810000000) :');
  if (!phone) return;
  try {
    const r = await api('/api/payment/init', { method: 'POST', body: JSON.stringify({ plan, phone }) });
    if (r.mode === 'gateway' && r.checkoutUrl) { window.open(r.checkoutUrl, '_blank'); return; }
    if (r.mode === 'manual') {
      $('plansPayBox').insertAdjacentHTML('afterbegin',
        '<div class="card" id="payManualBox">' +
        '<h3>Paiement Mobile Money — ' + esc(plan) + '</h3>' +
        '<p>Envoyez <b>' + r.amountUsd + ' USD</b> (≈ <b>' + r.amountCdf.toLocaleString('fr-FR') + ' CDF</b>) au numéro <b>' + esc(r.number) + '</b> via : ' +
        r.operators.map(o => '<span class="badge utilisateur">' + esc(o) + '</span>').join(' ') + '</p>' +
        '<label>Code de la transaction (reçu SMS)</label><input id="pay_code">' +
        '<button class="btn btn-primary" onclick="submitCode(\'' + plan + '\')">Activer mon abonnement</button>' +
        '<p class="muted" id="pay_msg"></p>' +
        '</div>');
    }
  } catch (e) { alert(e.message); }
}

async function submitCode(plan) {
  try {
    const r = await api('/api/subscription', { method: 'POST', body: JSON.stringify({ plan, transactionCode: $('pay_code').value }) });
    $('pay_msg').textContent = r.autoActivated ? '✔ Abonnement activé !' : '✔ ' + r.message;
    checkMerchantSession();
  } catch (e) { $('pay_msg').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

/* ---------- réglages ---------- */
async function loadPlans() {
  try {
    const r = await api('/api/plans');
    $('plansBox').innerHTML = '<div class="plans-grid">' + Object.values(r.plans).map(P => planCardHtml(P, false)).join('') + '</div>';
  } catch (e) { $('plansBox').innerHTML = '<div class="error">' + esc(e.message) + '</div>'; }
}

async function loadSupport() {
  try {
    const c = await api('/api/config');
    $('supportBox').innerHTML =
      (c.adminWhatsapp ? '<a class="btn btn-ghost" href="https://wa.me/' + esc(c.adminWhatsapp) + '" target="_blank" rel="noopener">💬 Support WhatsApp</a>' : '') +
      (c.adminMomo ? '<p class="muted">Paiement Mobile Money (support) : ' + esc(c.adminMomo) + '</p>' : '');
  } catch {}
}

/* ---------- démarrage ---------- */
(function init() {
  const place = localStorage.getItem('place');
  if (place) { $('place').value = place; $('defPlace').value = place; }
  setLang(localStorage.getItem('lang') || 'fr');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
})();
