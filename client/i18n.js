/* JustePrix — traductions FR / Lingala (interface uniquement). */

const I18N = {
  fr: {
    appName: 'JustePrix', tagline: 'Les vrais prix en RDC',
    search: 'Rechercher', article: 'Article', quantity: 'Quantité',
    unit: 'Unité', place: 'Lieu', loading: 'Recherche en cours…',
    found: 'Prix trouvé', estimate: 'Estimation', noData: 'Pas de donnée fiable',
    min: 'Minimum', median: 'Médian', max: 'Maximum', sources: 'Sources',
    confidence: 'Confiance', high: 'élevée', medium: 'moyenne', low: 'faible',
    stale: 'Données anciennes', old: 'Ancien (plus de 30 jours)',
    example: 'EXEMPLE — donnée de test',
    list: 'Liste de courses', history: 'Historique', contribute: 'Contribuer',
    settings: 'Réglages', merchant: 'Commerçant', login: 'Connexion',
    register: 'Inscription', plans: 'Abonnements', offline: 'Hors connexion',
    notes: 'Notes', rate: 'Taux', save: 'Enregistrer', total: 'Total estimé',
  },
  ln: {
    appName: 'JustePrix', tagline: 'Ntalo ya Solo na RD Congo',
    search: 'Luká', article: 'Article', quantity: 'Motango',
    unit: 'Unite', place: 'Esika', loading: 'Ozali koluka…',
    found: 'Ntalo ya solo', estimate: 'Banoki ya ntalo', noData: 'Ntalo ya solo ezali te',
    min: 'Ya se', median: 'Ya katikati', max: 'Ya monene', sources: 'Banzela ya nsango',
    confidence: 'Bombiki', high: 'ya makasi', medium: 'ya kati', low: 'ya moke',
    stale: 'Ntalo ya kala', old: 'Ya kala (mikolo 30 koleki)',
    example: 'EXEMPLE — donnee ya teste',
    list: 'Liste ya biloko ya kosomba', history: 'Makambo ya kala', contribute: 'Kopesa ntalo',
    settings: 'Bobongisi', merchant: 'Moko ya mombongo', login: 'Kokota',
    register: 'Kokoma membre', plans: 'Ba abonnement', offline: 'Ezali na connexion te',
    notes: 'Maloba ya ntina', rate: 'Taux', save: 'Kobomba', total: 'Motango nyonso (banoki)',
  },
};

function t(key) {
  const lang = localStorage.getItem('lang') || 'fr';
  return (I18N[lang] && I18N[lang][key]) || I18N.fr[key] || key;
}
