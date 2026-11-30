/* JustePrix — plans d'abonnement commerçants et taxe plateforme.
 * Prix Premium et VIP fixés par Andreas : 7,5 USD et 20 USD.
 * Conversion CDF indicative au taux BCC (à actualiser via /api/rate). */

const PLANS = {
  gratuit: {
    code: 'gratuit', label: 'Gratuit', priceUsd: 0, priceCdf: 0,
    sell: false, maxProducts: 0, vitrine: false, verified: false,
    priority: false, sms: false, stats: false,
    searchPerDay: 10, listMax: 10, historyDays: 7,
  },
  economique: {
    code: 'economique', label: 'Économique', priceUsd: 2.2, priceCdf: 5000,
    sell: false, maxProducts: 0, vitrine: true, verified: false,
    priority: false, sms: false, stats: false,
    searchPerDay: Infinity, listMax: Infinity, historyDays: Infinity,
  },
  premium: {
    code: 'premium', label: 'Premium', priceUsd: 7.5, priceCdf: 16957,
    sell: true, maxProducts: 50, vitrine: true, verified: true,
    priority: false, sms: false, stats: false,
    searchPerDay: Infinity, listMax: Infinity, historyDays: Infinity,
  },
  vip: {
    code: 'vip', label: 'VIP', priceUsd: 20, priceCdf: 45219,
    sell: true, maxProducts: Infinity, vitrine: true, verified: true,
    priority: true, sms: true, stats: true,
    searchPerDay: Infinity, listMax: Infinity, historyDays: Infinity,
  },
};

/* Taxe plateforme : dès qu'un vendeur a réalisé au moins 15 USD de ventes
 * cumulées, une commission de 2 % s'applique à chaque vente,
 * plafonnée à 2 USD par vente. */
const TAX = { thresholdUsd: 15, rate: 0.02, capUsd: 2 };

module.exports = { PLANS, TAX };
