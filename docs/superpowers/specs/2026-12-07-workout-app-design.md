# Diaita — app de suivi entraînement, alimentation et corps — Design

Nom : **Diaita** (δίαιτα, « mode de vie » : chez Hippocrate, l'alimentation et l'exercice réunis). Adresse : `ruentos.github.io/diaita/`.

Date : 2026-12-07 · Statut : brouillon à valider

## 1. Intention

Aujourd'hui tout est « dans la tête » : pas d'historique, pas de vue d'ensemble. L'app doit **rendre visible ce que je fais réellement** : entraînement (muscu + cardio), alimentation, poids et mensurations. Objectif personnel : se reprendre sérieusement en main.

Principe directeur, partout dans l'app : **le prévu et le fait sont séparés**. On planifie (programme, repas de la semaine), puis on valide ou corrige ce qui s'est vraiment passé. L'écart entre les deux est l'information.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
- App complète dès la première version livrée : programmes, séances muscu, cardio, pas, repas, poids, mensurations, statistiques, export.
- Utilisable à la salle sans réseau, sur téléphone, installée sur l'écran d'accueil.
- Saisie minimale : tout est pré-rempli, on valide d'un tap et on ne corrige que l'écart.
- Calories : maintien estimé, consommé, dépensé, bilan — par jour, semaine, mois.

**Non-objectifs**
- Pas de macros (calories seulement).
- Pas de pesée des aliments au gramme, pas de base d'aliments exhaustive, pas de scan de code-barres.
- Pas de RPE, tempo, supersets.
- Pas de synchronisation multi-appareils, pas de compte, pas de serveur.
- Pas de lecture automatique des pas / Santé / montre (impossible pour une app web) : saisie manuelle.
- Pas de photos de progression (peut-être plus tard).

**Anti-objectifs** (échec même si « ça marche »)
- Une saisie en séance lente ou fastidieuse avec les mains moites.
- Des calories comptées deux fois (pas du tapis comptés dans les pas ET dans la séance).
- Perdre ses données (changement de téléphone, nettoyage du navigateur).
- Des chiffres présentés comme précis alors qu'ils sont estimés.

## 3. Contraintes

- Même famille que les autres apps du propriétaire (Éclipse, Méandre, échecs) : app web installable (PWA), publiée sur GitHub Pages (`ruentos.github.io/<nom>/`), « Ajouter à l'écran d'accueil ».
- Hors connexion complet (service worker, cache-first).
- Données uniquement sur le téléphone. Le dépôt GitHub est public mais ne contient que le code.
- Interface en français, unités métriques, virgule décimale.
- Téléphone cible : **Android** (Chrome). Tester en priorité sur Chrome Android, avec l'installation via « Ajouter à l'écran d'accueil » / « Installer l'application ».

## 4. Approches envisagées

| | Approche | Verdict |
|---|---|---|
| A | Un seul `index.html` comme Éclipse | Écartée : l'app dépasserait 10 000 lignes, pénible à faire évoluer. |
| **B** | **Vite + modules JS, IndexedDB, PWA sur GitHub Pages (comme l'app d'échecs)** | **Retenue** par le propriétaire : découpage par module, base locale solide pour des mois d'historique, même mode de publication. |
| C | B + synchronisation Supabase | Écartée : compte, conflits hors ligne, données de santé sur serveur, sans besoin réel (un seul téléphone). Ajoutable plus tard sur B. |

## 5. Ce qui a été décidé

### 5.1 Navigation
Cinq onglets en bas : **Accueil · Séances · Repas · Corps · Stats**. Réglages et sauvegarde accessibles depuis l'accueil (icône).

### 5.2 Accueil (sans rien toucher)
Ordre, selon la maquette B retenue :
1. **Séance du jour** en grand bloc mis en avant (dégradé corail) : nom, contenu (« 6 exos + tapis 20' »), durée estimée, bouton **Commencer**. Jour de repos : indiqué simplement.
2. **Calories** : consommé / cible, barre, dépensé, bilan. Lien vers le prochain repas prévu à valider.
3. **Poids** (dernière pesée + évolution vs semaine précédente) et **Pas** (saisis / objectif du jour), côte à côte.
4. **Cardio de la semaine** : minutes faites / objectif, barre, bouton **+ Cardio**.
5. Rappels contextuels : « Pesée prévue lundi », « Sauvegarde de plus de 14 jours ».

### 5.3 Programmes et rotation
- Un programme = une liste ordonnée de séances types (ex. Push A, Pull A, Legs A…). **Rotation** : la séance du jour est la suivante dans la liste après la dernière faite, quel que soit le jour. Possibilité de sauter / choisir une autre séance.
- Séance type = suite d'éléments : exercices de muscu et blocs de cardio (début ou fin de séance).
- **Exercice muscu prévu** : exercice, nombre de séries, reps, poids. Même cible pour toutes les séries par défaut, possibilité de poids/reps différents par série (pyramide).
- **Bloc cardio prévu** : voir 5.5.

### 5.4 Séance muscu en cours
- Chaque série pré-remplie (dernière performance, sinon cible). Valider d'un tap si identique, sinon corriger reps/poids.
- Chrono de repos qui démarre à la validation d'une série (durée par défaut réglable, ajustable par exercice).
- Ajouter / retirer une série ou un exercice en cours de séance ; note libre par séance.
- Fin de séance : récap prévu vs fait, records battus (petite célébration).
- **Séance sautée** : enregistrée comme « sautée » (date + séance), et la rotation passe à la suivante. Elle compte comme non faite dans l'adhérence. *(choix de Claude)*
- **Objectif de séances par semaine** : réglage global (ex. 4), qui sert à l'adhérence. *(choix de Claude)*
- **Records détectés** : poids max par exercice, meilleure série (1RM estimé, formule d'Epley).
- **Suggestion de progression** : si toutes les reps sont faites deux séances de suite, proposer d'augmenter la charge.

### 5.5 Cardio
Trois choses distinctes :

**a) Pas quotidiens**
- Objectif quotidien avec **paliers progressifs** (ex. 10 000 → 15 000, +1 000 toutes les deux semaines). Le départ, la date de départ, la cible finale, le palier et le rythme sont réglables. La montée suit le calendrier, avec un bouton « garder le palier actuel » pour la mettre en pause. *(choix de Claude)*
- Saisie manuelle du total du jour (recopié depuis le téléphone).
- **Pas du tapis retirés** : le téléphone est dans la poche pendant le tapis, donc les pas estimés des séances tapis/course (distance ÷ longueur de foulée) sont soustraits des pas du jour pour le calcul des calories (pas d'affichage trompeur : on montre les pas saisis, la déduction se voit dans le détail des calories).

**b) Séances tapis / course (prévues dans le programme ou libres)**
- Une séance = **suite de segments** : durée, vitesse (km/h), pente (% , 0 par défaut).
- **Blocs répétés** pour l'alterné : `N × (segment / segment)`.
- Distance calculée à partir des segments, **corrigeable** avec la valeur affichée par la machine.
- Types : marche inclinée, course, marche extérieure, séance « distance ».
- **Séance distance** : objectif en km au lieu d'une durée ; suivi du temps et de l'allure d'une fois sur l'autre.
- Prévu vs fait comme pour la muscu.

**c) Cardio libre** (marche en ville, footing un jour de repos) : ajouté depuis l'accueil, hors rotation.

**Objectif hebdomadaire cardio** : en minutes (prévu + libre comptent). Les pas n'entrent pas dans ces minutes.

### 5.6 Alimentation
- **Plan de la semaine** : grille 7 jours × moments (petit-déj, déjeuner, collation, dîner ; moments modifiables). Bouton « recopier la semaine dernière ».
- **Calories seulement.** Trois façons de les obtenir, sans pesée :
  1. *Produit emballé* : kcal/100 g + poids net saisis une fois, puis portion (« tout », « ½ », « ¼ », ou une fraction libre).
  2. *Aliment courant sans étiquette* : liste intégrée d'aliments en portions (« 1 pomme moyenne ≈ 80 kcal », « ¼ baguette ≈ 230 kcal », « 1 œuf ≈ 75 kcal »…), extensible par l'utilisateur.
  3. *Plat maison / restaurant* : estimation tapée directement.
- Chaque plat ou produit saisi est mémorisé et réutilisable en un tap (bibliothèque perso).
- **Réel** : chaque repas prévu est validé tel quel, ou marqué **remplacé**, **ajouté** (extra), **retiré** (sauté / pas fini), **écart** (avec note facultative). Compteur d'écarts par semaine.

### 5.7 Calories : les chiffres
*(Formules précisées après relecture — choix de Claude, à valider.)*
- **Maintien de base** = métabolisme de base (Mifflin-St Jeor : âge, sexe, taille saisis une fois, poids = dernière pesée) × 1,2. Le facteur 1,2 couvre la vie quotidienne hors pas. *(Modifié le 8 déc. 2026 à la demande de l'utilisateur : plus de seuil de 4 000 pas.)*
- **Pas** : tous les pas du podomètre, après retrait des pas estimés des séances de cardio notées (marche inclinée, course, distance), ajoutent des calories. La marche ordinaire ne se saisit pas en cardio : seulement via le total de pas. Coût net de la marche ≈ 0,5 kcal × kg × km. Longueur de foulée par défaut = taille × 0,415 (réglable).
- **Séances cardio** : coût **net** (au-dessus du repos) par les équations ACSM marche/course, segment par segment, avec vitesse et pente.
- **Séances muscu** : coût net ≈ (MET 5 − 1) × kg × heures, réglable, affiché « ≈ ».
- **Dépensé du jour** = maintien de base + pas + cardio + muscu. C'est le chiffre « Dépensé » de l'accueil.
- **Consommé** = somme des repas réels.
- **Cible de calories** = maintien de base − déficit choisi (réglage, ex. 500). Fixe dans la journée, c'est le « / 2 300 » de l'accueil. Le sport ne relève pas la cible : il creuse le bilan.
- **Bilan** = consommé − dépensé du jour (négatif = déficit).
- MET muscu, foulée sont dans un écran « Réglages avancés ».
- Vues : jour, semaine, mois.
- **Recalibrage** : après 3-4 semaines de pesées, comparer le bilan cumulé à l'évolution réelle du poids et proposer un maintien corrigé.
- Toute valeur estimée est signalée comme telle (« ≈ »).

### 5.8 Corps
- **Pesée hebdomadaire**, jour fixe réglable (ex. lundi matin). Rappel sur l'accueil tant qu'elle n'est pas faite. Courbe semaine par semaine (pas de moyenne lissée 7 jours).
- **Mensurations toutes les deux semaines**, le jour de la pesée : taille, hanches, poitrine, bras, cuisse ; chacune facultative. Rappel de méthode (même endroit, même moment, à jeun).
- **Lecture croisée en règles fixes**, toujours sur une tendance de 4 semaines (au moins 2 mesures) et jamais sur une mesure isolée. Les seuils sont choisis par le constructeur, par exemple ±1 cm de taille et ±0,5 kg. *(choix de Claude)*
- **Lecture croisée en clair** : ex. « Poids stable sur 4 semaines, tour de taille −2 cm, bras +0,5 cm : tu perds du gras et tu prends du muscle. » Alerte si le tour de taille monte.

### 5.9 Stats
- Progression par exercice (charge, meilleure série, 1RM estimé) et liste des records.
- Adhérence : séances faites vs prévues (nombre de séances par semaine cible), cardio minutes vs objectif, pas vs objectif, repas conformes vs écarts.
- Calories : maintien / consommé / dépensé / bilan par semaine et mois.
- Poids et mensurations dans le temps.

### 5.10 Données et sauvegarde
- Stockage IndexedDB sur le téléphone, avec demande de stockage persistant (`navigator.storage.persist()`).
- **Historique figé** : une séance ou un repas enregistré garde une copie de ses valeurs (exercice, cible, kcal). Modifier ensuite un programme, un plat ou un aliment ne change pas le passé. *(choix de Claude)*
- **Saisie à posteriori** : on peut remplir ou corriger un jour passé (oubli de la veille). *(choix de Claude)*
- **Export / import JSON** en un bouton (changement de téléphone). Rappel si dernière sauvegarde > 14 jours.
- **Export CSV** de l'historique.
- **« Bilan pour Claude »** (facultatif) : copie dans le presse-papier un résumé texte de la semaine ou du mois, à coller dans une conversation pour analyse.

### 5.11 Look
Direction **B · Ardoise & corail**, sombre :
- Fond `#171B22`, cartes `#222833`, texte `#EDEFF2`, accent corail `#FF7A59`, dégradé du bloc séance `#FF7A59 → #E0475C`.
- Gros chiffres, gros boutons (usage en salle, mains moites), cibles tactiles ≥ 48 px.
- Maquette de référence : `.superpowers/brainstorm/1502-1796683684/content/look-accueil.html` (option B).

## 6. Laissé au constructeur
- Structure exacte des modules et du schéma IndexedDB (prévoir un numéro de version de schéma et des migrations).
- Choix de la librairie de graphiques (ou SVG maison) et du wrapper IndexedDB.
- Service worker (manuel comme Éclipse ou plugin Vite), avec numéro de version à incrémenter.
- Contenu initial de la liste d'aliments courants et de la liste d'exercices proposés (avec ajout libre).
- Icônes de l'app (dans le look corail).
