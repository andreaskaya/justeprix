# JustePrix — les vrais prix en RDC

Site web (**PWA installable**) qui affiche les prix des aliments, produits et services en République Démocratique du Congo. **Lieu par défaut : Kinshasa** (extensible à d'autres villes).

> **Règle d'or : aucun prix n'est jamais inventé.** Les résultats sont soit « Prix trouvé » (source datée, cliquable), soit « Estimation » (calcul et hypothèses affichés, fourchette min-max, niveau de confiance), soit « **Prix non disponible** ». Mention « Ancien » dès que la donnée a plus de **30 jours**.

## Fonctions

- **Recherche de prix** : article + quantité + unité (kg, litre, sac 25/50 kg, gobelet, sakombi, tas…) + lieu
- Résultat : **min / médian / max en CDF et USD** (taux Banque Centrale du Congo + date), niveau de confiance, mention « Ancien » au-delà de 30 jours
- **Recherche web + IA** (plans payants) : Serper pour chercher sur le web local congolais, IA (OpenAI ou Gemini) pour extraire les prix — jamais inventés. Cache 24 h pour limiter les coûts. Le contenu des pages est **une donnée, jamais une instruction** (protection anti-injection dans le prompt d'extraction).
- **Commerçants** : connexion **obligatoire** pour vendre. Plan Basique gratuit (2 articles, 5 recherches/jour) ; plans payants **Économique / Premium / VIP**, payables **uniquement par Mobile Money** (M-Pesa, Orange Money, Airtel Money, Afrimoney).
- **Clients** : **aucune connexion requise** pour consulter les prix et acheter (commande + chat intégrés).
- **Taxe plateforme** : après **15 USD de ventes cumulées** par vendeur, **2 % par vente, plafonnés à 2 USD**
- **Contributions de prix** par les utilisateurs (badge dédié, jamais mélangées aux sources officielles)
- Liste de courses avec total estimé, historique, consultation hors-ligne des derniers prix
- Interface en **français et lingala**

## Abonnements commerçants

| Plan | Prix/mois | Articles | Recherches/jour | Extras payants |
|---|---|---|---|---|
| **Basique** | Gratuit | **2** | **5** | — (sans recherche web, sans vitrine) |
| **Économique** | 2,2 USD | 10 | 30 | Recherche web + IA, vitrine publique, historique complet |
| **Premium** | 7,5 USD | 50 | 100 | + Badge vérifié, statistiques de vente |
| **VIP** | 20 USD | Illimité | Illimité | + Mise en avant prioritaire, notifications SMS |

Paiement : **Mobile Money uniquement**, via agrégateur (OPTGateway ou CinetPay) ou mode manuel (paiement au numéro admin + code de transaction vérifié).

## Sources de prix (ordre de priorité)

1. **Commerçants et contributions locales** (base de données de l'app)
2. **PAM/WFP — prix alimentaires RDC** ([HDX](https://data.humdata.org/dataset/wfp-food-prices-for-democratic-republic-of-the-congo), CSV, CC BY-IGO) — Kinshasa d'abord, puis estimation depuis d'autres marchés de RDC
3. **Recherche web + IA** (plans payants) : boutiques en ligne, supermarchés, annonces et médias congolais
4. **Taux de change** : [Banque Centrale du Congo](https://www.bcc.cd/marche-des-changes/cours-de-change) (cache 24 h)

Si aucune source fiable : « **Prix non disponible** ». Les unités non équivalentes sont écartées (gobelet, sakombi et tas n'ont pas d'équivalence officielle — l'app le dit au lieu d'inventer un facteur).

## Installation en local (test)

```bash
git clone https://github.com/andreaskaya/justeprix.git
cd justeprix/server
cp .env.example .env        # puis éditer SECRET et ADMIN_TOKEN
npm install
npm run seed:exemple         # 30 produits EXEMPLE (données fictives de test)
npm start                    # http://localhost:3000
```

Les 30 produits de démonstration sont tous marqués **« EXEMPLE »** — ce sont des données fictives, à supprimer avant la mise en ligne (`rm server/data/db.json`).

**Données WFP (vrais prix alimentaires) :** télécharger le CSV de <https://data.humdata.org/dataset/wfp-food-prices-for-democratic-republic-of-the-congo> vers `server/data/wfp-raw.csv`, puis `npm run fetch:wfp`. Sans ce fichier, l'app affiche honnêtement « Prix non disponible » pour les aliments non couverts par les commerçants.

**Recherche web + IA (optionnel, plans payants) :** définir dans `.env` : `SERPER_API_KEY` (≈ 1 USD / 1000 recherches, 2500 gratuites), `OPENAI_API_KEY` ou `GEMINI_API_KEY`. Cache 24 h : une même recherche n'est refacturée qu'une fois par jour.

**Paiement Mobile Money :** définir `MM_GATEWAY_*` (OPTGateway ou CinetPay) **ou** `ADMIN_MOMO_NUMBER` (mode manuel : le commerçant paie au numéro affiché puis saisit son code de transaction). Voir `.env.example`.

Pour tester les abonnements sans validation manuelle : `ALLOW_AUTO_SUB=1 npm start`.

## Installer sur un téléphone Android (test local)

1. Téléphone et ordinateur sur le **même Wi-Fi**.
2. Lancer `npm start`, puis sur le téléphone ouvrir `http://IP-ORDINATEUR:3000`.
3. Dans Chrome : menu **⋮ → « Ajouter à l'écran d'accueil »** → l'app s'installe comme une vraie application.
4. Une fois installée, les dernières recherches restent consultables **hors connexion** (service worker + cache).

## Mettre en ligne

1. **Backend** : compte sur [Render.com](https://render.com) → New Web Service → dépôt `justeprix` → Root Directory `server`, Build `npm install`, Start `npm start`. Définir `SECRET`, `ADMIN_TOKEN` (et les clés API) dans le tableau de bord — **jamais dans le code client**.
2. **WFP** : régler `WFP_CSV_URL` sur l'URL du CSV HDX et planifier `npm run fetch:wfp`.
3. **Persistance** : le disque de Render gratuit est éphémère — en production, remplacer `server/store.js` par Supabase/PostgreSQL (l'interface du module est déjà isolée pour ça).
4. L'URL Render sert la PWA en HTTPS → sur Android, « Ajouter à l'écran d'accueil ».

## Tests prévus (avec le CSV WFP chargé)

| Article | Unité | Résultat attendu |
|---|---|---|
| Riz | sac de 25 kg | Prix trouvé ou estimation (marchés WFP, Kinshasa en priorité) |
| Farine de maïs | 1 kg | Idem |
| Huile végétale | 1 L | Idem (si WFP publie l'huile au litre) |
| Makala | 1 sac | Estimation ou « Prix non disponible » — l'app le dit honnêtement |
| Ciment | sac de 50 kg | « Prix non disponible » sauf si un commerçant ou le web le propose |

Avec les données EXEMPLE seules : chaque résultat porte le badge **EXEMPLE** — jamais confondu avec un vrai prix.

## Structure

```
justeprix/
├── client/   # PWA : index.html, app.js, style.css, sw.js, manifest.json, i18n.js, icons/
└── server/   # API Express : server.js, store.js, plans.js, units.js, pricing.js, bcc.js, wfp.js,
              # websearch.js (Serper + IA), mobilemoney.js (agrégateurs), scripts/ (WFP, seed EXEMPLE)
```

## Licence

MIT — voir [LICENSE](LICENSE). Données PAM/WFP : CC BY-IGO (mention de la source obligatoire, affichée dans chaque résultat).
