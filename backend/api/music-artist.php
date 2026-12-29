<?php
/**
 * Loft Music - page d'un artiste.
 *
 * GET /ipad/backend/api/music-artist.php?id=...
 *
 * Albums (du plus récent au plus ancien), titres isolés, participations
 * (titres en invité ou sur des compilations) et titres principaux.
 */

require __DIR__ . '/music-lib.php';

$id = music_id_param('id');

$artist = music_row(MUSIC_ARTIST_SELECT . " WHERE a.id = :id", ['id' => $id]);
if (!$artist) {
    music_error('MUSIC_ARTIST_NOT_FOUND', 'Artiste introuvable');
}

$albums = music_rows(
    MUSIC_ALBUM_SELECT . " WHERE al.artist_id = :id ORDER BY al.is_singles, al.year DESC, al.title",
    ['id' => $id]
);

$appearsOn = music_rows(
    MUSIC_ALBUM_SELECT . " WHERE al.artist_id != :id AND al.id IN (
        SELECT t.album_id FROM tracks t JOIN track_artists ta ON ta.track_id = t.id WHERE ta.artist_id = :id
     ) ORDER BY al.year DESC",
    ['id' => $id]
);

// En attendant l'historique d'écoute : les premiers titres des albums les plus récents.
$topTracks = music_rows(
    MUSIC_TRACK_SELECT . " WHERE t.artist_id = :id AND t.readable = 1
     ORDER BY al.is_singles, al.year DESC, t.disc, t.track_no LIMIT 10",
    ['id' => $id]
);

$color = $artist['cover_album_id'] && $artist['cover_source'] ? music_ensure_cover($artist['cover_album_id']) : null;

$data = music_format_artist($artist);
$data['color'] = $color;
$data['imageLarge'] = $artist['cover_source'] ? music_cover_url($artist['cover_album_id'], true, 'large') : null;
$data['albums'] = array_map('music_format_album', $albums);
$data['appearsOn'] = array_map('music_format_album', $appearsOn);
$data['topTracks'] = music_format_tracks($topTracks);

music_ok($data);
