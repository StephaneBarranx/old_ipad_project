<?php
/**
 * Loft Station - Reconnaissance des visages Synology Photos.
 *
 * Relais vers tools/faces_service.py (127.0.0.1:8768, sous root).
 * PHP ne fait que transmettre une des trois actions fixes.
 *
 *   GET  faces.php                 état
 *   POST faces.php?action=stop     arrêter
 *   POST faces.php?action=start    relancer (redémarre Synology Photos)
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

define('FACES_SERVICE_URL', getenv('LOFT_FACES_SERVICE') ?: 'http://127.0.0.1:8768');

$action = isset($_GET['action']) ? $_GET['action'] : 'status';
$method = isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : 'GET';

if ($action === 'status') {
    faces_forward('GET', '/status');
}

if ($action === 'stop' || $action === 'start') {
    if ($method !== 'POST') {
        faces_error('METHOD_NOT_ALLOWED', 'Cette action demande une requête POST.', 405);
    }
    faces_forward('POST', '/' . $action);
}

faces_error('UNKNOWN_ACTION', 'Action inconnue.', 400);

function faces_forward($method, $path)
{
    $curl = curl_init(FACES_SERVICE_URL . $path);
    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_CUSTOMREQUEST => $method,
    ]);
    if ($method === 'POST') {
        curl_setopt($curl, CURLOPT_POSTFIELDS, '');
    }
    $body = curl_exec($curl);
    curl_close($curl);

    $response = $body === false ? null : json_decode($body, true);
    if (!is_array($response)) {
        faces_error('SERVICE_UNAVAILABLE', 'Le service de contrôle des visages ne répond pas.');
    }
    if (empty($response['success'])) {
        echo json_encode([
            'success' => false,
            'error' => [
                'code' => 'ACTION_FAILED',
                'message' => isset($response['error']) ? (string) $response['error'] : 'Action impossible.',
            ],
            'data' => isset($response['data']) ? $response['data'] : null,
        ]);
        exit;
    }
    echo json_encode(['success' => true, 'data' => $response['data']]);
    exit;
}

function faces_error($code, $message, $status = 200)
{
    http_response_code($status);
    echo json_encode(['success' => false, 'error' => ['code' => $code, 'message' => $message]]);
    exit;
}
