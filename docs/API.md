# Loft Station — API

## 1. Objectif

Les APIs de Loft Station servent d’intermédiaire entre le frontend exécuté sur l’iPad et :

- les services externes ;
- la base SQLite locale ;
- le Photo Service Python ;
- les futures intégrations Google / IA / domotique.

Architecture générale :

```text
Frontend iPad
    ↓
LoftApi / XMLHttpRequest
    ↓
backend/api/*.php
    ↓
SQLite / Photo Service / APIs externes
    ↓
JSON ou image
    ↓
Frontend
````

Base actuelle :

```text
http://192.168.1.54/ipad/backend/api/
```

---

# 2. Principes généraux

Toutes les APIs doivent :

* utiliser UTF-8 ;
* conserver une structure de réponse homogène ;
* ne jamais exposer de secret ;
* valider les paramètres reçus ;
* retourner des erreurs explicites ;
* rester compatibles avec Safari ancien ;
* éviter les payloads trop volumineux.

Header JSON recommandé :

```php
header('Content-Type: application/json; charset=utf-8');
```

---

# 3. Format standard des réponses JSON

## Succès

```json
{
  "success": true,
  "data": {}
}
```

## Erreur

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Description lisible"
  }
}
```

---

# 4. Convention des codes d’erreur

Format :

```text
UPPER_SNAKE_CASE
```

Exemples :

```text
WEATHER_REQUEST_FAILED
PHOTO_ID_INVALID
PHOTO_DATABASE_NOT_FOUND
PHOTO_GENERATION_FAILED
PHOTO_SERVICE_UNAVAILABLE
SQLITE_NOT_AVAILABLE
```

---

# 5. Client API frontend

Fichier :

```text
frontend/core/api.js
```

Il utilise :

```text
XMLHttpRequest
```

Exemple :

```javascript
LoftApi.get(
    "backend/api/weather.php",
    function (response) {

        if (!response.success) {
            return;
        }

        console.log(response.data);
    }
);
```

---

# 6. Endpoint de test

Fichier :

```text
backend/api/test.php
```

URL :

```text
GET /ipad/backend/api/test.php
```

Rôle :

* vérifier PHP ;
* vérifier le routage Web Station ;
* vérifier les appels frontend → backend.

Endpoint réservé au développement.

---

# 7. API météo

Fichier :

```text
backend/api/weather.php
```

URL :

```text
GET /ipad/backend/api/weather.php
```

Source :

```text
Open-Meteo : modèle meteofrance_arome_france
Open-Meteo Air Quality API
```

Architecture :

```text
weather.js
    ↓
weather.php
    ↓
Open-Meteo
    ↓
JSON simplifié
    ↓
weather.js
```

---

# 8. Réponse météo

Structure générale :

```json
{
  "success": true,
  "data": {
    "current": {
      "temperature": 21.1,
      "weatherCode": 0,
      "windSpeed": 8.8,
      "windDirection": 210,
      "updatedAt": "2026-09-05T15:00"
    },
    "airQuality": {
      "europeanAqi": 35,
      "pm2_5": 8.2,
      "pm10": 14.1
    },
    "precipitation15": [],
    "daily": []
  }
}
```

## `current`

Exemple :

```json
{
  "temperature": 21.1,
  "weatherCode": 0,
  "windSpeed": 8.8,
  "windDirection": 210,
  "updatedAt": "2026-07-18T22:45"
}
```

## `daily`

Exemple :

```json
{
  "date": "2026-07-19",
  "weatherCode": 2,
  "temperatureMin": 17.3,
  "temperatureMax": 26.8,
  "precipitationProbabilityMax": 40,
  "hourly": []
}
```

## `hourly`

Exemple :

```json
{
  "hour": 15,
  "temperature": 24.3,
  "weatherCode": 61,
  "precipitationProbability": 70,
  "precipitation": 1.2
}
```

## `precipitation15`

La météo renvoie jusqu’à 96 créneaux de 15 minutes pour les prochaines
24 heures. Les valeurs proviennent du modèle `meteofrance_arome_france`.

```json
{
  "time": "2026-09-05T15:15",
  "precipitation": 0.2,
  "probability": 60
}
```

L’interface affiche ces créneaux sous forme d’un histogramme bleu pleine largeur.

## `airQuality`

Les données viennent de l’API qualité de l’air Open-Meteo.

```json
{
  "europeanAqi": 35,
  "pm2_5": 8.2,
  "pm10": 14.1
}
```

---

# 9. API Photos — architecture générale

La photothèque originale est stockée dans :

```text
/volume1/photo
```

PHP n’y accède pas directement.

Les métadonnées sont indexées dans :

```text
/volume1/loftstation/photos.db
```

Les images optimisées sont stockées dans :

```text
/volume1/loftstation/cache/photos/
```

Le Photo Service Python écoute localement sur :

```text
127.0.0.1:8765
```

Flux :

```text
Frontend
    ↓
API PHP
    ↓
SQLite / cache
    ↓ si nécessaire
Photo Service Python
    ↓
ImageMagick
    ↓
cache JPEG
```

---

# 10. Base SQLite Photos

Fichier :

```text
/volume1/loftstation/photos.db
```

## Table `photos`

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
```

## Table `folders`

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

Cette table est utilisée pour construire l’arborescence rapidement.

---

# 11. `photos-random.php`

Fichier :

```text
backend/api/photos-random.php
```

URL :

```text
GET /ipad/backend/api/photos-random.php?count=20
```

Rôle :

* sélectionner des photos aléatoires ;
* alimenter le diaporama.

Paramètre :

```text
count
```

Limite actuelle recommandée :

```text
1 à 50
```

Réponse :

```json
{
  "success": true,
  "data": {
    "total": 241691,
    "count": 20,
    "photos": [
      {
        "id": 184532,
        "name": "IMG_1234.jpg",
        "path": "PC Schwanx/2024/IMG_1234.jpg",
        "folder": "PC Schwanx/2024",
        "extension": ".jpg",
        "size": 3456789,
        "modified": 1700000000
      }
    ]
  }
}
```

---

# 12. `photo.php`

Fichier :

```text
backend/api/photo.php
```

URL :

```text
GET /ipad/backend/api/photo.php?id=184532
```

Rôle :

* fournir au navigateur une image JPEG optimisée ;
* générer automatiquement le cache si nécessaire.

Fonctionnement :

```text
photo.php?id=...
    ↓
cache existe ?
    ├── oui → image/jpeg
    └── non
         ↓
      Photo Service Python
         ↓
      ImageMagick
         ↓
      cache créé
         ↓
      image/jpeg
```

Réponse normale :

```text
Content-Type: image/jpeg
```

Erreurs possibles :

```text
PHOTO_ID_MISSING
PHOTO_ID_INVALID
PHOTO_SERVICE_UNAVAILABLE
PHOTO_GENERATION_FAILED
PHOTO_CACHE_NOT_CREATED
PHOTO_CACHE_NOT_READABLE
```

---

# 13. Photo Service Python

Service :

```text
tools/photo_service.py
```

Adresse :

```text
http://127.0.0.1:8765
```

Il n’est pas exposé directement au réseau.

---

## 13.1 Healthcheck

```text
GET /health
```

Réponse :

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

## 13.2 Génération d’une photo

```text
GET /generate?id=184532
```

Réponse si génération :

```json
{
  "success": true,
  "data": {
    "id": 184532,
    "generated": true,
    "cached": false
  }
}
```

Réponse si déjà en cache :

```json
{
  "success": true,
  "data": {
    "id": 184532,
    "generated": false,
    "cached": true
  }
}
```

---

# 14. `photos-folder.php`

Fichier :

```text
backend/api/photos-folder.php
```

Rôle :

* retourner les photos directement contenues dans un dossier ;
* pagination avec `limit` et `offset`.

Exemple :

```text
GET /ipad/backend/api/photos-folder.php?folder=PC%20Schwanx%2F2024&limit=200&offset=0
```

Réponse :

```json
{
  "success": true,
  "data": {
    "folder": "PC Schwanx/2024",
    "total": 547,
    "offset": 0,
    "limit": 200,
    "hasMore": true,
    "photos": []
  }
}
```

Important :

Le dossier doit correspondre à la valeur exacte du champ `folder` de SQLite.

---

# 15. `photos-around.php`

Fichier :

```text
backend/api/photos-around.php
```

Rôle :

* retrouver une photo par ID ;
* déterminer sa position dans son dossier ;
* renvoyer une fenêtre autour de cette photo.

Exemple :

```text
GET /ipad/backend/api/photos-around.php?id=184532&radius=50
```

Réponse :

```json
{
  "success": true,
  "data": {
    "folder": "PC Schwanx/2024/Vacances",
    "position": 486,
    "total": 824,
    "selectedIndex": 50,
    "offset": 436,
    "hasPrevious": true,
    "hasNext": true,
    "photos": []
  }
}
```

Utilisation principale :

```text
tap sur une photo du diaporama
    ↓
photos-around.php
    ↓
photo courante + voisinage
    ↓
explorateur
```

Cette méthode évite de charger un dossier entier.

---

# 16. `photo-folders.php`

Fichier :

```text
backend/api/photo-folders.php
```

Rôle :

* retourner les enfants directs d’un dossier ;
* alimenter l’arborescence progressive.

La racine est représentée par :

```text
parent = ""
```

---

## 16.1 Racine

```text
GET /ipad/backend/api/photo-folders.php
```

Réponse :

```json
{
  "success": true,
  "data": {
    "parent": "",
    "count": 6,
    "folders": [
      {
        "name": "PC Schwanx",
        "path": "PC Schwanx",
        "hasChildren": true
      }
    ]
  }
}
```

---

## 16.2 Sous-dossier

```text
GET /ipad/backend/api/photo-folders.php?parent=PC%20Schwanx
```

Réponse :

```json
{
  "success": true,
  "data": {
    "parent": "PC Schwanx",
    "count": 12,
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

Cette API utilise directement la table SQLite :

```text
folders
```

et non plus un `SELECT DISTINCT folder` sur les 241 000 photos.

---

# 17. Arborescence frontend

Le frontend charge uniquement les niveaux nécessaires.

Principe :

```text
photo-folders.php
    ↓
racine
    ↓ tap ▶
photo-folders.php?parent=...
    ↓
enfants directs
```

Chaque nœud contient :

```text
name
path
hasChildren
```

Le dossier courant peut être ouvert automatiquement à partir du champ :

```text
folder
```

de la photo affichée.

---

# 18. Sélection d’un dossier

Un tap sur le nom d’un dossier entraîne :

```text
selectTreeFolder()
    ↓
highlightTreeFolder()
    ↓
loadBrowserFolder()
    ↓
photos-folder.php
    ↓
première photo du dossier
```

Un dossier sans photo directe peut retourner :

```text
photos: []
```

Le frontend affiche alors :

```text
Aucune photo directement dans ce dossier.
```

---

# 19. Pagination

Convention :

```text
offset
limit
```

Réponse recommandée :

```json
{
  "success": true,
  "data": {
    "items": [],
    "offset": 0,
    "limit": 100,
    "total": 1000,
    "hasMore": true
  }
}
```

État actuel :

* `photos-folder.php` : pagination disponible ;
* frontend : charge jusqu’à 200 photos lorsqu’un dossier est sélectionné ;
* `photos-around.php` : fenêtre centrée autour d’une photo.

Amélioration future :

```text
pagination transparente / fenêtre glissante
```

---

# 20. Cache navigateur

Les images servies par `photo.php` peuvent utiliser :

```text
Cache-Control: public, max-age=86400
```

Une photo associée à un ID est considérée stable tant que l’index n’est pas reconstruit avec un mapping différent.

---

# 21. ImageMagick

Commande système :

```text
/bin/convert
```

Traitements :

```text
-auto-orient
-resize 1600x1600>
-strip
-quality 82
```

Formats d’entrée disponibles notamment :

```text
JPEG
PNG
HEIC
TIFF
WEBP
```

Sortie :

```text
JPEG
```

---

# 22. Emplacement du cache Photos

Racine :

```text
/volume1/loftstation/cache/photos/
```

Organisation :

```text
bucket = photo_id // 1000
```

Exemple :

```text
ID 184532

/volume1/loftstation/cache/photos/184/184532.jpg
```

---

# 23. Reconstruction de la base Photos

Script :

```text
tools/build_photo_index_sqlite.py
```

Source :

```text
/volume1/photo
```

Destination :

```text
/volume1/loftstation/photos.db
```

Le script reconstruit :

```text
photos
folders
metadata
```

Les dossiers Synology suivants sont ignorés :

```text
@eaDir
```

---

# 24. Performance

Règles importantes :

* ne jamais scanner `/volume1/photo` pendant une requête HTTP utilisateur ;
* ne jamais charger toute la photothèque côté iPad ;
* ne jamais générer toute l’arborescence DOM d’un coup ;
* privilégier les requêtes SQLite indexées ;
* charger les enfants d’un dossier à la demande ;
* servir des JPEG optimisés ;
* utiliser le cache ;
* précharger la photo suivante dans le diaporama.

---

# 25. Timeouts

Les appels externes ou locaux doivent avoir un timeout.

Exemple PHP vers Photo Service :

```php
curl_setopt(
    $ch,
    CURLOPT_TIMEOUT,
    20
);

curl_setopt(
    $ch,
    CURLOPT_CONNECTTIMEOUT,
    2
);
```

---

# 26. Sécurité

Principes :

* aucun mot de passe DSM dans le frontend ;
* aucun mot de passe `iweuss` stocké dans PHP ;
* Photo Service local uniquement ;
* PHP ne lit pas directement `/volume1/photo` ;
* les images sont référencées par ID SQLite ;
* aucune clé API future dans JavaScript ;
* secrets futurs dans le backend ;
* si Loft Station devient accessible depuis Internet, audit de sécurité obligatoire.

---

# 27. API Google Calendar

Endpoint envisagé :

```text
backend/api/calendar.php
```

Fonctionnalités livrées :

* calendriers disponibles ;
* événements semaine ;
* filtrage ;
* semaine précédente / suivante.
* filtres par agenda ;
* ouverture d’un événement dans une fenêtre modale ;
* découverte des agendas accessibles avec `?discover=1` ;
* test d’accès direct avec `?probe=CALENDAR_ID`.

Architecture :

```text
calendar.js
    ↓
calendar.php
    ↓
Google Calendar API
```

Tokens OAuth uniquement côté backend.

---

# 28. API Chat IA

Endpoint envisagé :

```text
backend/api/chat.php
```

Configuration :

```text
backend/config/chat.php
```

Gemini est le fournisseur actif. Les modèles et clés sont définis dans ce
fichier backend et ne sont jamais envoyés au navigateur. Le fichier de
configuration du NAS est exclu du déploiement miroir pour préserver les secrets.

## Lecture de la configuration

```text
GET /ipad/backend/api/chat.php
```

La réponse expose uniquement les noms de fournisseurs, modèles et l’état
`configured`; elle n’expose aucune clé.

## Envoi d’un message

Exemple de requête :

```json
{
  "provider": "gemini",
  "model": "gemini-3.6-flash",
  "messages": [
    {"role": "user", "content": "Bonjour"}
  ]
}
```

```text
POST /ipad/backend/api/chat.php
Content-Type: application/json
```

La réponse contient `message`, `model`, `provider`, `finishReason` et les
fichiers produits éventuels.

L’appel Gemini conserve les paramètres de réflexion et d’échantillonnage par
défaut du modèle : il n’envoie ni `thinkingBudget`, ni `temperature`, `topP`
ou `topK`. Ajouter `thinkingLevel` uniquement si un niveau explicite est
nécessaire et pris en charge par le modèle choisi, dans
`generationConfig.thinkingConfig`.

## Fichiers produits et PDF

Un fichier produit par le modèle est encadré par :

```text
[FILE name="document.txt" type="text/plain"]
Contenu
[/FILE]
```

Les fichiers sont conservés dans `/volume1/loftstation/chat-files/` et servis
par `backend/api/chat-file.php`. Les PDF textuels sont convertis côté backend
pour être consultables dans une modale de l’application.

L’envoi par mail utilise l’action POST `email` et le destinataire par défaut
`stephane.barranx@gmail.com`. Le service `mail()` de PHP doit être configuré
sur le NAS.

Les clés API restent exclusivement côté serveur.

---

# 29. API Caméra

Endpoint :

```text
backend/api/camera.php
```

La configuration est conservée dans `backend/config/camera.php` sur le NAS.

## Liste des archives

```text
GET /ipad/backend/api/camera.php?action=days
```

Les archives sont lues depuis :

```text
/volume1/surveillance/Entrée
```

La réponse regroupe les sept derniers jours et les périodes `AM` / `PM`.

## Live

```text
GET /ipad/backend/api/camera.php?action=live
```

Le backend relaie le flux MJPEG de la D-Link DCS-932L. Les identifiants ne
doivent jamais être placés dans le frontend.

## Archive vidéo

```text
GET /ipad/backend/api/camera.php?action=archive&file=...
```

Le backend vérifie que le fichier reste dans le répertoire d’archives avant de
le servir en `video/mp4`.

---

# 30. Domotique — future

Équipement actuel identifié :

```text
Roborock
```

Architecture possible :

```text
Loft Station
    ↓
Home Assistant
    ↓
Roborock
```

---

# 31. Méthodes HTTP

## GET

Utilisé pour :

* météo ;
* photos ;
* dossiers ;
* calendrier ;
* état domotique.

## POST

À privilégier pour :

* chat IA ;
* commandes domotiques ;
* futures écritures ;
* requêtes complexes.

---

# 32. Corps JSON pour POST

Format recommandé :

```text
Content-Type: application/json
```

Lecture PHP :

```php
$raw = file_get_contents(
    'php://input'
);

$data = json_decode(
    $raw,
    true
);
```

---

# 33. Convention de nommage

Endpoints :

```text
lowercase-with-dashes.php
```

Exemples :

```text
photos-random.php
photos-folder.php
photos-around.php
photo-folders.php
```

Champs JSON :

```text
camelCase
```

Exemples :

```text
selectedIndex
hasPrevious
hasNext
weatherCode
temperatureMax
```

Codes d’erreur :

```text
UPPER_SNAKE_CASE
```

---

# 34. État actuel des APIs

Fonctionnelles :

```text
test.php
weather.php

photos-random.php
photo.php
photos-folder.php
photos-around.php
photo-folders.php
calendar.php
chat.php
chat-file.php

music-home.php
music-artists.php
music-artist.php
music-albums.php
music-album.php
music-search.php
music-folder.php
music-folder-playlist.php
music-cover.php
music-stream.php
music-test-tracks.php (provisoire)
```

Service local fonctionnel :

```text
Photo Service Python
127.0.0.1:8765

Music Service Python
127.0.0.1:8766
```

À venir :

```text
domotique
```

Le tableau de bord Accueil consomme `weather.php`, `calendar.php` pour la date
du jour et `photos-random.php?count=1` pour la photo du jour. Il ne contient
aucune API backend supplémentaire.

---

# 35. Principe fondamental

Le frontend ne doit pas connaître les détails internes des services.

Exemple :

```text
photos.js
```

ne doit pas savoir :

* où se trouvent physiquement les fichiers originaux ;
* comment ImageMagick fonctionne ;
* comment Python accède à la photothèque ;
* comment SQLite est structurée en détail.

Il doit seulement connaître les APIs publiques :

```text
photos-random.php
photo.php
photos-folder.php
photos-around.php
photo-folders.php
```

Même principe futur pour :

```text
Open-Meteo
Google Calendar
OpenAI
Claude
Gemini
Roborock
```

Le backend reste la couche d’abstraction entre Loft Station et les services réels.

---

# 36. API Loft Music

Les endpoints Music sont servis sous `backend/api/` et utilisent le format
JSON standard `success` / `data` ou `success` / `error`. Les identifiants
d’artistes, albums et titres sont des chaînes hexadécimales de 16 caractères.
Les chemins de fichiers audio ne sont jamais transmis au navigateur.

## `music-home.php`

```text
GET /ipad/backend/api/music-home.php
```

Sans paramètre. Renvoie les albums récents et aléatoires, les artistes les plus
fournis, les genres et les playlists construites depuis les dossiers. Les
champs de données sont `recentAlbums`, `randomAlbums`, `topArtists`, `genres`
et `folderPlaylists`.

## `music-artists.php`

```text
GET /ipad/backend/api/music-artists.php?offset=0&limit=60&sort=name
```

Paramètres optionnels : `offset` (défaut 0), `limit` (défaut 60, maximum 200)
et `sort` (`name` ou `tracks`). Renvoie `items`, `offset`, `limit`, `total` et
`hasMore`. Seuls les artistes ayant au moins un album sont listés.

## `music-artist.php`

```text
GET /ipad/backend/api/music-artist.php?id=0123456789abcdef
```

Paramètre obligatoire : `id`. Renvoie l’artiste, ses albums, les albums sur
lesquels il apparaît (`appearsOn`), ses titres principaux (`topTracks`), ses
informations de pochette et, si disponible, sa couleur dominante.

## `music-albums.php`

```text
GET /ipad/backend/api/music-albums.php?offset=0&limit=60&sort=name
```

Paramètres optionnels : `offset`, `limit` (maximum 200) et `sort` (`added`,
`name`, `year` ou `artist`). Renvoie une page au format `items`, `offset`,
`limit`, `total`, `hasMore`. Les albums de type singles sont exclus.

## `music-album.php`

```text
GET /ipad/backend/api/music-album.php?id=0123456789abcdef
```

Paramètre obligatoire : `id`. Renvoie les métadonnées de l’album, son artiste,
la durée et le nombre de disques, les URL de pochette `cover` et `coverLarge`,
la couleur dominante éventuelle, et `tracks`. Chaque titre contient son
identifiant, son titre, sa durée, son disque et numéro de piste, son artiste,
ses invités, son album et son indicateur `playable`.

## `music-search.php`

```text
GET /ipad/backend/api/music-search.php?q=texte
```

Paramètre `q`. À partir de deux caractères, effectue la recherche dans les
artistes, albums et titres ; renvoie `query`, `best`, `artists`, `albums` et
`tracks`. En dessous de deux caractères, les listes sont vides et `best` vaut
`null`. La recherche plein texte utilise FTS5 si disponible, avec une
recherche `LIKE` de repli.

## `music-random-track.php`

```text
GET /ipad/backend/api/music-random-track.php
```

Sans paramètre. Renvoie un titre au hasard parmi les fichiers MP3 lisibles, au
format standard d’un titre Music sous `data.track`. Si aucun MP3 lisible
n’existe, `track` vaut `null`. La réponse ne contient aucun chemin de fichier.

## `music-folder.php`

```text
GET /ipad/backend/api/music-folder.php
GET /ipad/backend/api/music-folder.php?path=Artiste/Album
```

`path` est optionnel ; s’il est fourni, il doit correspondre à un dossier
indexé. Renvoie `path`, `name`, `parent`, les sous-dossiers directs dans
`folders` et les titres directement présents dans `tracks`. Le paramètre
`recursive` n’est pas implémenté par l’endpoint actuel.

## `music-folder-playlist.php`

```text
GET /ipad/backend/api/music-folder-playlist.php
GET /ipad/backend/api/music-folder-playlist.php?id=0123456789abcdef
```

Sans `id`, renvoie la liste des playlists de dossiers (`id`, `name`,
`trackCount`). Avec `id`, renvoie ces métadonnées, les URL des pochettes pour
la mosaïque (`covers`) et les titres ordonnés (`tracks`).

## `music-cover.php`

```text
GET /ipad/backend/api/music-cover.php?album=0123456789abcdef&size=small
```

Paramètre obligatoire `album` ; `size` vaut `small` (défaut) ou `large`.
Renvoie l’image JPEG mise en cache ; si nécessaire, demande sa génération au
Music Service. Répond par une erreur JSON si aucune pochette ne peut être
produite.

## `music-stream.php`

```text
GET /ipad/backend/api/music-stream.php?id=0123456789abcdef
HEAD /ipad/backend/api/music-stream.php?id=0123456789abcdef
```

Paramètre obligatoire `id`. Relaye le flux du Music Service sur
`127.0.0.1:8766` et transmet l’en-tête `Range` ainsi que les réponses
`206 Partial Content` et en-têtes audio nécessaires à Safari iOS. Aucun chemin
de fichier n’est accepté par le navigateur.

## `music-test-tracks.php` — provisoire

```text
GET /ipad/backend/api/music-test-tracks.php?offset=0&limit=50
```

Endpoint temporaire de la page `frontend/tests/music-test.html`. `offset`
vaut 0 par défaut ; `limit` vaut 50 par défaut et est plafonné à 200. Les
résultats sont relayés depuis la route de diagnostic du Music Service. Cet
endpoint de test ne remplace pas le catalogue `music-home.php`,
`music-albums.php` et `music-album.php`.
