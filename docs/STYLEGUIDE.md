# Loft Station - Guide de style

## Cible

Loft Station vise principalement un iPad mini de première génération avec une
ancienne version de Safari. Les interfaces doivent rester légères, tactiles et
lisibles en mode paysage.

## Compatibilité

- JavaScript ES5 et APIs natives simples.
- `XMLHttpRequest` via `LoftApi`, plutôt que `fetch`.
- Préfixes `-webkit-` pour les fonctions CSS nécessaires à Safari ancien.
- Aucun framework frontend lourd.
- Tester les changements importants sur l’iPad réel.

## Interface

- Fond sombre et contrastes élevés.
- Boutons tactiles suffisamment grands.
- Pas de dépendance à des icônes externes ou à des polices distantes.
- Les états de chargement et d’erreur sont toujours visibles.
- Les modales peuvent être fermées par un bouton clair et par un tap sur le fond.
- Les vues longues utilisent une zone de défilement interne quand le clavier ou
	la barre de navigation pourrait masquer le contenu.

## Données et sécurité

- Les clés API restent dans `backend/config/` sur le NAS.
- Les secrets ne doivent jamais être ajoutés au frontend ou à la documentation.
- Les textes injectés dans le DOM passent par `LoftUtils.escapeHtml`.
- Les fichiers produits sont servis par un identifiant temporaire, jamais par un
	chemin libre fourni par le navigateur.

## Modules actuels

Chaque module suit la structure :

```text
frontend/modules/nom-module/
├── view.html
├── nom-module.js
└── nom-module.css
```

Le routeur charge `view.html`, puis appelle `LoftModules.nomModule.init()`.

Les versions de scripts et feuilles de style peuvent être ajoutées dans
`index.html` avec `?v=...` pour contourner le cache agressif de Safari ancien.

## Couleurs fonctionnelles

- Bleu : informations, météo et actions principales.
- Bleu clair : température minimale et qualité de l’air.
- Rouge : température maximale et erreurs critiques.
- Vert : informations de vent ou état positif.
- Vert accent Loft Music : `#1db954`, réservé au module Musique.

Les couleurs doivent rester suffisamment contrastées sur le fond sombre.
