<?php
/**
 * Loft Music - liste de titres pour la page de test de lecture.
 *
 * GET /ipad/backend/api/music-test-tracks.php?offset=0&limit=50
 *
 * Endpoint provisoire, remplacé par l'API catalogue une fois music.db en place.
 */

header('Content-Type: application/json; charset=utf-8');

const MUSIC_SERVICE_URL = 'http://127.0.0.1:8766';

function music_json_error($code, $message)
{
    echo json_encode([
        'success' => false,
        'error' => ['code' => $code, 'message' => $message],
    ]);
    exit;
}

$offset = isset($_GET['offset']) ? (int) $_GET['offset'] : 0;
$limit = isset($_GET['limit']) ? (int) $_GET['limit'] : 50;

$offset = max(0, $offset);
$limit = min(200, max(1, $limit));

if (!function_exists('curl_init')) {
    music_json_error('CURL_NOT_AVAILABLE', 'Extension cURL indisponible');
}

$curl = curl_init(MUSIC_SERVICE_URL . '/test-tracks?offset=' . $offset . '&limit=' . $limit);
curl_setopt_array($curl, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 3,
    CURLOPT_TIMEOUT => 10,
]);

$body = curl_exec($curl);
curl_close($curl);

if ($body === false) {
    music_json_error('MUSIC_SERVICE_UNAVAILABLE', 'Music Service injoignable');
}

$response = json_decode($body, true);

if (!is_array($response)) {
    music_json_error('MUSIC_SERVICE_INVALID_RESPONSE', 'Réponse invalide du Music Service');
}

echo json_encode($response);
