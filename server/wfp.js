/* JustePrix — accès aux prix alimentaires du PAM/WFP (HDX).
 * Les données proviennent du CSV WFP transformé par scripts/fetch-wfp.js
 * en server/data/wfp-data.json. Si le fichier est absent, le module
 * retourne une liste vide — il n'invente JAMAIS de prix.
 * Note : WFP couvre l'alimentation ; les autres catégories (vêtements, TV,
 * chaussures, sacs…) reposent sur les commerçants et contributions. */

const fs = require('fs');
const path = require('path');
const { unit } = require('./units');

let data = [];
const WFP_FILE = path.join(__dirname, 'data', 'wfp-data.json');
function load() {
  try { data = JSON.parse(fs.readFileSync(WFP_FILE, 'utf8')); }
  catch { data = []; }
}
load();

/* Correspondance article saisi -> marchandise WFP. */
const MAP = [
  { test: /\briz\b|rice/i, wfp: /riz/i },
  { test: /ma[ïi]s|farine/i, wfp: /(farine de ma[ïi]s|ma[ïi]s)/i },
  { test: /huile/i, wfp: /huile/i },
  { test: /sucre/i, wfp: /sucre/i },
  { test: /haricot/i, wfp: /haricot/i },
  { test: /farine de bl[ée]|bl[ée]/i, wfp: /(farine de bl[ée]|bl[ée])/i },
  { test: /poisson/i, wfp: /poisson/i },
  { test: /sel/i, wfp: /sel/i },
  { test: /p[ée]trole|essence|carburant/i, wfp: /(p[ée]trole|essence)/i },
  { test: /makala|charbon/i, wfp: /charbon/i },
];

/* Offres WFP compatibles : même famille d'unité (masse ou volume)
 * ou unité identique. Les unités inconnues (gobelet, tas…) sont écartées
 * si l'unité demandée est une masse/volume — jamais de facteur inventé. */
function search(article, unitCode, location) {
  if (!data.length) return [];
  const entry = MAP.find(x => x.test.test(article));
  if (!entry) return [];
  const wanted = unit(unitCode);
  const rows = data.filter(r => entry.wfp.test(r.commodity) && r.market);
  const offers = [];
  for (const r of rows) {
    const sameMarket = r.market.toLowerCase().includes((location || '').toLowerCase());
    const offerUnit = unit(r.unitCode);
    const sameFamily =
      r.unitCode === unitCode ||
      ((offerUnit.kind === 'masse' || offerUnit.kind === 'volume') && offerUnit.kind === wanted.kind);
    if (!sameFamily) continue;
    offers.push({
      kind: 'wfp',
      valueCdf: r.priceCdf,
      unitCode: r.unitCode,
      quantity: 1,
      date: r.date,
      market: r.market,
      source: {
        name: 'PAM/WFP — marché de ' + r.market,
        url: 'https://data.humdata.org/dataset/wfp-food-prices-for-democratic-republic-of-the-congo',
        date: r.date,
      },
      sameLocation: sameMarket,
    });
  }
  return offers;
}

module.exports = { search, reload: load };
