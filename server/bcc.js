/* JustePrix — taux de change officiel CDF/USD depuis la Banque Centrale du Congo.
 * Cache serveur 24 h. Valeur de repli via env (jamais inventée en dur dans le code). */

const CACHE_MS = 24 * 60 * 60 * 1000;
let cache = { value: null, date: null, source: null, ts: 0 };

function normalizeNumber(s) {
  return parseFloat(String(s).replace(/[\s ]/g, '').replace(',', '.'));
}

async function getRate() {
  if (cache.value && Date.now() - cache.ts < CACHE_MS) return cache;
  try {
    const res = await fetch('https://www.bcc.cd/marche-des-changes/cours-de-change', {
      headers: { 'User-Agent': 'JustePrix/1.0 (+https://github.com/andreaskaya/justeprix)' },
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) {
      const html = await res.text();
      let m = html.match(/USD\s*\(cours moyen\)\s*([\d\s\u00a0.,]+)/i);
      if (!m) m = html.match(/1\s*USD\s*=\s*([\d\s\u00a0.,]+)\s*CDF/i);
      if (m) {
        const value = normalizeNumber(m[1]);
        if (value > 500 && value < 100000) {
          const today = new Date().toISOString().slice(0, 10);
          cache = { value, date: today, source: 'Banque Centrale du Congo (bcc.cd)', ts: Date.now() };
          return cache;
        }
      }
    }
  } catch (e) {
    console.warn('[bcc] indisponible :', e.message);
  }
  const fallback = parseFloat(process.env.FALLBACK_RATE_CDF || '0');
  if (!fallback) throw new Error('Taux indisponible et aucune valeur de repli configurée (FALLBACK_RATE_CDF)');
  cache = { value: fallback, date: null, source: 'Valeur de repli configurée (FALLBACK_RATE_CDF) — BCC injoignable', ts: Date.now() };
  return cache;
}

module.exports = { getRate };
