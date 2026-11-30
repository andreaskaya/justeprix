/* JustePrix — unités et équivalences (RDC).
 * RÈGLE : on ne compare que des unités équivalentes.
 * Si l'équivalence est inconnue (gobelet, sakombi, tas...), on le déclare —
 * jamais d'invention de facteur de conversion. */

const UNITS = {
  kg:   { label: 'kg', kind: 'masse', factorKg: 1 },
  g:    { label: 'g', kind: 'masse', factorKg: 0.001 },
  L:    { label: 'litre', kind: 'volume', factorL: 1 },
  ml:   { label: 'ml', kind: 'volume', factorL: 0.001 },
  sac25:{ label: 'sac de 25 kg', kind: 'masse', factorKg: 25 },
  sac50:{ label: 'sac de 50 kg', kind: 'masse', factorKg: 50 },
  sac:  { label: 'sac', kind: 'inconnu', factorKg: null, note: 'Équivalence inconnue : préciser le poids (ex. sac de 25 kg, sac de 50 kg).' },
  gobelet: { label: 'gobelet', kind: 'inconnu', factorKg: null, note: 'Équivalence inconnue : le gobelet varie selon le marché.' },
  sakombi: { label: 'sakombi (paquet)', kind: 'inconnu', factorKg: null, note: 'Équivalence inconnue : le sakombi varie selon le vendeur.' },
  tas: { label: 'tas', kind: 'inconnu', factorKg: null, note: 'Équivalence inconnue : le tas varie selon le marché.' },
  unite: { label: 'pièce', kind: 'unite', factorKg: null },
  service: { label: 'service', kind: 'unite', factorKg: null },
};

function unit(unitCode) {
  return UNITS[unitCode] || UNITS.unite;
}

/* Prix par kg si l'unité a une équivalence masse connue, sinon null. */
function pricePerKg(priceCdf, unitCode, quantity = 1) {
  const u = UNITS[unitCode];
  if (!u || !u.factorKg) return null;
  return priceCdf / (u.factorKg * quantity);
}

/* Deux unités sont comparables si même genre avec facteurs connus,
 * ou strictement identiques (y compris genres inconnus). */
function comparable(a, b) {
  if (a === b) return true;
  const ua = UNITS[a], ub = UNITS[b];
  if (!ua || !ub) return false;
  if (ua.kind === 'masse' && ub.kind === 'masse') return true;
  if (ua.kind === 'volume' && ub.kind === 'volume') return true;
  return false;
}

module.exports = { UNITS, unit, comparable, pricePerKg };
