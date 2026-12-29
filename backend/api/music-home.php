<?php
/**
 * Loft Music - page d'accueil.
 *
 * GET /ipad/backend/api/music-home.php
 *
 * Albums ajoutés récemment, albums au hasard, artistes les plus fournis,
 * genres et playlists issues des dossiers.
 */

require __DIR__ . '/music-lib.php';

$recentAlbums = music_rows(MUSIC_ALBUM_SELECT . " WHERE al.is_singles = 0 ORDER BY al.added DESC LIMIT 12");
$randomAlbums = music_rows(MUSIC_ALBUM_SELECT . " WHERE al.is_singles = 0 ORDER BY RANDOM() LIMIT 12");
$topArtists = music_rows(MUSIC_ARTIST_SELECT . " WHERE a.album_count > 0 ORDER BY a.track_count DESC LIMIT 12");

$genres = music_rows(
    "SELECT genre AS name, COUNT(*) AS track_count FROM tracks
     WHERE genre != '' GROUP BY LOWER(genre) HAVING COUNT(*) >= 5 ORDER BY track_count DESC LIMIT 24"
);

$playlists = music_rows("SELECT id, name, track_count FROM folder_playlists ORDER BY name");

music_ok([
    'recentAlbums' => array_map('music_format_album', $recentAlbums),
    'randomAlbums' => array_map('music_format_album', $randomAlbums),
    'topArtists' => array_map('music_format_artist', $topArtists),
    'genres' => array_map(function ($row) {
        return ['name' => $row['name'], 'trackCount' => (int) $row['track_count']];
    }, $genres),
    'folderPlaylists' => array_map(function ($row) {
        return ['id' => $row['id'], 'name' => $row['name'], 'trackCount' => (int) $row['track_count']];
    }, $playlists),
]);
