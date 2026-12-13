# Code city · 符号都市

**L'état d'une codebase, vu comme une ville.** Chaque module est une tour, chaque fichier de test une annexe, chaque dossier un îlot. Les zones fragiles s'allument en rouge, la chaîne d'imports la plus risquée est tracée en arcs jaunes, et chaque bâtiment propose une quête pour le remettre d'aplomb.

L'outil tient en deux pièces sans aucune dépendance :

- un **collecteur** Node qui lit un dépôt git et produit un `city.json` ;
- une **visionneuse** HTML/CSS/JS autonome, dans une esthétique de HUD tactique ambre inspirée de l'animation japonaise des années 90.

![Vue d'ensemble sur fuelTrack](docs/apercu.png)

---

## Sommaire

- [Pourquoi une ville](#pourquoi-une-ville)
- [Démarrage rapide](#démarrage-rapide)
- [Visite guidée](#visite-guidée)
- [Lire la ville](#lire-la-ville)
- [Les calques](#les-calques)
- [Fiches et quêtes](#fiches-et-quêtes)
- [Le collecteur](#le-collecteur)
- [Format de city.json](#format-de-cityjson)
- [La visionneuse](#la-visionneuse)
- [Limites connues](#limites-connues)
- [Feuille de route](#feuille-de-route)
- [Licence](#licence)

---

## Pourquoi une ville

Un tableau de métriques dit *combien*, rarement *où*. La métaphore urbaine donne un emplacement à chaque chiffre :

- la **hauteur** se lit instantanément : les gros modules dominent la skyline ;
- la **géographie** reflète l'arborescence : on retrouve ses dossiers comme des quartiers ;
- les **signaux** (feu, faisceaux, arcs) attirent l'œil vers ce qui demande de l'attention, sans lire une ligne.

L'objectif n'est pas un score de qualité, mais une réponse rapide à la question : *où dois-je regarder en premier ?*

## Démarrage rapide

Prérequis : **Node ≥ 20** et **git**. Rien à installer.

```bash
git clone https://github.com/jeremN/Code-city.git
cd Code-city

# Voir l'exemple fourni (fuelTrack)
npm run demo                          # → http://localhost:4173

# Analyser votre propre dépôt
node bin/code-city.mjs ../mon-projet --out city.json --name mon-projet
node bin/serve.mjs city.json          # → http://localhost:4173
```

Sans serveur : ouvrez `viewer/index.html` et déposez un `city.json` dans la page, ou passez `?src=chemin/vers/city.json` dans l'URL.

### Avec la vraie couverture de tests

Par défaut, le collecteur ne connaît que le *lien statique* entre tests et modules. Pour la couverture de lignes réelle, générez d'abord le rapport Vitest dans le projet analysé :

```bash
cd ../mon-projet
npx vitest run --coverage --coverage.reporter=json-summary
cd -
node bin/code-city.mjs ../mon-projet --out city.json
```

Le collecteur lit `coverage/coverage-summary.json` automatiquement (ou le chemin passé avec `--coverage`), et le calque Tests passe en pourcentages.

## Visite guidée

### Naviguer

Glisser pour déplacer, pincer ou molette pour zoomer, double-clic pour plonger sur un point. Les boutons `+`, `−` et `1:1` restent à portée de pouce sur mobile.

![Zoom, déplacement et sélection](docs/navigation.gif)

### Suivre la trajectoire critique

Les arcs jaunes relient, de toit en toit, la chaîne d'imports qui cumule le plus de risque. Des traînées lumineuses filent le long des arcs pour indiquer le sens ; chaque étape porte un repère `T01…T04` et une cible au sol.

![Trajectoire critique animée](docs/trajectoire.gif)

### Changer de calque

La ville reste la même ; seule la lecture change. Les compteurs de chaque calque indiquent combien de modules sont critiques.

![Passage d'un calque à l'autre](docs/calques.gif)

### Sur mobile

<img src="docs/mobile.png" alt="Visionneuse sur téléphone" width="320">

Les panneaux s'empilent sous la ville. Sur la carte, un doigt la déplace au lieu de faire défiler la page, comme une carte intégrée : posez le doigt sur un panneau pour défiler.

## Lire la ville

| Élément | Ce qu'il représente |
| --- | --- |
| **Îlot** | Un dossier : jusqu'à 3 niveaux sous `src/` (`src/app/components`), 2 ailleurs (`scripts`) |
| **Tour principale** | Un module source ; hauteur proportionnelle à `log(SLOC)` |
| **Deux blocs voisins** | Ses deux plus grosses fonctions, à l'échelle de la tour |
| **Annexe** | Ses fichiers de test ; absente s'il n'en a aucun |
| **Blocs bas en périphérie** | Fichiers non-code : config, données, assets, docs, fichiers générés |
| **Faisceau rouge clignotant** | L'un des 6 modules les plus critiques du calque actif |
| **Arcs jaunes** | La trajectoire critique (calque Risque uniquement) |
| **Étiquettes d'îlot** | Les 4 plus gros îlots, avec leur taux de modules sains dans le calque actif |
| **Ellipses blanches** | Le module sélectionné |

L'emplacement n'est pas décoratif : les îlots les plus volumineux sont placés au centre, et dans chaque îlot les plus gros modules occupent les parcelles les plus centrales. La skyline monte donc naturellement vers le cœur de la ville.

## Les calques

| Risque | Tests |
| --- | --- |
| ![Calque risque](docs/calque-risque.png) | ![Calque tests](docs/calque-tests.png) |
| **Documentation** | **Activité** |
| ![Calque documentation](docs/calque-doc.png) | ![Calque activité](docs/calque-activite.png) |

| Calque | Calcul | Stable | Attention | Critique |
| --- | --- | --- | --- | --- |
| **Risque** 危険 | `complexité × (churn + trous de tests) / 2` | ≤ 0,25 | > 0,25, ou friche (vieux et sans test) | > 0,45 |
| **Tests** 基礎 | Couverture Vitest si disponible | ≥ 60 % | 25–60 % | < 25 % |
| | sinon lien statique | testé directement | atteint par un module testé | jamais atteint |
| **Doc** 文書 | Lignes de commentaire / SLOC | ≥ 10 % | 3,75–10 % | < 3,75 % |
| **Activité** 工事 | Commits sur la fenêtre (`--window`) | calme | travaux réguliers | chantier intense |

Le « trou de tests » vaut `1 − couverture` quand elle est connue ; sinon 0,25 pour un module testé directement, 0,6 pour un module atteint indirectement, 1 pour un module jamais atteint.

Le risque reprend l'idée des *hotspots* d'Adam Tornhill (*Your Code as a Crime Scene*) : un code complexe **et** qui bouge beaucoup est l'endroit où les bugs se concentrent. On y ajoute l'absence de filet de sécurité.

## Fiches et quêtes

Toucher une tour ouvre une carte flottante ; la fiche complète et les alertes sont dans les panneaux.

![Carte de sélection](docs/selection.png)

![Panneaux calques, alertes et fiche](docs/panneaux.png)

Chaque module propose **une quête**, la première qui s'applique :

| Quête | Condition | Récompense |
| --- | --- | --- |
| **Éteindre l'incendie** | Hotspot (risque > 0,45) : tests de caractérisation, puis découper la plus grosse fonction | +120 QV |
| **Couler les fondations** | Aucun test ne l'atteint et complexité > 0,3 : écrire un premier test | +80 QV |
| **Réhabiliter la friche** | Vieux d'un an et sans test : trouver un owner, tester ou supprimer | +60 QV |
| **Allumer les fenêtres** | Peu commenté et plus de 40 lignes : documenter l'API publique | +40 QV |

Le panneau latéral résume l'état de la ville :

<img src="docs/indicateurs.png" alt="Indicateurs : îlots, couverture, porteurs" width="340">

- **Îlots** : part de modules sains dans chaque îlot, pour le calque actif ;
- **Couverture** : histogramme miroir, SLOC du code au-dessus, SLOC des tests (ou couverture) en dessous ;
- **Porteurs** : les modules les plus importés, en rouge s'ils n'ont aucun test. Ce sont les fondations de la ville : une régression là casse beaucoup de choses.

## Le collecteur

```
node bin/code-city.mjs <dépôt> [options]
```

| Option | Défaut | Rôle |
| --- | --- | --- |
| `--out` | `city.json` | Fichier de sortie |
| `--name` | nom du dossier | Nom affiché du dépôt |
| `--window` | `90` | Fenêtre de churn, en jours |
| `--coverage` | `<dépôt>/coverage/coverage-summary.json` | Rapport de couverture Vitest (json-summary) |

Ce qu'il fait, dans l'ordre :

1. **Inventaire** via `git ls-files` : sources (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.svelte`, `.vue`), tests (`*.test.*`, `*.spec.*`, dossiers `tests/` et `__tests__/`), et tout le reste en périphérie.
2. **Analyse de chaque fichier** : chaînes et commentaires neutralisés, puis comptage des lignes, des points de décision et de la taille des fonctions par appariement d'accolades.
3. **Graphe d'imports** : imports relatifs résolus vers les fichiers du dépôt (extensions et `index.*`).
4. **Liens de test** : un test atteint les modules qu'il importe ou qui portent son nom ; la propagation suit ensuite les imports.
5. **Historique** : `git log --numstat` pour les commits récents, les auteurs et la date de dernière modification.
6. **Couverture** : lecture du rapport Vitest s'il existe.

Sortie console :

```
city.json : 54 modules, 11 îlots, 6 tests, 17 fichiers en périphérie, 2 commits, couverture : lien statique → city.json
```

## Format de city.json

```jsonc
{
  "version": 1,
  "repo": { "name": "fuelTrack", "commit": "7bbde48", "branch": "main", "generatedAt": "…", "commits": 2, "windowDays": 90, "shallow": false },
  "notes": { "complexity": "…", "doc": "…", "churn": "…", "coverage": "…" },
  "districts": [{ "id": "src/app/components", "modules": 19, "sloc": 1575 }],
  "modules": [{
    "path": "src/app/components/MapView.tsx",
    "name": "MapView.tsx",
    "district": "src/app/components",
    "sloc": 253, "comments": 13, "blank": 19,
    "functions": 21, "fnSizes": [110, 95, 34],
    "decisions": 29, "complexity": 0.77,
    "doc": 0.21,
    "coverage": null, "coverageSource": "static-link",
    "testLink": "none", "tests": [], "testSloc": 0,
    "commits": 1, "commitsWindow": 1, "churnLines": 284, "churn": 0.22,
    "owners": 1, "lastChange": "2026-09-29T18:34:26.000Z", "age": 0.2,
    "imports": ["src/lib/geo.ts", "src/lib/format.ts", "…"],
    "importedBy": 1
  }],
  "tests": [{ "path": "tests/feed.test.ts", "sloc": 60 }],
  "periphery": [{ "path": "data/departements.geojson", "kind": "data", "bytes": 256834, "district": "data" }]
}
```

| Champ | Calcul |
| --- | --- |
| `complexity` | `log2(1 + décisions) / log2(81)`, borné à 1 (80 décisions = 1) |
| `doc` | `commentaires / SLOC / 0,25`, borné à 1 (25 % de commentaires = 1) |
| `churn` | `1 − exp(−commitsWindow / 4)` |
| `age` | jours depuis le dernier commit / 365, borné à 1 |
| `testLink` | `direct`, `indirect` ou `none` |
| `kind` (périphérie) | `config`, `data`, `asset`, `docs`, `generated`, `other` |

Le format est volontairement simple : n'importe quel autre outil (ESLint, SonarQube, un script maison) peut produire un `city.json` compatible.

## La visionneuse

```
viewer/
  index.html   gabarit de la page (balises <sc-for>, <sc-if>, trous {{…}})
  app.js       mini moteur de gabarits + logique de la ville
  style.css    animations et styles globaux
  city.json    données chargées par défaut
```

- **Aucune dépendance, aucun build.** Un mini moteur (≈ 50 lignes) rend le gabarit à partir d'un objet de valeurs ; tout le texte venant du dépôt passe par `textContent` / `setAttribute`, donc aucun nom de fichier ne peut injecter de HTML.
- **Rendu SVG** en projection axonométrique tournée de 25°, faces opaques triées par profondeur, halo par `drop-shadow`.
- **Navigation** par manipulation du `viewBox` (molette, pointeurs, pincement à deux doigts) sans re-rendu de la ville.
- **Placement** : chaque îlot est posé au plus près du centre sans chevauchement, puis la ville est recentrée et mise à l'échelle de l'anneau.
- **Mouvement réduit** : les animations CSS s'arrêtent si le système le demande.

Polices chargées depuis Google Fonts : Instrument Serif, JetBrains Mono, Share Tech Mono et Noto Sans JP.

## Limites connues

- **Analyse heuristique, sans AST.** Les points de décision et les tailles de fonctions sont des approximations : fiables pour comparer des modules entre eux, pas comme valeurs absolues.
- **Imports relatifs uniquement.** Les alias (`@/`, `~/`, `paths` de tsconfig) ne sont pas encore résolus.
- **Historique court = activité plate.** Sur un dépôt de quelques commits, le churn est le même partout ; le risque repose alors surtout sur la complexité et les tests.
- **Auteurs comptés par e-mail.** Une même personne avec deux adresses compte double tant que `.mailmap` n'est pas pris en compte.
- **Taille.** Pensé pour quelques dizaines à quelques centaines de modules ; au-delà, il faudra regrouper les petits fichiers.

## Feuille de route

- [ ] Résolution des alias d'import (tsconfig `paths`, Vite)
- [ ] Couverture LCOV / Istanbul en plus du json-summary
- [ ] Prise en compte de `.mailmap`
- [ ] Timelapse : rejouer la ville commit par commit
- [ ] Mode live : suivre en direct les fichiers modifiés par un agent de code
- [ ] Intégration Flakyness : éclairs sur les modules couverts par des tests instables
- [ ] Export d'un snapshot PNG / SVG pour les revues
- [ ] Regroupement automatique au-delà de 300 modules

---

L'exemple fourni a été généré sur [fuelTrack](https://github.com/jeremN/fuelTrack), commit `7bbde48`.

## Licence

[MIT](LICENSE) © 2026 Jérémie Nehlil
