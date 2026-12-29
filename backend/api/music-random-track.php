<?php
/**
 * Loft Music - sélectionne un titre MP3 lisible au hasard.
 *
 * GET /ipad/backend/api/music-random-track.php
 */

require __DIR__ . '/music-lib.php';

$row = music_row(
    MUSIC_TRACK_SELECT . " WHERE t.extension = '.mp3' AND t.readable = 1 ORDER BY RANDOM() LIMIT 1"
);

music_ok([
    'track' => $row ? music_format_tracks([$row])[0] : null,
]);
