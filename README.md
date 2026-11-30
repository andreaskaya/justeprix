# 🛒 JustePrix — les vrais prix en RDC

Application web mobile (**PWA**) qui affiche les prix des aliments, produits et services en République Démocratique du Congo. **Lieu par défaut : Kinshasa** (modifiable).

> **Règle d'or : aucun prix n'est jamais inventé.** Les résultats sont soit « Prix trouvé » (source datée, cliquable), soit « Estimation » (calcul et hypothèses affichés), soit « Pas de donnée fiable ».

## ✨ Fonctions

- 🔍 **Recherche de prix** : article + quantité + unité (kg, litre, sac 25/50 kg, gobelet, sakombi, tas…) + lieu
- 📊 Résultat : **min / médian / max en CDF et USD** (taux de la Banque Centrale du Congo + date), niveau de confiance, avertissement si données > 3 mois
- 🏪 **Commerçants** : inscription gratuite, vitrine publique, produits, commandes. **Pour vendre : abonnement Premium ou VIP obligatoire.**
- 👤 **Clients** : sans inscription ; nom, postnom, prénom et adresse demandés uniquement pour une livraison
- 💳 **Abonnements** : Économique 2,2 USD — **Premium 7,5 USD** (vente, 50 produits) — **VIP 20 USD** (illimité, SMS, stats). Plan gratuit : 10 recherches/jour.
- 🧾 **Taxe plateforme** : après **15 USD de ventes cumulées** par vendeur, **2 % par vente, plafonnés à 2 USD**
- ✋ **Contributions de prix** par les utilisateurs, toujours identifiées comme telles
- 📝 Liste de courses avec total estimé, 🕓 historique, 📴 consultation hors-ligne des dernières recherches
- 🇫🇷 Interface en **français et lingala**

## 🔎 Sources de prix (ordre de priorité)

1. **Commerçants et contributions locales** (base de données de l'app)
2. **PAM/WFP — prix alimentaires RDC** ([HDX](https://data.humdata.org/dataset/wfp-food-prices-for-democratic-republic-of-the-congo), CSV, CC BY-IGO) — Kinshasa d'abord, puis estimation depuis d'autres marchés de RDC
3. **Taux de change** : [Banque Centrale du Congo](https://www.bcc.cd/marche-des-changes/cours-de-change) (mis en cache 24 h)

Si aucune source fiable : « **Pas de donnée fiable** ». Les unités non équivalentes sont écartées (gobelet, sakombi et tas n'ont pas d'équivalence officielle en kg/litre — l'app le dit au lieu d'inventer un facteur).

## 🚀 Installation en local (test)

```bash
git clone https://github.com/andreaskaya/justeprix.git
cd justeprix/server
cp .env.example .env        # puis éditer SECRET et ADMIN_TOKEN
npm install
```

**Données WFP (pour avoir de vrais prix alimentaires) :**

1. Ouvrir <https://data.humdata.org/dataset/wfp-food-prices-for-democratic-republic-of-the-congo>
2. Télécharger le CSV « Food prices data » (~12 Mo)
3. Le poser en `server/data/wfp-raw.csv`, puis :

```bash
npm run fetch:wfp           # produit server/data/wfp-data.json (12 derniers mois)
npm start                   # http://localhost:3000
```

Sans ce fichier, l'app fonctionne quand même (commerçants + contributions) mais affichera « Pas de donnée fiable » pour les aliments — c'est le comportement honnête attendu.

Pour tester les abonnements sans validation manuelle : `ALLOW_AUTO_SUB=1 npm start`.

## 📱 Installer sur un téléphone Android (test local)

1. Téléphone et ordinateur sur le **même Wi-Fi**.
2. Trouver l'IP de l'ordinateur : `ipconfig` (Windows) ou `ip addr` (Linux/Mac).
3. Lancer `npm start`, puis sur le téléphone ouvrir `http://IP-ORDINATEUR:3000`.
4. Dans Chrome : menu **⋮ → « Ajouter à l'écran d'accueil »** → l'app s'installe comme une vraie application avec son icône.
5. Une fois installée, les dernières recherches restent consultables **hors connexion** (service worker + cache).

## 🌍 Mettre en ligne (gratuit)

1. **Backend** : compte sur [Render.com](https://render.com) → New Web Service → dépôt GitHub `justeprix` → Root Directory `server`, Build `npm install`, Start `npm start`. Variables `SECRET` et `ADMIN_TOKEN` à définir dans le tableau de bord.
2. **WFP** : régler `WFP_CSV_URL` sur l'URL du CSV HDX et lancer `npm run fetch:wfp` (une action planifiée suffit).
3. **Persistance** : le disque de Render gratuit est éphémère — en production, remplacer `server/store.js` par Supabase/PostgreSQL (l'interface du module est déjà isolée pour ça).
4. L'URL Render sert aussi la PWA en HTTPS → sur Android, « Ajouter à l'écran d'accueil ».

## 🧪 Tests prévus (avec le CSV WFP chargé)

| Article | Unité | Résultat attendu |
|---|---|---|
| Riz | sac de 25 kg | Prix trouvé ou estimation (marchés WFP, Kinshasa en priorité) |
| Farine de maïs | 1 kg | Idem |
| Huile végétale | 1 L | Idem (si WFP publie l'huile au litre) |
| Makala | 1 sac | Estimation ou « Pas de donnée fiable » — l'app le dira honnêtement |
| Ciment | sac de 50 kg | « Pas de donnée fiable » sauf si un commerçant le propose |

## 🗂️ Structure

```
justeprix/
├── client/   # PWA : index.html, app.js, style.css, sw.js, manifest.json, i18n.js, icons/
└── server/   # API Express : server.js, store.js, plans.js, units.js, pricing.js, bcc.js, wfp.js, scripts/
```

## ⚖️ Licence

MIT — voir [LICENSE](LICENSE). Données PAM/WFP : CC BY-IGO (mention de la source obligatoire, affichée dans chaque résultat).
