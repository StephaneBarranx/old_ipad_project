<?php
/**
 * Loft Music - flux audio d'un titre.
 *
 * GET /ipad/backend/api/music-stream.php?id=0123456789abcdef
 *
 * Relaie la requête vers le Music Service Python en transmettant l'en-tête
 * Range dans les deux sens : Safari iOS exige des réponses 206 pour lire
 * et se déplacer dans un fichier audio.
 */

const MUSIC_SERVICE_URL = 'http://127.0.0.1:8766';

function music_stream_error($status, $code, $message)
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'success' => false,
        'error' => ['code' => $code, 'message' => $message],
    ]);
    exit;
}

$id = isset($_GET['id']) ? $_GET['id'] : '';

if ($id === '') {
    music_stream_error(400, 'MUSIC_ID_MISSING', 'Paramètre id manquant');
}

if (!preg_match('/^[0-9a-f]{16}$/', $id)) {
    music_stream_error(400, 'MUSIC_ID_INVALID', 'Identifiant invalide');
}

if (!function_exists('curl_init')) {
    music_stream_error(500, 'CURL_NOT_AVAILABLE', 'Extension cURL indisponible');
}

set_time_limit(0);
ignore_user_abort(false);

while (ob_get_level() > 0) {
    ob_end_clean();
}

$requestHeaders = [];
if (!empty($_SERVER['HTTP_RANGE'])) {
    $requestHeaders[] = 'Range: ' . $_SERVER['HTTP_RANGE'];
}

$isHead = isset($_SERVER['REQUEST_METHOD']) && $_SERVER['REQUEST_METHOD'] === 'HEAD';

// En-têtes du service recopiés tels quels vers Safari.
$forwardedHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control'];

$curl = curl_init(MUSIC_SERVICE_URL . '/stream?id=' . $id);

curl_setopt_array($curl, [
    CURLOPT_HTTPHEADER => $requestHeaders,
    CURLOPT_NOBODY => $isHead,
    CURLOPT_CONNECTTIMEOUT => 3,
    // Une conversion FLAC peut prendre quelques secondes avant le premier octet.
    CURLOPT_TIMEOUT => 0,
    CURLOPT_HEADERFUNCTION => function ($curl, $line) use ($forwardedHeaders) {
        $trimmed = trim($line);

        if (preg_match('#^HTTP/\S+\s+(\d{3})#', $trimmed, $match)) {
            http_response_code((int) $match[1]);
        } elseif (strpos($trimmed, ':') !== false) {
            $name = strtolower(trim(substr($trimmed, 0, strpos($trimmed, ':'))));
            if (in_array($name, $forwardedHeaders, true)) {
                header($trimmed, true);
            }
        }

        return strlen($line);
    },
    CURLOPT_WRITEFUNCTION => function ($curl, $data) {
        echo $data;
        flush();

        // Arrête le transfert si Safari a fermé la connexion.
        return connection_aborted() ? 0 : strlen($data);
    },
]);

$ok = curl_exec($curl);
$errorNumber = curl_errno($curl);
curl_close($curl);

if ($ok === false && $errorNumber === CURLE_COULDNT_CONNECT && !headers_sent()) {
    music_stream_error(503, 'MUSIC_SERVICE_UNAVAILABLE', 'Music Service injoignable');
}
