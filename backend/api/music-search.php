<?php
/**
 * Loft Music - recherche instantanée.
 *
 * GET /ipad/backend/api/music-search.php?q=texte
 *
 * Recherche plein texte (FTS5, insensible aux accents, préfixes) dans les
 * artistes, albums et titres. Si le SQLite de PHP n'a pas FTS5, recherche
 * LIKE sur les tables principales.
 */

require __DIR__ . '/music-lib.php';

$query = isset($_GET['q']) ? trim($_GET['q']) : '';

if (mb_strlen($query) < 2) {
    music_ok(['query' => $query, 'best' => null, 'artists' => [], 'albums' => [], 'tracks' => []]);
}

function music_search_ids($query)
{
    $tokens = preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($query), -1, PREG_SPLIT_NO_EMPTY);
    if (!$tokens) {
        return null;
    }

    $match = implode(' ', array_map(function ($token) {
        return '"' . $token . '"*';
    }, $tokens));

    $db = music_db();
    $db->enableExceptions(true);

    try {
        $rows = music_rows(
            "SELECT kind, ref_id FROM search WHERE search MATCH :match ORDER BY bm25(search) LIMIT 200",
            ['match' => $match]
        );
    } catch (Exception $e) {
        $rows = null;
    }

    $db->enableExceptions(false);

    if ($rows === null) {
        return null;
    }

    $ids = ['artist' => [], 'album' => [], 'track' => []];
    foreach ($rows as $row) {
        $ids[$row['kind']][] = $row['ref_id'];
    }

    return $ids;
}

function music_in_list($ids)
{
    return implode(',', array_map(function ($id) {
        return "'" . preg_replace('/[^0-9a-f]/', '', $id) . "'";
    }, $ids));
}

/** Conserve l'ordre de pertinence de FTS5. */
function music_order_by_ids($rows, $ids)
{
    $position = array_flip($ids);
    usort($rows, function ($a, $b) use ($position) {
        return $position[$a['id']] - $position[$b['id']];
    });
    return $rows;
}

$ids = music_search_ids($query);

if ($ids !== null) {
    $artistIds = array_slice($ids['artist'], 0, 6);
    $albumIds = array_slice($ids['album'], 0, 12);
    $trackIds = array_slice($ids['track'], 0, 30);

    $artists = $artistIds ? music_order_by_ids(
        music_rows(MUSIC_ARTIST_SELECT . " WHERE a.id IN (" . music_in_list($artistIds) . ")"), $artistIds) : [];
    $albums = $albumIds ? music_order_by_ids(
        music_rows(MUSIC_ALBUM_SELECT . " WHERE al.id IN (" . music_in_list($albumIds) . ")"), $albumIds) : [];
    $tracks = $trackIds ? music_order_by_ids(
        music_rows(MUSIC_TRACK_SELECT . " WHERE t.id IN (" . music_in_list($trackIds) . ")"), $trackIds) : [];
} else {
    $like = '%' . $query . '%';
    $artists = music_rows(MUSIC_ARTIST_SELECT . " WHERE a.name LIKE :q ORDER BY a.track_count DESC LIMIT 6", ['q' => $like]);
    $albums = music_rows(MUSIC_ALBUM_SELECT . " WHERE al.title LIKE :q AND al.is_singles = 0 LIMIT 12", ['q' => $like]);
    $tracks = music_rows(MUSIC_TRACK_SELECT . " WHERE t.title LIKE :q LIMIT 30", ['q' => $like]);
}

// Meilleur résultat : un artiste dont un mot commence par la recherche, sinon le premier album, sinon le premier titre.
$best = null;
$needle = mb_strtolower($query);
foreach ($artists as $artist) {
    $name = mb_strtolower($artist['name']);
    if (mb_strpos($name, $needle) === 0 || mb_strpos($name, ' ' . $needle) !== false) {
        $best = ['type' => 'artist', 'item' => music_format_artist($artist)];
        break;
    }
}
$albums = array_values(array_filter($albums, function ($album) {
    return !$album['is_singles'];
}));
if (!$best && $albums) {
    $best = ['type' => 'album', 'item' => music_format_album($albums[0])];
}
if (!$best && $tracks) {
    $formatted = music_format_tracks([$tracks[0]]);
    $best = ['type' => 'track', 'item' => $formatted[0]];
}

music_ok([
    'query' => $query,
    'best' => $best,
    'artists' => array_map('music_format_artist', $artists),
    'albums' => array_map('music_format_album', $albums),
    'tracks' => music_format_tracks($tracks),
]);
