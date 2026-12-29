<?php
/**
 * Loft Music - pochette d'un album.
 *
 * GET /ipad/backend/api/music-cover.php?album=...&size=small|large
 *
 * small : 300 px (grilles et listes), large : 640 px (en-têtes, lecteur).
 * Servie depuis le cache, générée par le Music Service si absente.
 */

require __DIR__ . '/music-lib.php';

$albumId = music_id_param('album');
$size = isset($_GET['size']) && in_array($_GET['size'], MUSIC_COVER_SIZES, true) ? $_GET['size'] : 'small';

$path = music_cover_path($albumId, $size);

if (!is_file($path)) {
    music_ensure_cover($albumId);
}

if (!is_file($path)) {
    music_error('MUSIC_COVER_NOT_FOUND', 'Pas de pochette pour cet album', 404);
}

header('Content-Type: image/jpeg');
header('Content-Length: ' . filesize($path));
header('Cache-Control: public, max-age=604800');
readfile($path);
