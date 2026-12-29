<?php
/**
 * Loft Music - page d'un album.
 *
 * GET /ipad/backend/api/music-album.php?id=...
 *
 * Prépare la pochette au premier affichage pour renvoyer sa couleur
 * dominante (dégradé de l'en-tête).
 */

require __DIR__ . '/music-lib.php';

$id = music_id_param('id');

$album = music_row(MUSIC_ALBUM_SELECT . " WHERE al.id = :id", ['id' => $id]);
if (!$album) {
    music_error('MUSIC_ALBUM_NOT_FOUND', 'Album introuvable');
}

$tracks = music_rows(
    MUSIC_TRACK_SELECT . " WHERE t.album_id = :id ORDER BY t.disc, t.track_no, t.title COLLATE NOCASE",
    ['id' => $id]
);

$data = music_format_album($album);
$data['duration'] = (int) $album['duration'];
$data['discCount'] = (int) $album['disc_count'];
$data['coverLarge'] = music_cover_url($album['id'], (bool) $album['cover_source'], 'large');
$data['color'] = $album['cover_source'] ? music_ensure_cover($album['id']) : null;
$data['tracks'] = music_format_tracks($tracks);

music_ok($data);
