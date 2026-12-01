/* JustePrix — données EXEMPLE (30 produits fictifs) pour tester l'app.
 * ⚠️ TOUS ces produits sont marqués « EXEMPLE » : ce sont des données de
 * démonstration, PAS des prix réels. À supprimer avant la mise en ligne.
 * Lancer : npm run seed:exemple */

const bcrypt = require('bcryptjs');
const store = require('../store');

const PRODUITS = [
  /* alimentation */
  ['Riz parfumé importé', 'alimentation', 'sac25', 45000],
  ['Farine de maïs', 'alimentation', 'sac25', 38000],
  ['Farine de maïs', 'alimentation', 'kg', 1800],
  ['Sucre blanc', 'alimentation', 'kg', 2800],
  ['Huile végétale', 'alimentation', 'L', 4500],
  ['Sel de cuisine', 'alimentation', 'kg', 1000],
  ['Lait en poudre 400 g', 'alimentation', 'unite', 5500],
  ['Spaghetti', 'alimentation', 'kg', 2500],
  ['Haricots', 'alimentation', 'kg', 3200],
  ['Arachides', 'alimentation', 'kg', 3500],
  ['Œufs (plateau de 30)', 'alimentation', 'unite', 8000],
  ['Poulet vivant', 'alimentation', 'kg', 9000],
  ['Poisson frais', 'alimentation', 'kg', 7000],
  ['Makala (charbon de bois)', 'énergie', 'sac', 12000],
  ['Pommes de terre', 'alimentation', 'kg', 2000],
  ['Oignons', 'alimentation', 'kg', 1500],
  ['Tomates', 'alimentation', 'kg', 2000],
  ['Bananes plantains', 'alimentation', 'tas', 5000],
  ['Chikwangue', 'alimentation', 'unite', 500],
  ['Eau minérale 1,5 L', 'alimentation', 'unite', 1000],
  /* hygiène et beauté */
  ['Savon de toilette', 'hygiène et beauté', 'unite', 1500],
  ['Savon de ménage', 'hygiène et beauté', 'unite', 2000],
  ['Shampooing', 'hygiène et beauté', 'unite', 6500],
  ['Papier hygiénique', 'hygiène et beauté', 'unite', 2500],
  /* ménage */
  ['Poudre à laver 500 g', 'autres', 'unite', 3000],
  ['Bougie', 'autres', 'unite', 500],
  /* électronique */
  ['Écouteurs filaires', 'électronique (TV, téléphones, accessoires)', 'unite', 5000],
  ['Ampoule LED', 'électronique (TV, téléphones, accessoires)', 'unite', 3500],
  /* carburant */
  ['Essence (station-service)', 'transport (moto, vélo, pièces)', 'L', 3000],
  /* services */
  ['Coupure de cheveux (salon)', 'autres', 'unite', 3000],
];

(async () => {
  if (store.findMerchantByPhone('00000000000')) {
    console.log('Données EXEMPLE déjà présentes — rien à faire.');
    return;
  }
  const passwordHash = await bcrypt.hash('exemple123', 10);
  const m = store.createMerchant({
    nom: 'EXEMPLE', postnom: 'EXEMPLE', prenom: 'Boutique',
    telephone: '00000000000', whatsapp: '00000000000',
    shopType: 'alimentation',
    shopName: 'Boutique EXEMPLE (données de test)',
    address: 'Kinshasa — EXEMPLE', passwordHash,
  });
  for (const [name, category, unitCode, priceCdf] of PRODUITS) {
    store.createProduct({
      merchantId: m.id,
      name: name + ' — EXEMPLE',
      category, unitCode, priceCdf,
      note: 'Donnée fictive EXEMPLE — ne pas utiliser comme prix réel.',
      location: 'Kinshasa',
    });
  }
  console.log('✔ 30 produits EXEMPLE créés pour la boutique id ' + m.id);
  console.log('⚠ Supprimez ces données avant la mise en ligne (rm server/data/db.json).');
})();
