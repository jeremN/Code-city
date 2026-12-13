# Code city · 符号都市

Visualiser l'état d'une codebase comme une ville vue d'en haut, façon HUD tactique : chaque module est une tour, chaque fichier de test une annexe, et les zones fragiles se repèrent en un coup d'œil.

![Aperçu sur fuelTrack](docs/apercu.png)

## Démarrage

Il faut Node ≥ 20 et git. Aucune dépendance à installer.

```bash
# 1. Collecter les métriques d'un dépôt
node bin/code-city.mjs ../mon-projet --out city.json --name mon-projet

# 2. Ouvrir la visionneuse
node bin/serve.mjs city.json        # → http://localhost:4173
```

`npm run demo` ouvre l'exemple fourni (`examples/fueltrack.city.json`).

Sans serveur, on peut aussi ouvrir `viewer/index.html` et y déposer un `city.json`, ou passer `?src=chemin/vers/city.json`.

### Couverture réelle

Par défaut, le collecteur ne connaît que le **lien statique** entre tests et modules. Pour la vraie couverture de lignes, générer d'abord le rapport Vitest dans le projet analysé :

```bash
npx vitest run --coverage --coverage.reporter=json-summary
```

Le collecteur lit alors `coverage/coverage-summary.json` (ou le chemin passé avec `--coverage`).

## Lire la ville

| Élément | Signification |
| --- | --- |
| Îlot | Un dossier (jusqu'à 3 niveaux sous `src/`, 2 ailleurs) |
| Tour principale | Un module ; hauteur = log(SLOC) |
| Deux blocs voisins | Ses deux plus grosses fonctions |
| Annexe | Ses fichiers de test (absente s'il n'en a pas) |
| Blocs bas en périphérie | Config, données, assets, docs, fichiers générés |
| Faisceau rouge | Module critique dans le calque actif |
| Arcs jaunes | Trajectoire critique : la chaîne d'imports qui cumule le plus de risque |

### Calques

- **Risque** : `complexité × (churn + trous de tests) / 2`. Critique au-delà de 0,45.
- **Tests** : couverture Vitest si disponible, sinon lien statique : testé directement, atteint par un module testé, ou jamais atteint.
- **Doc** : part des lignes de commentaire (10 % ou plus = bien éclairé).
- **Activité** : commits sur la fenêtre choisie (`--window`, 90 jours par défaut).

Chaque module sélectionné propose une **quête** : éteindre un incendie (hotspot), couler les fondations (aucun test), réhabiliter une friche, allumer les fenêtres (documentation).

### Navigation

Glisser pour déplacer, pincer ou molette pour zoomer, double-clic pour zoomer sur un point, boutons `+` `−` `1:1`. Un tap sur une tour ouvre sa fiche.

## Métriques collectées

| Champ | Calcul |
| --- | --- |
| `sloc`, `comments` | Lignes de code et de commentaire, chaînes et commentaires neutralisés |
| `decisions`, `complexity` | `if`, `for`, `while`, `case`, `catch`, `&&`, `\|\|`, `??`, ternaires ; échelle log où 80 = 1 |
| `fnSizes` | Taille en lignes des 3 plus grosses fonctions |
| `imports`, `importedBy` | Imports relatifs résolus (`.ts`, `.tsx`, `.js`, `.svelte`, `.vue`, `index.*`) |
| `testLink`, `tests` | Tests qui importent le module ou portent son nom ; propagation par les imports |
| `churn`, `commitsWindow` | `1 − exp(−commits/4)` sur la fenêtre |
| `owners`, `age`, `lastChange` | Auteurs distincts (par e-mail), ancienneté du dernier commit |

C'est une analyse heuristique, sans AST : elle donne des ordres de grandeur, pas des valeurs exactes.

## Structure

```
bin/code-city.mjs   collecteur → city.json
bin/serve.mjs       serveur local de la visionneuse
viewer/             visionneuse autonome (HTML, CSS, JS sans dépendance)
examples/           city.json d'exemple
```

## Pistes

- Lire la couverture Istanbul/LCOV en plus du json-summary Vitest
- Fusionner les identités d'auteurs (`.mailmap`)
- Mode live : suivre les fichiers modifiés par un agent pendant une session
- Timelapse de la ville commit par commit
