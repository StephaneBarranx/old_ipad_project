<?php
/**
 * Loft Music - playlists issues des dossiers (ex. playlists/Stan).
 *
 * GET /ipad/backend/api/music-folder-playlist.php          liste
 * GET /ipad/backend/api/music-folder-playlist.php?id=...   détail avec les titres
 */

require __DIR__ . '/music-lib.php';

if (!isset($_GET['id'])) {
    $rows = music_rows("SELECT id, name, track_count FROM folder_playlists ORDER BY name");
    music_ok(array_map(function ($row) {
        return ['id' => $row['id'], 'name' => $row['name'], 'trackCount' => (int) $row['track_count']];
    }, $rows));
}

$id = music_id_param('id');

$playlist = music_row("SELECT id, name, track_count FROM folder_playlists WHERE id = :id", ['id' => $id]);
if (!$playlist) {
    music_error('MUSIC_PLAYLIST_NOT_FOUND', 'Playlist introuvable');
}

$tracks = music_rows(
    MUSIC_TRACK_SELECT . " JOIN folder_playlist_tracks fp ON fp.track_id = t.id
     WHERE fp.playlist_id = :id ORDER BY fp.position",
    ['id' => $id]
);

// Mosaïque : les pochettes de quatre albums différents.
$covers = [];
foreach ($tracks as $track) {
    if (!empty($track['cover_source']) && !isset($covers[$track['album_id']])) {
        $covers[$track['album_id']] = music_cover_url($track['album_id'], true);
    }
    if (count($covers) === 4) {
        break;
    }
}

music_ok([
    'id' => $playlist['id'],
    'name' => $playlist['name'],
    'trackCount' => (int) $playlist['track_count'],
    'covers' => array_values($covers),
    'tracks' => music_format_tracks($tracks),
]);
