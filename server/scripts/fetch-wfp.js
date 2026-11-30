/* JustePrix — script de préparation des données PAM/WFP (HDX).
 * 1) Télécharger le CSV "Food prices data" du dataset RDC sur HDX :
 *    https://data.humdata.org/dataset/wfp-food-prices-for-democratic-republic-of-the-congo
 * 2) Options : WFP_CSV_URL=<url du CSV> npm run fetch:wfp
 *    ou poser le fichier dans server/data/wfp-raw.csv puis npm run fetch:wfp
 * 3) Produit server/data/wfp-data.json (12 derniers mois, devise CDF). */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const OUT = path.join(DATA_DIR, 'wfp-data.json');

function csvLine(line) {
  const out = []; let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
    else if (c === ',' && !inQ) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map(v => v.trim());
}

function normalizeUnit(u) {
  const s = String(u).toLowerCase();
  if (/^1\s*kg$|^kg$/.test(s)) return 'kg';
  if (/^50\s*kg$/.test(s)) return 'sac50';
  if (/^25\s*kg$/.test(s)) return 'sac25';
  if (/^1\s*l$|^l$|litre/.test(s)) return 'L';
  if (/gobelet/.test(s)) return 'gobelet';
  if (/charbon|sac/.test(s) && !/kg/.test(s)) return 'sac';
  if (/kg/.test(s)) return 'kg';
  return null; // unité inconnue -> écartée honnêtement
}

async function main() {
  const url = process.env.WFP_CSV_URL;
  let text = '';
  if (url) {
    console.log('Téléchargement du CSV WFP…');
    const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!res.ok) throw new Error('Téléchargement échoué : HTTP ' + res.status);
    text = await res.text();
  } else {
    const p = process.env.WFP_CSV_PATH || path.join(DATA_DIR, 'wfp-raw.csv');
    text = fs.readFileSync(p, 'utf8');
  }

  const lines = text.split(/\r?\n/).filter(l => l.trim());
  const header = csvLine(lines[0]).map(h => h.toLowerCase());
  const idx = n => header.indexOf(n);
  const iDate = idx('date'), iMarket = idx('market'), iComm = idx('commodity'),
        iUnit = idx('unit'), iCur = idx('currency'), iPrice = idx('price');

  const cutoff = new Date(Date.now() - 365 * 24 * 3600 * 1000).toISOString().slice(0, 7); // 12 mois
  const rows = [];
  let skippedUnknownUnit = 0;
  for (let i = 1; i < lines.length; i++) {
    const c = csvLine(lines[i]);
    if (c.length < 6) continue;
    const date = c[iDate];
    if (!date || date.slice(0, 7) < cutoff) continue;
    if ((c[iCur] || '').toUpperCase() !== 'CDF') continue;
    const price = parseFloat(c[iPrice]);
    if (!isFinite(price) || price <= 0) continue;
    const unitCode = normalizeUnit(c[iUnit]);
    if (!unitCode) { skippedUnknownUnit++; continue; }
    rows.push({ date, market: c[iMarket], commodity: c[iComm], unitCode, priceCdf: price });
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(rows));
  console.log('OK : ' + rows.length + ' lignes écrites dans ' + OUT);
  console.log('Unités inconnues écartées : ' + skippedUnknownUnit);
}

main().catch(e => { console.error(e.message); process.exit(1); });
