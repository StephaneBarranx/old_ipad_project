<?php
/**
 * Loft Music - fonctions communes aux endpoints music-*.php.
 *
 * Lecture seule de /volume1/loftstation/music.db, produite par
 * tools/build_music_index.py. Les pochettes sont générées par le
 * Music Service Python et lues dans le cache.
 */

if (basename($_SERVER['SCRIPT_FILENAME']) === basename(__FILE__)) {
    http_response_code(404);
    exit;
}

// Les variables d'environnement ne servent qu'aux tests hors NAS.
define('MUSIC_DB_PATH', getenv('LOFT_MUSIC_DB') ?: '/volume1/loftstation/music.db');
define('MUSIC_COVER_CACHE', getenv('LOFT_MUSIC_COVERS') ?: '/volume1/loftstation/cache/music/covers');
define('MUSIC_SERVICE_URL', getenv('LOFT_MUSIC_SERVICE') ?: 'http://127.0.0.1:8766');
const MUSIC_COVER_SIZES = ['small', 'large'];

function music_ok($data)
{
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['success' => true, 'data' => $data]);
    exit;
}

function music_error($code, $message, $status = 200)
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'success' => false,
        'error' => ['code' => $code, 'message' => $message],
    ]);
    exit;
}

function music_db()
{
    static $db = null;

    if ($db !== null) {
        return $db;
    }

    if (!class_exists('SQLite3')) {
        music_error('SQLITE_NOT_AVAILABLE', 'Extension SQLite3 indisponible');
    }

    if (!is_readable(MUSIC_DB_PATH)) {
        music_error('MUSIC_DATABASE_NOT_FOUND', 'Base music.db introuvable : lancer build_music_index.py');
    }

    $db = new SQLite3(MUSIC_DB_PATH, SQLITE3_OPEN_READONLY);
    $db->busyTimeout(3000);
    return $db;
}

function music_rows($sql, $params = [])
{
    $statement = music_db()->prepare($sql);

    foreach ($params as $name => $value) {
        $type = is_int($value) ? SQLITE3_INTEGER : SQLITE3_TEXT;
        $statement->bindValue(':' . $name, $value, $type);
    }

    $result = $statement->execute();
    $rows = [];

    while ($row = $result->fetchArray(SQLITE3_ASSOC)) {
        $rows[] = $row;
    }

    return $rows;
}

function music_row($sql, $params = [])
{
    $rows = music_rows($sql, $params);
    return $rows ? $rows[0] : null;
}

function music_id_param($name)
{
    $value = isset($_GET[$name]) ? $_GET[$name] : '';

    if ($value === '') {
        music_error('MUSIC_ID_MISSING', 'Paramètre ' . $name . ' manquant');
    }

    if (!preg_match('/^[0-9a-f]{16}$/', $value)) {
        music_error('MUSIC_ID_INVALID', 'Identifiant invalide');
    }

    return $value;
}

function music_paging($defaultLimit = 50, $maxLimit = 200)
{
    $offset = isset($_GET['offset']) ? (int) $_GET['offset'] : 0;
    $limit = isset($_GET['limit']) ? (int) $_GET['limit'] : $defaultLimit;

    return [max(0, $offset), min($maxLimit, max(1, $limit))];
}

function music_page($items, $offset, $limit, $total)
{
    return [
        'items' => $items,
        'offset' => $offset,
        'limit' => $limit,
        'total' => $total,
        'hasMore' => $offset + count($items) < $total,
    ];
}

/* ------------------------------------------------------------------------
 * Pochettes
 * --------------------------------------------------------------------- */

function music_cover_path($albumId, $size)
{
    return MUSIC_COVER_CACHE . '/' . substr($albumId, 0, 2) . '/' . $albumId . '-' . $size . '.jpg';
}

function music_cover_url($albumId, $hasCover, $size = 'small')
{
    if (!$hasCover) {
        return null;
    }

    return 'backend/api/music-cover.php?album=' . $albumId . '&size=' . $size;
}

/**
 * Demande au Music Service de préparer la pochette d'un album
 * (deux tailles et couleur dominante). Renvoie la couleur ou null.
 */
function music_ensure_cover($albumId)
{
    $colorFile = MUSIC_COVER_CACHE . '/' . substr($albumId, 0, 2) . '/' . $albumId . '.color';

    if (!is_file($colorFile)) {
        $curl = curl_init(MUSIC_SERVICE_URL . '/cover?album=' . $albumId);
        curl_setopt_array($curl, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 2,
            CURLOPT_TIMEOUT => 15,
        ]);
        curl_exec($curl);
        curl_close($curl);
    }

    if (!is_file($colorFile)) {
        return null;
    }

    $color = trim(file_get_contents($colorFile));
    return preg_match('/^#[0-9a-f]{6}$/i', $color) ? $color : null;
}

/* ------------------------------------------------------------------------
 * Mise en forme des réponses
 * --------------------------------------------------------------------- */

function music_format_album($row)
{
    $hasCover = $row['cover_source'] !== '' && $row['cover_source'] !== null;

    return [
        'id' => $row['id'],
        'title' => $row['title'],
        'year' => $row['year'],
        'trackCount' => (int) $row['track_count'],
        'isCompilation' => (bool) $row['is_compilation'],
        'isSingles' => (bool) $row['is_singles'],
        'artist' => ['id' => $row['artist_id'], 'name' => $row['artist_name']],
        'cover' => music_cover_url($row['id'], $hasCover),
    ];
}

function music_format_artist($row)
{
    $hasCover = !empty($row['cover_source']);

    return [
        'id' => $row['id'],
        'name' => $row['name'],
        'albumCount' => (int) $row['album_count'],
        'trackCount' => (int) $row['track_count'],
        'image' => $hasCover ? music_cover_url($row['cover_album_id'], true) : null,
    ];
}

/**
 * Titres avec leur artiste principal, leurs invités et leur album.
 * $tracks : lignes de la table tracks jointes à artists (artist_name) et albums (album_title).
 */
function music_format_tracks($rows)
{
    if (!$rows) {
        return [];
    }

    $ids = [];
    foreach ($rows as $row) {
        $ids[] = "'" . $row['id'] . "'";
    }

    $guests = [];
    $guestRows = music_rows(
        "SELECT ta.track_id, a.id, a.name FROM track_artists ta JOIN artists a ON a.id = ta.artist_id
         WHERE ta.role = 'guest' AND ta.track_id IN (" . implode(',', $ids) . ")"
    );
    foreach ($guestRows as $guest) {
        $guests[$guest['track_id']][] = ['id' => $guest['id'], 'name' => $guest['name']];
    }

    $items = [];
    foreach ($rows as $row) {
        $items[] = [
            'id' => $row['id'],
            'title' => $row['title'],
            'duration' => (int) $row['duration'],
            'disc' => (int) $row['disc'],
            'trackNo' => (int) $row['track_no'],
            'artist' => ['id' => $row['artist_id'], 'name' => $row['artist_name']],
            'guests' => isset($guests[$row['id']]) ? $guests[$row['id']] : [],
            'album' => [
                'id' => $row['album_id'],
                'title' => $row['album_title'],
                'cover' => music_cover_url($row['album_id'], !empty($row['cover_source'])),
            ],
            'playable' => (bool) $row['readable'],
        ];
    }

    return $items;
}

const MUSIC_ALBUM_SELECT = "SELECT al.*, a.name AS artist_name FROM albums al JOIN artists a ON a.id = al.artist_id";

const MUSIC_ARTIST_SELECT = "SELECT a.*, al.cover_source FROM artists a LEFT JOIN albums al ON al.id = a.cover_album_id";

const MUSIC_TRACK_SELECT = "SELECT t.*, a.name AS artist_name, al.title AS album_title, al.cover_source
    FROM tracks t JOIN artists a ON a.id = t.artist_id JOIN albums al ON al.id = t.album_id";
