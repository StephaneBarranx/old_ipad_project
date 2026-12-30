# Loft Station — Architecture technique

## 1. Objectif du projet

Loft Station est une interface web domestique conçue principalement pour recycler un iPad mini de première génération sous une ancienne version d’iOS/Safari.

L’application fonctionne en plein écran depuis un raccourci ajouté à l’écran d’accueil de l’iPad.

Elle a vocation à centraliser plusieurs usages sans avoir à quitter l’application :

- accueil / tableau de bord ;
- météo ;
- diaporama et consultation de la photothèque du NAS ;
- agenda Google ;
- interface IA avec un ou plusieurs LLM ;
- caméra IP et consultation des archives de surveillance ;
- domotique, notamment Roborock ;
- autres modules futurs.

L’application fonctionne principalement sur le réseau local domestique.

Aucun accès depuis Internet n’est actuellement nécessaire.

---

# 2. Contraintes principales

## 2.1 Client ancien : iPad mini 1

L’iPad cible utilise une ancienne version de Safari/iOS.

Cela impose plusieurs contraintes :

- compatibilité JavaScript ancienne ;
- privilégier JavaScript ES5 ;
- éviter les frameworks modernes lourds ;
- éviter les dépendances nécessitant un navigateur récent ;
- limiter la consommation mémoire ;
- limiter les animations complexes ;
- privilégier HTML/CSS/JavaScript simples ;
- utiliser `XMLHttpRequest` plutôt que dépendre de `fetch()`;
- éviter de dépendre d’emoji Unicode récents ;
- toujours tester sur l’iPad réel après une modification importante.

Le fonctionnement sur un navigateur PC moderne ne garantit pas le fonctionnement sur l’iPad.

---

# 3. Infrastructure générale

Le NAS Synology est le serveur central de Loft Station.

Architecture générale :

```text
┌──────────────────────────────┐
│        iPad mini 1           │
│                              │
│ Safari / mode plein écran    │
│ Loft Station                 │
└──────────────┬───────────────┘
               │
               │ HTTP réseau local
               ▼
┌──────────────────────────────┐
│      NAS Synology            │
│      192.168.1.54            │
│                              │
│ Web Station                  │
│ PHP 8                        │
│ Python 3                     │
│ SQLite                       │
│ ImageMagick                  │
└──────────────┬───────────────┘
               │
       ┌───────┼───────────────┬──────────────┐
       │       │               │              │
       ▼       ▼               ▼              ▼
    APIs Web  photos.db   Photo Service    Services futurs
 Open-Meteo                Python local   Google / IA /
                                        Domotique
````

---

# 4. Environnement de développement

Le développement est réalisé depuis un PC avec Visual Studio Code.

Le projet de développement est stocké sur un espace personnel du NAS :

```text
\\192.168.1.54\homes\iweuss\Documents\Dev\old_ipad_project
```

Sous Windows, cet emplacement peut être monté comme lecteur réseau, par exemple :

```text
H:\iweuss\Documents\Dev\old_ipad_project
```

Le projet est versionné avec Git.

Le dépôt Git est directement situé dans le répertoire de développement.

---

# 5. Déploiement

Le site réellement servi par Web Station se trouve dans :

```text
\\192.168.1.54\web\ipad
```

Correspondance Linux :

```text
/volume1/web/ipad
```

Le développement et la production locale sont donc séparés :

```text
Espace DEV
\\192.168.1.54\homes\iweuss\Documents\Dev\old_ipad_project

        │
        │ deploy.ps1
        ▼

Espace WEB
\\192.168.1.54\web\ipad

        │
        │ Synology Web Station
        ▼

http://192.168.1.54/ipad/
```

Le déploiement est effectué via :

```powershell
.\deploy.ps1
```

Le script copie le contenu du projet vers le répertoire Web Station.

Les données générées dynamiquement ne doivent pas être stockées dans `/volume1/web/ipad`, car un déploiement miroir peut les supprimer.

---

# 6. Versionnement Git

Git est utilisé localement dans le projet.

Workflow recommandé :

```text
Modification
    ↓
Test PC
    ↓
deploy.ps1
    ↓
Test iPad
    ↓
git add .
    ↓
git commit
```

Les commits doivent correspondre autant que possible à des jalons fonctionnels.

Exemples :

```text
Initialisation de Loft Station et pipeline de déploiement

Ajout du module météo complet

Ajout du backend photo SQLite et du diaporama
```

Le `.gitignore` exclut notamment les secrets, caches et données générées.

---

# 7. Architecture frontend

Le frontend est volontairement léger et sans framework JavaScript moderne.

Structure logique :

```text
frontend/
│
├── core/
│   ├── app.js
│   ├── router.js
│   ├── api.js
│   └── utils.js
│
└── modules/
    ├── home/
    │   ├── view.html
    │   └── home.js
    │
    ├── weather/
    │   ├── view.html
    │   ├── weather.js
    │   └── weather.css
    │
    ├── photos/
    │   ├── view.html
    │   ├── photos.js
    │   └── photos.css
    │
    ├── calendar/
    │   └── ...
    │
    └── chat/
        └── ...
```

---

# 8. Core JavaScript

## 8.1 `app.js`

Responsabilités :

* initialisation générale de Loft Station ;
* horloge ;
* démarrage du routeur.

Il doit rester volontairement petit.

## 8.2 `router.js`

Le routeur gère :

* les vues disponibles ;
* la navigation via le bandeau inférieur ;
* le hash de l’URL ;
* le chargement dynamique des `view.html` ;
* la mise en évidence du bouton actif ;
* l’appel de `init()` du module correspondant.

Principe :

```text
Tap sur Météo
    ↓
router.js
    ↓
charge frontend/modules/weather/view.html
    ↓
injecte le HTML dans #content
    ↓
appelle LoftModules.weather.init()
```

Les scripts des modules sont chargés séparément dans `index.html`.

Chaque module s’enregistre dans :

```javascript
window.LoftModules
```

Exemple :

```javascript
global.LoftModules.weather = {
    init: init
};
```

## 8.3 `api.js`

`api.js` centralise les appels HTTP frontend → backend.

Technologie :

```text
XMLHttpRequest
```

Choisie pour conserver une compatibilité maximale avec l’ancien Safari.

## 8.4 `utils.js`

Contient les fonctions utilitaires communes :

* accès DOM ;
* manipulation HTML ;
* échappement de texte ;
* fonctions simples partagées.

---

# 9. Architecture des modules

Chaque fonctionnalité est isolée autant que possible dans son propre module :

```text
frontend/modules/nom-module/
│
├── view.html
├── nom-module.js
└── nom-module.css
```

Responsabilités :

```text
view.html
→ structure HTML

module.js
→ logique fonctionnelle
→ appels API
→ interactions utilisateur

module.css
→ présentation spécifique
```

Chaque module expose :

```javascript
LoftModules.nomDuModule.init()
```

---

# 10. Backend PHP

Le backend PHP est exécuté par Synology Web Station avec PHP 8.

Structure :

```text
backend/
│
├── api/
│   ├── test.php
│   ├── weather.php
│   ├── photos-random.php
│   ├── photos-folder.php
│   ├── photos-around.php
│   ├── photo-folders.php
│   ├── photo.php
│   └── futures APIs...
│
└── config/
    └── secrets.php
```

Les endpoints renvoient du JSON selon une structure commune.

Succès :

```json
{
  "success": true,
  "data": {}
}
```

Erreur :

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Description"
  }
}
```

Le fichier :

```text
backend/config/secrets.php
```

est réservé aux secrets futurs et ne doit jamais être versionné.

---

# 11. Configuration PHP Synology

PHP 8 est installé sur le NAS.

Un profil PHP est configuré dans Web Station et associé au service Web servant Loft Station.

Les extensions nécessaires ont été activées, notamment :

* cURL ;
* SQLite3.

Le backend PHP peut ainsi :

* appeler des APIs externes ;
* interroger la base SQLite locale ;
* contacter le Photo Service Python local.

---

# 12. Module météo

Le module météo est fonctionnel.

Source :

```text
Open-Meteo
```

Architecture :

```text
weather.js
    ↓
LoftApi.get()
    ↓
backend/api/weather.php
    ↓
Open-Meteo API
    ↓
weather.php simplifie les données
    ↓
JSON
    ↓
weather.js
```

Fonctionnalités :

* météo actuelle ;
* température actuelle ;
* état du ciel ;
* prévisions heure par heure ;
* plage 6h → 22h ;
* température horaire ;
* probabilité de précipitations ;
* navigation jour par jour ;
* prévisions sur 7 jours ;
* min/max journaliers ;
* icônes météo locales ;
* qualité de l’air avec indice européen AQI ;
* force du vent ;
* histogramme des précipitations sur 24 heures par créneaux de 15 minutes ;
* modèle `meteofrance_arome_france` pour les précipitations.

Le tableau de bord Accueil réutilise ces données, affiche les températures
actuelle/min/max, l’agenda du jour et une photo aléatoire.

Icônes :

```text
assets/icons/weather/
├── clear.png
├── partly-cloudy.png
├── cloudy.png
├── fog.png
├── drizzle.png
├── rain.png
├── showers.png
├── snow.png
└── thunderstorm.png
```

Les icônes locales évitent les problèmes d’emoji non supportés par l’ancien iOS.

---

# 13. Architecture du module Photos

La photothèque réelle est stockée ici :

```text
/volume1/photo
```

Correspondance SMB :

```text
\\192.168.1.54\photo
```

Volumétrie actuelle :

```text
environ 241 000 photos
plus de 3 300 dossiers
```

Cette volumétrie impose une architecture indexée.

---

# 14. Problème initial de permissions

PHP/Web Station peut voir :

```text
/volume1/photo
```

mais ne peut pas parcourir certains sous-dossiers.

Le processus PHP n’a donc pas les droits nécessaires pour accéder directement à toute la photothèque.

Modifier récursivement les permissions de centaines de milliers de fichiers a été écarté.

Solution retenue :

* Python est exécuté sous le compte `iweuss`, qui possède les droits nécessaires ;
* PHP ne lit jamais directement `/volume1/photo`.

---

# 15. Dossier partagé `loftstation`

Un dossier partagé Synology dédié a été créé :

```text
/volume1/loftstation
```

Correspondance SMB :

```text
\\192.168.1.54\loftstation
```

Il sert de zone persistante entre Python et Web Station.

Utilisation :

```text
/volume1/loftstation/
├── photos.db
├── cache/
│   └── photos/
└── photo-service.log
```

Droits :

* `iweuss` : lecture/écriture ;
* groupe `http` : lecture seule selon les besoins.

Ce dossier est indépendant du répertoire `/web/ipad` et n’est donc pas supprimé par `deploy.ps1`.

---

# 16. Indexation Photos avec Python + SQLite

Le script principal :

```text
tools/build_photo_index_sqlite.py
```

scanne :

```text
/volume1/photo
```

et génère :

```text
/volume1/loftstation/photos.db
```

Le scan ignore notamment :

```text
@eaDir
```

Formats indexés :

```text
.jpg
.jpeg
.png
.webp
.heic
.heif
```

---

# 17. Structure SQLite

## 17.1 Table `photos`

Contient une ligne par photo.

Champs principaux :

```text
id
name
path
folder
extension
size
modified
```

Exemple :

```text
id       = 184532
name     = IMG_1234.jpg
path     = PC Schwanx/2024/Vacances/IMG_1234.jpg
folder   = PC Schwanx/2024/Vacances
extension= .jpg
size     = ...
modified = ...
```

Indexes :

* dossier ;
* extension ;
* chemin unique.

## 17.2 Table `folders`

Table dédiée à l’arborescence.

Champs :

```text
path
parent
name
```

Exemple :

```text
path   = PC Schwanx/2024/Vacances
parent = PC Schwanx/2024
name   = Vacances
```

Cette table évite de reconstruire l’arborescence via des requêtes lourdes `DISTINCT` sur plus de 240 000 photos.

Index :

```text
parent
```

L’API peut donc récupérer rapidement uniquement les enfants directs d’un dossier.

---

# 18. Photo Service Python

Service :

```text
tools/photo_service.py
```

Il écoute uniquement localement :

```text
127.0.0.1:8765
```

Endpoint principal :

```text
/generate?id=PHOTO_ID
```

Architecture :

```text
PHP photo.php
    ↓
http://127.0.0.1:8765/generate?id=...
    ↓
Photo Service Python sous iweuss
    ↓
photos.db
    ↓
/volume1/photo
    ↓
ImageMagick
    ↓
cache JPEG
```

Le service est lancé automatiquement au démarrage du NAS via le Planificateur de tâches DSM.

Il tourne sous :

```text
iweuss
```

afin de conserver les droits de lecture sur `/volume1/photo`.

---

# 19. ImageMagick

ImageMagick est installé sur le NAS :

```text
/bin/convert
```

Version disponible compatible notamment avec :

* JPEG ;
* PNG ;
* HEIC ;
* TIFF ;
* WebP ;
* zlib.

Il est utilisé pour :

* auto-orientation EXIF ;
* redimensionnement ;
* conversion en JPEG ;
* suppression des métadonnées inutiles ;
* compression adaptée à l’iPad.

Configuration actuelle :

```text
dimension max : 1600 × 1600
qualité JPEG : 82
```

Commande logique :

```text
source originale
    ↓
-auto-orient
-resize 1600x1600>
-strip
-quality 82
    ↓
JPEG cache
```

---

# 20. Cache Photos

Les images affichées sur l’iPad ne sont pas les originaux.

Elles sont générées ici :

```text
/volume1/loftstation/cache/photos/
```

Organisation :

```text
cache/photos/
├── 0/
├── 1/
├── 2/
...
```

Chaque photo est répartie par bucket :

```text
bucket = id // 1000
```

Exemple :

```text
ID 184532
→ /cache/photos/184/184532.jpg
```

Cette structure évite d’avoir plus de 240 000 fichiers dans un seul dossier.

---

# 21. API `photo.php`

Endpoint :

```text
backend/api/photo.php?id=PHOTO_ID
```

Fonctionnement :

```text
requête navigateur
    ↓
cache existe ?
    ├── oui
    │    ↓
    │  lecture JPEG
    │    ↓
    │  Safari
    │
    └── non
         ↓
      appel Photo Service Python
         ↓
      génération ImageMagick
         ↓
      cache créé
         ↓
      lecture JPEG
         ↓
      Safari
```

L’appel est entièrement automatique.

La première visualisation d’une photo peut donc être plus lente.

Les visualisations suivantes sont rapides grâce au cache.

---

# 22. API Photos

## 22.1 `photos-random.php`

Rôle :

* sélectionner un petit nombre de photos aléatoires depuis SQLite ;
* utilisé par le diaporama.

Exemple :

```text
photos-random.php?count=20
```

## 22.2 `photos-folder.php`

Rôle :

* récupérer les photos directement contenues dans un dossier ;
* pagination via `limit` et `offset`.

Exemple :

```text
photos-folder.php?folder=PC%20Schwanx%2F2024&limit=200&offset=0
```

## 22.3 `photos-around.php`

Rôle :

* retrouver une photo par ID ;
* déterminer sa position dans son dossier ;
* retourner une fenêtre autour de cette photo.

Exemple :

```text
photos-around.php?id=184532&radius=50
```

Objectif :

éviter de charger des centaines ou milliers de photos lorsqu’on ouvre l’explorateur depuis le diaporama.

## 22.4 `photo-folders.php`

Rôle :

* retourner uniquement les enfants directs d’un dossier ;
* exploite la table SQLite `folders`.

Racine :

```text
photo-folders.php
```

Sous-dossier :

```text
photo-folders.php?parent=PC%20Schwanx
```

Réponse :

```json
{
  "success": true,
  "data": {
    "parent": "PC Schwanx",
    "folders": [
      {
        "name": "2024",
        "path": "PC Schwanx/2024",
        "hasChildren": true
      }
    ]
  }
}
```

---

# 23. Diaporama Photos

Le module Photos démarre sur un diaporama aléatoire.

Fonctionnement :

```text
photos-random.php
    ↓
lot de 20 photos
    ↓
photo.php?id=...
    ↓
préchargement de la suivante
    ↓
fondu
```

Caractéristiques :

* 2 balises `<img>` superposées ;
* alternance image visible / image préchargée ;
* transition opacity ;
* durée actuelle approximative : 15 secondes ;
* préchargement de la photo suivante pendant l’affichage de la photo courante ;
* dimensionnement respectant largeur et hauteur de l’iPad ;
* ratio original conservé.

---

# 24. Explorateur Photos

Un tap sur le diaporama ouvre le mode explorateur.

Fonctionnalités actuelles :

* arrêt du timer du diaporama ;
* conservation de la photo courante ;
* affichage photo principale ;
* indicateur :

```text
Préparation de la photo...
```

pendant la génération/lecture ;

* boutons précédent / retour / suivant ;
* affichage dossier + nom de fichier ;
* reprise du diaporama au retour.

---

# 25. Arborescence des dossiers

L’explorateur affiche une colonne gauche représentant la photothèque.

Architecture :

```text
30 % arborescence
70 % photo
```

L’arborescence n’est jamais chargée entièrement.

Principe :

```text
racine
  ↓
tap sur ▶
  ↓
photo-folders.php?parent=...
  ↓
chargement enfants directs
```

Un niveau déjà chargé reste en mémoire DOM et peut être replié/réouvert sans nouvel appel.

---

# 26. Ouverture automatique sur le dossier courant

Lorsqu’une photo du diaporama est ouverte, Loft Station connaît son champ :

```text
folder
```

Exemple :

```text
PC Schwanx/Photos/2024/Bretagne
```

L’application ouvre progressivement :

```text
▼ PC Schwanx
  ▼ Photos
    ▼ 2024
      Bretagne
```

Seule cette branche est chargée.

Le dossier correspondant est mis en évidence.

---

# 27. Sélection manuelle d’un dossier

Un tap sur le nom d’un dossier :

```text
1. surligne le dossier
2. appelle photos-folder.php
3. charge les photos directement contenues dans ce dossier
4. affiche la première photo
5. active précédent/suivant
```

Les dossiers qui ne contiennent directement aucune photo mais uniquement des sous-dossiers peuvent afficher :

```text
Aucune photo directement dans ce dossier.
```

C’est un comportement normal.

---

# 28. Pagination Photos

État actuel :

* `photos-folder.php` peut paginer ;
* le frontend charge actuellement jusqu’à 200 photos lorsqu’un dossier est sélectionné manuellement ;
* `photos-around.php` évite ce problème lors de l’ouverture depuis le diaporama.

Amélioration à venir :

* pagination transparente lorsque l’utilisateur atteint le début ou la fin d’un lot ;
* conservation d’une fenêtre glissante autour de la photo courante.

---

# 29. Performance

Principes impératifs :

* ne jamais scanner `/volume1/photo` lors d’une requête utilisateur ;
* ne jamais charger les 241 000 photos côté navigateur ;
* ne jamais injecter les 3 300 dossiers d’un coup dans le DOM ;
* utiliser SQLite pour toutes les recherches ;
* utiliser le cache JPEG ;
* charger l’arborescence à la demande ;
* précharger les photos suivantes.

---

# 30. Sécurité

Loft Station est destiné au réseau local.

Principes :

* aucun mot de passe DSM dans le frontend ;
* aucun mot de passe `iweuss` stocké dans le backend ;
* le Photo Service tourne sous un compte déjà autorisé ;
* PHP ne lit pas directement `/volume1/photo` ;
* les IDs SQLite servent de référence pour les images ;
* les chemins ne sont pas fournis librement à `photo.php`;
* les secrets futurs restent dans le backend ;
* les APIs IA/Google ne devront jamais exposer leurs clés côté JavaScript.

---

# 31. Service permanent Photo Service

Le Photo Service est lancé automatiquement via le Planificateur de tâches DSM.

Commande logique :

```bash
/volume1/homes/iweuss/Documents/Dev/old_ipad_project/.venv/bin/python \
/volume1/homes/iweuss/Documents/Dev/old_ipad_project/tools/photo_service.py \
>> /volume1/loftstation/photo-service.log 2>&1 &
```

Test :

```text
http://127.0.0.1:8765/health
```

Le service doit répondre :

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "Loft Station Photo Service"
  }
}
```

---

# 32. Reconstruction de l’index

Le script :

```text
tools/build_photo_index_sqlite.py
```

reconstruit :

```text
photos
folders
metadata
```

dans :

```text
/volume1/loftstation/photos.db
```

Le scan actuel prend environ quelques minutes pour environ 240 000 photos.

À terme, il pourra être lancé automatiquement via le Planificateur DSM, par exemple quotidiennement ou hebdomadairement.

Une amélioration future pourra consister à rendre l’indexation incrémentale plutôt que complète.

---

# 33. Module Agenda

Fonctionnalités livrées :

* vue semaine ;
* sélection des calendriers ;
* semaine précédente/suivante ;
* authentification Google côté backend ;
* aucun token OAuth exposé au frontend ;
* filtres par calendrier ;
* fenêtre modale de détails d’événement.

Architecture :

```text
calendar.js
    ↓
backend Google Calendar
    ↓
Google API
    ↓
JSON simplifié
    ↓
iPad
```

---

# 34. Module Chat IA

Fonctionnalités livrées :

* interface de chat intégrée ;
* Gemini sélectionné par défaut ;
* sélection des modèles configurés ;
* historique et nouvelle discussion ;
* génération de fichiers téléchargeables ;
* envoi de fichiers par mail ;
* aperçu PDF dans une modale ;
* animation de génération.

Évolutions possibles :

  * OpenAI / ChatGPT ;
  * Anthropic / Claude ;
    * autres modèles Google.

Architecture :

```text
chat.js
    ↓
backend API
    ↓
provider sélectionné
    ↓
LLM
```

Les clés API restent exclusivement côté serveur, dans :

```text
backend/config/chat.php
```

Ce fichier est exclu du déploiement miroir afin de préserver la configuration
locale du NAS.

La zone de saisie utilise le clavier virtuel iOS; l’ancien Safari ne garantit
pas l’API JavaScript de reconnaissance vocale.

L’icône du raccourci Safari est fournie par :

```text
assets/icons/apple-touch-icon.png
```

---

# 35. Domotique future

Premier équipement identifié :

```text
Roborock
```

Évolution possible :

```text
Loft Station
    ↓
Home Assistant
    ↓
Roborock
    ↓
autres équipements
```

Home Assistant n’est pas requis pour le socle actuel.

---

# 36. Principes d’évolution

Loft Station doit rester :

* simple ;
* modulaire ;
* léger ;
* maintenable ;
* compatible Safari ancien ;
* utilisable entièrement en tactile ;
* adapté au paysage iPad.

Avant d’ajouter une dépendance externe :

1. vérifier la compatibilité Safari ancien ;
2. vérifier le poids ;
3. vérifier la nécessité réelle ;
4. préférer JavaScript natif si possible.

Stack volontairement simple :

```text
HTML
CSS
JavaScript ES5
PHP
Python
SQLite
JSON
ImageMagick
```

---

# 37. Flux global actuel

```text
                         ┌───────────────────┐
                         │    iPad mini 1    │
                         │ Safari plein écran│
                         └─────────┬─────────┘
                                   │
                                   ▼
                         ┌───────────────────┐
                         │    Loft Station   │
                         │                   │
                         │ router.js         │
                         │ api.js            │
                         │ modules           │
                         └─────────┬─────────┘
                                   │
                         HTTP réseau local
                                   │
                                   ▼
                  ┌────────────────────────────────┐
                  │        Synology Web Station   │
                  │        /volume1/web/ipad      │
                  └───────────────┬────────────────┘
                                  │
             ┌────────────────────┼────────────────────┐
             │                    │                    │
             ▼                    ▼                    ▼
      backend PHP              Open-Meteo       SQLite photos.db
             │                                      │
             │                                      │
             │                              photos / folders
             │                                      │
             ▼                                      ▼
     127.0.0.1:8765                       APIs Photos
     Photo Service Python
             │
             ▼
       /volume1/photo
             │
             ▼
        ImageMagick
             │
             ▼
 /volume1/loftstation/cache/photos
             │
             ▼
          photo.php
             │
             ▼
           iPad
```

---

# 38. État actuel

Fonctionnel :

* Web Station ;
* plein écran iPad ;
* navigation entre modules ;
* responsive adapté à l’ancien Safari ;
* horloge ;
* architecture modulaire ;
* API via `XMLHttpRequest` ;
* PHP 8 ;
* cURL ;
* SQLite3 ;
* météo complète ;
* qualité de l’air AQI ;
* vent actuel ;
* prévisions horaires ;
* risque de pluie ;
* prévisions 7 jours ;
* histogramme AROME France sur 24 heures ;
* icônes météo locales ;
* tableau de bord Accueil avec agenda et photo du jour ;
* Agenda Google avec filtres et détails modaux ;
* Chat IA Gemini avec sélection de modèle ;
* onglet Caméra avec live MJPEG et archives MP4 sur 7 jours ;
* fichiers téléchargeables, envoi mail et aperçu PDF ;
* animation de génération et nouvelle discussion ;
* icône Apple Touch pour le raccourci iPad ;
* Git ;
* déploiement PowerShell ;
* index SQLite de la photothèque ;
* table `folders` dédiée ;
* Photo Service Python permanent ;
* génération ImageMagick à la demande ;
* cache photo ;
* diaporama aléatoire ;
* préchargement ;
* fondu ;
* explorateur photo ;
* indicateur de chargement ;
* précédent/suivant ;
* arborescence progressive ;
* ouverture automatique sur le dossier courant ;
* sélection manuelle d’un dossier ;
* affichage de ses photos.
* index musical SQLite et indexation incrémentale ;
* interface Loft Music et lecteur global conservant la lecture entre les vues ;
* Music Service local avec conversion audio, pochettes et prise en charge HTTP Range.

À améliorer :

* pagination transparente des gros dossiers ;
* navigation swipe gauche/droite ;
* éventuel fond flouté derrière les photos portrait ;
* indexation incrémentale ;
* nettoyage automatique du cache selon taille/ancienneté.

À venir :

* IA multi-LLM ;
* domotique.

---

# 39. Module Loft Music

Loft Music catalogue la bibliothèque située dans `/volume1/music` et fournit
une interface de lecture compatible avec Safari 9 sur l’iPad mini.

## 33.1 Architecture

```text
/volume1/music
    ↓ indexation incrémentale
tools/build_music_index.py (sous iweuss)
    ↓
/volume1/loftstation/music.db
    ↓
backend/api/music-*.php
    ↓
frontend/modules/music/music.js

frontend/modules/music/player.js
    ↓ identifiant de titre uniquement
backend/api/music-stream.php (proxy Range)
    ↓
Music Service Python — 127.0.0.1:8766
    ↓
fichier audio dans /volume1/music
```

`tools/music_common.py` partage les règles de normalisation entre l’indexeur,
le service et le diagnostic. Les alias et règles d’indexation sont définis
dans `tools/music_rules.json`. L’indexeur regroupe les artistes, albums et
titres à partir des tags, dossiers et noms de fichiers. Il met à jour
incrémentalement `music.db` et écrit `/volume1/loftstation/music-report.txt`.

## 33.2 Droits et données

Les tâches de l’indexeur et du service tournent sous le compte DSM `iweuss`.
Ce compte doit pouvoir lire `/volume1/music`, écrire la base et le rapport dans
`/volume1/loftstation`, ainsi que créer et mettre à jour le cache musical.
PHP doit pouvoir lire `music.db` et les pochettes en cache, et joindre le
service local. Le navigateur ne reçoit jamais de chemin de fichier : les
endpoints acceptent des identifiants de titres, d’albums ou des chemins de
dossiers présents dans l’index.

La base catalogue en lecture seule est :

```text
/volume1/loftstation/music.db
```

Une future base distincte, `music-user.db`, pourra contenir les playlists
personnelles et l’historique d’écoute. Elle ne fait pas partie du module livré
à cette étape.

Le cache généré est situé dans :

```text
/volume1/loftstation/cache/music/
```

Les pochettes sont rangées sous `covers/`. Les FLAC, OGG et WMA sont convertis
en MP3 par ffmpeg pour le streaming ; ImageMagick (`/bin/convert`) produit les
pochettes. Ces fichiers générés restent hors du répertoire Web Station et du
dépôt Git.

## 33.3 Music Service et démarrage DSM

`tools/music_service.py` écoute uniquement sur `127.0.0.1:8766`. Il fournit
les flux audio avec prise en charge de HTTP Range, nécessaire à la lecture et
au déplacement dans le titre sous Safari iOS, ainsi que la génération des
pochettes. PHP relaie les flux à l’iPad sans exposer directement le service.

Dans le Planificateur de tâches DSM, créer sous `iweuss` les tâches suivantes.
La première est un script défini par l’utilisateur déclenché au démarrage du
NAS :

```bash
/volume1/homes/iweuss/Documents/Dev/old_ipad_project/.venv/bin/python /volume1/homes/iweuss/Documents/Dev/old_ipad_project/tools/music_service.py --root /volume1/music >> /volume1/loftstation/music-service.log 2>&1 &
```

La seconde est une tâche planifiée chaque nuit :

```bash
/volume1/homes/iweuss/Documents/Dev/old_ipad_project/.venv/bin/python /volume1/homes/iweuss/Documents/Dev/old_ipad_project/tools/build_music_index.py --root /volume1/music >> /volume1/loftstation/music-index.log 2>&1
```

Les dépendances Python, notamment mutagen, sont installées dans
`.venv` sur le NAS. Les commandes ci-dessus sont à configurer dans DSM ; le
déploiement Windows du frontend ne lance ni le service ni l’indexeur.

---

# 40. Reconnaissance des visages Synology Photos

La reconnaissance des visages de Synology Photos
(`synofoto-face-extraction`) consomme trop de ressources sur le NAS. Un
bouton dans l’en-tête du panneau « Photo du jour » de l’accueil permet de
l’arrêter ou de la relancer à la main.

```text
iPad → backend/api/faces.php (http) → tools/faces_service.py (root, 127.0.0.1:8768)
```

Le service reprend les deux tâches DSM existantes :

* arrêter : `chmod a-x` sur l’exécutable, puis `kill -9` de ses processus ;
* relancer : `chmod a+x`, puis `synopkg restart SynologyPhotos` (environ une
  minute, le bouton affiche « Redémarrage de Photos… »).

États affichés : en cours (orange), actifs mais au repos (vert), arrêtés
(bleu), indisponible (rouge, service injoignable).

Ces commandes demandent root, alors que PHP tourne sous `http`. Le service
tourne donc sous root, n’écoute que sur 127.0.0.1 et n’accepte que trois
actions fixes (`GET /status`, `POST /stop`, `POST /start`) : la requête ne
transmet ni commande, ni chemin, ni argument.

Le script est exécuté par root : il reste dans `/volume1/web/ipad/tools/`,
où seuls les administrateurs peuvent écrire. Rien dans `/volume1/loftstation`.

Tâche DSM à créer (Tâche déclenchée, événement Démarrage, utilisateur root) :

```bash
python3 /volume1/web/ipad/tools/faces_service.py >> /var/log/loft-faces-service.log 2>&1 &
```

Les tâches programmées d’arrêt et de démarrage existantes peuvent rester :
le bouton et les tâches agissent sur le même exécutable.
