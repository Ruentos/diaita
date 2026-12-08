# Diaita

Entraînement, cardio, repas et corps au même endroit, pour y voir clair.
Application web installable (PWA), hors connexion, sans compte : **les données restent sur le téléphone**.

Adresse : https://ruentos.github.io/diaita/

## Installer sur Android

1. Ouvrir l'adresse dans **Chrome**.
2. Menu ⋮ → **Ajouter à l'écran d'accueil** (ou « Installer l'application »).
3. Lancer Diaita depuis l'icône : elle s'ouvre en plein écran et marche sans réseau.

## Sauvegarder ses données

Les données vivent dans le navigateur du téléphone. Vider les données de Chrome ou changer de téléphone les efface.

- **Réglages → Exporter la sauvegarde** : télécharge `diaita-AAAA-MM-JJ.json`. À ranger dans Drive, toutes les deux semaines environ (l'accueil le rappelle après 14 jours).
- **Réglages → Importer une sauvegarde** : remplace tout par le contenu du fichier.
- **Export CSV** : séances, cardio, repas, poids et mensurations, pour Excel ou Sheets.
- **Bilan pour Claude** : un résumé texte de la semaine ou du mois, copié dans le presse-papier, à coller dans une conversation.

## Développer

```
npm install
npm run dev       # http://localhost:5173/diaita/
npm test          # tests (Vitest)
npm run build     # dist/
npm run preview   # tester la version construite, hors connexion compris
```

Le site est publié par GitHub Actions (`.github/workflows/deploy.yml`) à chaque push sur `main`.

**Mises à jour et cache.** Le build ajoute une empreinte du contenu à `VERSION` dans `dist/sw.js` : chaque mise en ligne installe un cache neuf, rien à faire à la main. N'incrémenter `VERSION` dans `public/sw.js` que si la logique du service worker change.
L'app installée récupère la nouvelle version en arrière-plan ; elle s'affiche à l'ouverture suivante.

## Calculs

Estimations, pas des mesures : maintien de base Mifflin-St Jeor × 1,2, coût net du cardio (ACSM), pas du podomètre (moins ceux des séances de cardio notées), renforcement en MET.
Après 3 semaines de repas notés et 3 pesées, l'écran Stats propose de recalibrer le maintien sur l'évolution réelle du poids.
Détails : `docs/superpowers/specs/2026-12-07-workout-app-design.md`.
