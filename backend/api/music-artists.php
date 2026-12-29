<?php
/**
 * Loft Music - liste des artistes.
 *
 * GET /ipad/backend/api/music-artists.php?offset=0&limit=50&sort=name|tracks
 *
 * Seuls les artistes ayant au moins un album sont listés (les artistes
 * invités apparaissent dans la recherche et sur les pages de titres).
 */

require __DIR__ . '/music-lib.php';

list($offset, $limit) = music_paging(60);
$sort = isset($_GET['sort']) && $_GET['sort'] === 'tracks' ? 'a.track_count DESC' : 'a.sort_name';

$total = music_row("SELECT COUNT(*) AS n FROM artists WHERE album_count > 0");
$rows = music_rows(
    MUSIC_ARTIST_SELECT . " WHERE a.album_count > 0 ORDER BY " . $sort . " LIMIT :limit OFFSET :offset",
    ['limit' => $limit, 'offset' => $offset]
);

music_ok(music_page(array_map('music_format_artist', $rows), $offset, $limit, (int) $total['n']));
