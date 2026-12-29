<?php
/**
 * Loft Music - navigation dans l'arborescence réelle de la bibliothèque.
 *
 * GET /ipad/backend/api/music-folder.php?path=Steph/Radiohead
 *
 * Sans path : racine. Renvoie les sous-dossiers et les titres du dossier.
 * Le chemin n'est accepté que s'il existe dans l'index.
 */

require __DIR__ . '/music-lib.php';

$path = isset($_GET['path']) ? trim($_GET['path'], '/') : '';

if ($path !== '' && !music_row("SELECT path FROM folders WHERE path = :path", ['path' => $path])) {
    music_error('MUSIC_FOLDER_NOT_FOUND', 'Dossier introuvable');
}

$folders = music_rows(
    "SELECT path, name, track_count FROM folders WHERE parent = :path ORDER BY name COLLATE NOCASE",
    ['path' => $path]
);

$tracks = music_rows(
    MUSIC_TRACK_SELECT . " WHERE t.folder = :path ORDER BY t.path COLLATE NOCASE",
    ['path' => $path]
);

$parent = $path === '' ? null : (strpos($path, '/') === false ? '' : substr($path, 0, strrpos($path, '/')));

music_ok([
    'path' => $path,
    'name' => $path === '' ? 'Bibliothèque' : basename($path),
    'parent' => $parent,
    'folders' => array_map(function ($row) {
        return ['path' => $row['path'], 'name' => $row['name'], 'trackCount' => (int) $row['track_count']];
    }, $folders),
    'tracks' => music_format_tracks($tracks),
]);
