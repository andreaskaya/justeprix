/* JustePrix — plans d'abonnement commerçants.
 * Basique : GRATUIT — 2 articles en boutique, 5 recherches/jour, sans recherche web.
 * Plans payants : Économique, Premium, VIP — chacun avec ses fonctionnalités payantes.
 * Prix fixés par Andreas : Économique 2,2 USD — Premium 7,5 USD — VIP 20 USD.
 * Conversion CDF indicative au taux BCC (actualisée via /api/rate). */

const PLANS = {
  basique: {
    code: 'basique', label: 'Basique (gratuit)', priceUsd: 0, priceCdf: 0,
    sell: true, maxProducts: 2, vitrine: false, verified: false,
    priority: false, sms: false, stats: false,
    webSearch: false, compare: false, fullHistory: false,
    searchPerDay: 5, listMax: 10, historyDays: 7,
  },
  economique: {
    code: 'economique', label: 'Économique', priceUsd: 2.2, priceCdf: 5000,
    sell: true, maxProducts: 10, vitrine: true, verified: false,
    priority: false, sms: false, stats: false,
    webSearch: true, compare: true, fullHistory: true,
    searchPerDay: 30, listMax: Infinity, historyDays: Infinity,
  },
  premium: {
    code: 'premium', label: 'Premium', priceUsd: 7.5, priceCdf: 16957,
    sell: true, maxProducts: 50, vitrine: true, verified: true,
    priority: false, sms: false, stats: true,
    webSearch: true, compare: true, fullHistory: true,
    searchPerDay: 100, listMax: Infinity, historyDays: Infinity,
  },
  vip: {
    code: 'vip', label: 'VIP', priceUsd: 20, priceCdf: 45219,
    sell: true, maxProducts: Infinity, vitrine: true, verified: true,
    priority: true, sms: true, stats: true,
    webSearch: true, compare: true, fullHistory: true,
    searchPerDay: Infinity, listMax: Infinity, historyDays: Infinity,
  },
};

/* Taxe plateforme : dès qu'un vendeur a réalisé au moins 15 USD de ventes
 * cumulées, une commission de 2 % s'applique à chaque vente,
 * plafonnée à 2 USD par vente. */
const TAX = { thresholdUsd: 15, rate: 0.02, capUsd: 2 };

module.exports = { PLANS, TAX };
