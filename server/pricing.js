/* JustePrix — agrégation des prix : trouvé vs estimation, médiane/min/max,
 * filtre des valeurs aberrantes (IQR), niveau de confiance, mention
 * « Ancien » dès 30 jours (règle produit). Aucun prix n'est inventé ici. */

const { unit, pricePerKg } = require('./units');

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function daysSince(dateStr) {
  if (!dateStr) return Infinity;
  const d = new Date(dateStr);
  if (isNaN(d)) return Infinity;
  return (Date.now() - d.getTime()) / (1000 * 60 * 60 * 24);
}

function monthsSince(dateStr) { return daysSince(dateStr) / 30.44; }

/* Filtre IQR : écarte les valeurs aberrantes (x1.5 autour des quartiles). */
function filterOutliers(values) {
  if (values.length < 4) return values;
  const s = [...values].sort((a, b) => a - b);
  const q1 = s[Math.floor(s.length * 0.25)];
  const q3 = s[Math.floor(s.length * 0.75)];
  const iqr = q3 - q1;
  const lo = q1 - 1.5 * iqr, hi = q3 + 1.5 * iqr;
  return values.filter(v => v >= lo && v <= hi);
}

function confidence(sourcesCount, maxAgeMonths) {
  if (sourcesCount >= 3 && maxAgeMonths <= 3) return 'élevé';
  if (sourcesCount >= 2 && maxAgeMonths <= 6) return 'moyen';
  return 'faible';
}

/* Convertit une offre vers l'unité demandée si possible ; sinon null.
 * Conversion correcte masse->masse et volume->volume, via le prix au kg/litre.
 * Pas de facteur inventé entre genres différents (ex. sac -> litre). */
function normalizeToRequested(offer, wantedUnit, wantedQty) {
  if (offer.unitCode === wantedUnit) {
    return offer.quantity === wantedQty ? offer.valueCdf : (offer.valueCdf / offer.quantity) * wantedQty;
  }
  const uo = unit(offer.unitCode), uw = unit(wantedUnit);
  if (uo.kind === 'masse' && uw.kind === 'masse') {
    const perKg = offer.valueCdf / (uo.factorKg * offer.quantity);
    return perKg * uw.factorKg * wantedQty;
  }
  if (uo.kind === 'volume' && uw.kind === 'volume') {
    const perL = offer.valueCdf / ((uo.factorL || 1) * offer.quantity);
    return perL * (uw.factorL || 1) * wantedQty;
  }
  return null; // genres différents -> non comparable, écartée honnêtement
}

/* Construit le résultat complet d'une recherche. */
function buildResult({ article, unitCode, quantity, location, offers, rate }) {
  const notes = [];
  const u = unit(unitCode);
  if (u.kind === 'inconnu') notes.push(u.note);

  // 1) Prix trouvés : offres du lieu demandé (WFP même marché, commerçants, contributions, web local)
  const found = offers.filter(o => o.sameLocation);
  // 2) Estimation : offres d'autres marchés de RDC ou du web
  const elsewhere = offers.filter(o => !o.sameLocation);

  const chosen = found.length ? found : elsewhere;
  if (!chosen.length) {
    return {
      status: 'pas_de_donnee',
      article, unitCode, quantity, location,
      rate,
      message: 'Prix non disponible : aucune donnée fiable pour cet article / cette unité / ce lieu. Aucun prix n\u2019a été inventé. Essayez une autre unité (ex. kg), consultez les boutiques des commerçants, ou proposez un prix vous-même.',
      notes,
    };
  }

  const isEstimation = found.length === 0;
  if (isEstimation) {
    const cities = [...new Set(chosen.map(o => o.market))].slice(0, 5).join(', ');
    notes.push('Aucun prix direct trouvé à ' + location + '. Estimation à partir d\u2019autres sources (' + cities + ').');
    notes.push('Hypothèses : transport et taxes locaux non ajustés automatiquement (pas de série publique fiable). Le prix réel à ' + location + ' peut différer.');
  }

  // Conversion vers l'unité demandée, en écartant les non comparables
  const converted = [];
  for (const o of chosen) {
    const v = normalizeToRequested(o, unitCode, quantity);
    if (v === null) {
      notes.push('Source ignorée (unité non comparable) : ' + (o.source?.name || 'inconnue'));
      continue;
    }
    const ageDays = daysSince(o.date);
    // Règle produit : mention « Ancien » au-delà de 30 jours
    if (ageDays > 30) notes.push('Prix « Ancien » (plus de 30 jours, ' + o.date + ') — à considérer avec prudence : ' + (o.source?.name || 'source'));
    if (o.dateIsConsultation) notes.push('Prix web sans date de publication : daté du jour de consultation (' + o.date + ') : ' + (o.source?.name || ''));
    converted.push({ value: v, offer: o, ageDays });
  }
  if (!converted.length) {
    return {
      status: 'pas_de_donnee',
      article, unitCode, quantity, location, rate,
      message: 'Prix non disponible : les sources trouvées utilisent des unités non équivalentes.',
      notes,
    };
  }

  // Dédoublonnage par (source, date) puis filtre des aberrations
  const seen = new Set();
  const dedup = converted.filter(x => {
    const k = (x.offer.source?.name || '') + '|' + (x.offer.date || '');
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
  const kept = filterOutliers(dedup.map(x => x.value));
  const keptOffers = dedup.filter(x => kept.includes(x.value));
  const removed = dedup.length - keptOffers.length;
  if (removed > 0) notes.push(removed + ' valeur(s) aberrante(s) écartée(s).');

  const values = keptOffers.map(x => x.value);
  const min = Math.min(...values), max = Math.max(...values), med = median(values);
  const maxAgeDays = Math.max(...keptOffers.map(x => x.ageDays));
  const maxAgeMonths = maxAgeDays / 30.44;

  if (isEstimation) {
    notes.push('Calcul : médiane des prix convertis dans l\u2019unité demandée = ' + Math.round(med) + ' CDF (médiane sur ' + values.length + ' observation(s)).');
  }

  return {
    status: isEstimation ? 'estimation' : 'trouve',
    article, unitCode, quantity, location,
    price: {
      minCdf: min, medianCdf: med, maxCdf: max,
      minUsd: min / rate.value, medianUsd: med / rate.value, maxUsd: max / rate.value,
    },
    rate: { value: rate.value, date: rate.date, source: rate.source },
    confidence: confidence(keptOffers.length, maxAgeMonths),
    stale: maxAgeDays > 30, /* mention « Ancien » au-delà de 30 jours */
    sources: keptOffers.map(x => ({
      name: x.offer.source.name, url: x.offer.source.url, date: x.offer.date,
      kind: x.offer.kind, // wfp | commercant | utilisateur | web
    })),
    notes,
  };
}

module.exports = { buildResult, median, filterOutliers };
