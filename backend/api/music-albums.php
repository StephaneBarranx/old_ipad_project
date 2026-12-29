<?php
/**
 * Loft Music - liste des albums.
 *
 * GET /ipad/backend/api/music-albums.php?offset=0&limit=50&sort=added|name|year|artist
 */

require __DIR__ . '/music-lib.php';

list($offset, $limit) = music_paging(60);

$sorts = [
    'added' => 'al.added DESC',
    'name' => 'al.title COLLATE NOCASE',
    'year' => 'al.year DESC',
    'artist' => 'a.sort_name, al.year',
];
$sort = isset($_GET['sort'], $sorts[$_GET['sort']]) ? $sorts[$_GET['sort']] : $sorts['name'];

$total = music_row("SELECT COUNT(*) AS n FROM albums WHERE is_singles = 0");
$rows = music_rows(
    MUSIC_ALBUM_SELECT . " WHERE al.is_singles = 0 ORDER BY " . $sort . " LIMIT :limit OFFSET :offset",
    ['limit' => $limit, 'offset' => $offset]
);

music_ok(music_page(array_map('music_format_album', $rows), $offset, $limit, (int) $total['n']));
