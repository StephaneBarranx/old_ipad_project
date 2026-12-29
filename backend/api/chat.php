<?php

header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Europe/Paris');

$configPath = dirname(__DIR__) . '/config/chat.php';
if (!file_exists($configPath)) {
    chatResponse(false, null, 'CHAT_CONFIG_MISSING', 'Configuration Chat introuvable.');
}

$config = require $configPath;
$method = isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : 'GET';

if ($method === 'GET') {
    $providers = array();
    foreach ($config['providers'] as $providerId => $provider) {
        $providers[$providerId] = array(
            'label' => $provider['label'],
            'defaultModel' => $provider['default_model'],
            'models' => $provider['models'],
            'configured' => isUsableKey($provider['api_key'])
        );
    }

    chatResponse(true, array(
        'defaultProvider' => $config['default_provider'],
        'providers' => $providers,
        'defaultMailRecipient' => $config['default_mail_recipient']
    ));
}

if ($method !== 'POST') {
    chatResponse(false, null, 'CHAT_METHOD_NOT_ALLOWED', 'Méthode HTTP non autorisée.');
}

$raw = file_get_contents('php://input');
$request = json_decode($raw, true);
if (!is_array($request)) {
    chatResponse(false, null, 'CHAT_INVALID_REQUEST', 'Requête JSON invalide.');
}

$action = isset($request['action']) ? $request['action'] : 'message';
if ($action === 'email') {
    sendGeneratedFileByMail($request, $config);
}

$providerId = isset($request['provider']) ? $request['provider'] : $config['default_provider'];
$model = isset($request['model']) ? $request['model'] : '';
$messages = isset($request['messages']) && is_array($request['messages']) ? $request['messages'] : array();

if (!isset($config['providers'][$providerId])) {
    chatResponse(false, null, 'CHAT_PROVIDER_INVALID', 'Fournisseur IA inconnu.');
}

$provider = $config['providers'][$providerId];
if (!isUsableKey($provider['api_key'])) {
    chatResponse(false, null, 'CHAT_API_KEY_MISSING', 'La clé API de ce fournisseur n\'est pas configurée dans backend/config/chat.php.');
}

if (!$model || !isset($provider['models'][$model])) {
    $model = $provider['default_model'];
}

if (count($messages) === 0) {
    chatResponse(false, null, 'CHAT_MESSAGES_MISSING', 'Aucun message à envoyer.');
}

$result = callProvider($providerId, $provider['api_key'], $model, $messages, $config);
if (!$result['success']) {
    chatResponse(false, null, $result['code'], $result['message']);
}

$files = extractGeneratedFiles($result['text'], $config);
$displayMessage = preg_replace('/\[FILE\s+name="[^"]+"\s+type="[^"]+"\].*?\[\/FILE\]/s', '', $result['text']);
chatResponse(true, array(
    'provider' => $providerId,
    'model' => $model,
    'message' => trim($displayMessage),
    'finishReason' => isset($result['finishReason']) ? $result['finishReason'] : null,
    'files' => $files
));

function isUsableKey($key)
{
    return is_string($key) && strlen($key) > 20 && strpos($key, 'A_REMPLACER') === false;
}

function chatResponse($success, $data, $code = null, $message = null)
{
    $response = array('success' => $success);
    if ($success) {
        $response['data'] = $data;
    } else {
        $response['error'] = array('code' => $code, 'message' => $message);
    }
    echo json_encode($response);
    exit;
}

function callProvider($providerId, $apiKey, $model, $messages, $config)
{
    if ($providerId === 'gemini') {
        return callGemini($apiKey, $model, $messages, $config);
    }

    return array('success' => false, 'code' => 'CHAT_PROVIDER_NOT_IMPLEMENTED', 'message' => 'Ce fournisseur sera ajouté dans une prochaine étape.');
}

function callGemini($apiKey, $model, $messages, $config)
{
    $contents = array();
    foreach ($messages as $message) {
        if (!isset($message['content']) || !is_string($message['content'])) {
            continue;
        }
        $role = isset($message['role']) && $message['role'] === 'assistant' ? 'model' : 'user';
        $contents[] = array(
            'role' => $role,
            'parts' => array(array('text' => $message['content']))
        );
    }

    array_unshift($contents, array(
        'role' => 'user',
        'parts' => array(array('text' => $config['system_prompt']))
    ));

    $payload = array(
        'contents' => $contents,
        'generationConfig' => array(
            'maxOutputTokens' => (int) $config['max_output_tokens']
        )
    );
    $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent?key=' . rawurlencode($apiKey);
    $result = postJson($url, $payload, array(), 60);

    if (!$result['success']) {
        return array('success' => false, 'code' => 'CHAT_GEMINI_REQUEST_FAILED', 'message' => $result['message']);
    }

    $data = $result['data'];
    if (!isset($data['candidates'][0]['content']['parts'])) {
        return array('success' => false, 'code' => 'CHAT_GEMINI_EMPTY_RESPONSE', 'message' => 'Gemini n\'a retourné aucun texte.');
    }

    $text = '';
    foreach ($data['candidates'][0]['content']['parts'] as $part) {
        if (isset($part['text'])) {
            $text .= $part['text'];
        }
    }

    if ($text === '') {
        return array('success' => false, 'code' => 'CHAT_GEMINI_EMPTY_RESPONSE', 'message' => 'Gemini n\'a retourné aucun texte.');
    }

    return array(
        'success' => true,
        'text' => $text,
        'finishReason' => isset($data['candidates'][0]['finishReason']) ? $data['candidates'][0]['finishReason'] : null
    );
}

function postJson($url, $payload, $headers, $timeout)
{
    $ch = curl_init($url);
    $headers[] = 'Content-Type: application/json';
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));
    curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);
    curl_setopt($ch, CURLOPT_TIMEOUT, $timeout);
    $body = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlError = curl_error($ch);
    curl_close($ch);

    if ($body === false || $httpCode < 200 || $httpCode >= 300) {
        $data = json_decode((string) $body, true);
        $message = 'HTTP ' . $httpCode;
        if ($curlError) {
            $message .= ' cURL: ' . $curlError;
        }
        if (isset($data['error']['message'])) {
            $message .= ' : ' . $data['error']['message'];
        }
        return array('success' => false, 'message' => $message);
    }

    $data = json_decode($body, true);
    return is_array($data) ? array('success' => true, 'data' => $data) : array('success' => false, 'message' => 'Réponse JSON IA invalide.');
}

function extractGeneratedFiles($text, $config)
{
    $files = array();
    if (!preg_match_all('/\[FILE\s+name="([^"]+)"\s+type="([^"]+)"\](.*?)\[\/FILE\]/s', $text, $matches, PREG_SET_ORDER)) {
        return $files;
    }

    $directory = $config['files_dir'];
    if (!is_dir($directory)) {
        @mkdir($directory, 0755, true);
    }

    foreach ($matches as $match) {
        $safeName = preg_replace('/[^A-Za-z0-9._-]/', '_', basename($match[1]));
        $safeName = $safeName ? $safeName : 'document.txt';
        $token = bin2hex(function_exists('random_bytes') ? random_bytes(12) : openssl_random_pseudo_bytes(12));
        $fileName = $token . '_' . $safeName;
        $path = rtrim($directory, '/') . '/' . $fileName;
        $content = trim($match[3]);
        if (strtolower($match[2]) === 'application/pdf' && strpos($content, '%PDF-') !== 0) {
            $content = createSimplePdf($content);
        }
        if (@file_put_contents($path, $content) === false) {
            continue;
        }
        $files[] = array(
            'name' => $safeName,
            'type' => $match[2],
            'token' => $token,
            'url' => 'backend/api/chat-file.php?token=' . rawurlencode($token) . '&name=' . rawurlencode($fileName),
            'preview' => strtolower($match[2]) === 'application/pdf'
        );
    }

    return $files;
}

function createSimplePdf($text)
{
    $lines = array();
    foreach (preg_split('/\r\n|\r|\n/', $text) as $line) {
        $line = preg_replace('/[^\x20-\x7E]/', '?', $line);
        while (strlen($line) > 92) {
            $lines[] = substr($line, 0, 92);
            $line = substr($line, 92);
        }
        $lines[] = $line;
    }
    $lines = array_slice($lines, 0, 48);
    $stream = "BT\n/F1 11 Tf\n50 790 Td\n14 TL\n";
    foreach ($lines as $line) {
        $escaped = str_replace(array('\\', '(', ')'), array('\\\\', '\\(', '\\)'), $line);
        $stream .= '(' . $escaped . ") Tj\nT*\n";
    }
    $stream .= "ET\n";

    $objects = array(
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        '<< /Length ' . strlen($stream) . " >>\nstream\n" . $stream . 'endstream'
    );
    $pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
    $offsets = array(0);
    foreach ($objects as $index => $object) {
        $offsets[] = strlen($pdf);
        $pdf .= ($index + 1) . " 0 obj\n" . $object . "\nendobj\n";
    }
    $xref = strlen($pdf);
    $pdf .= "xref\n0 " . (count($objects) + 1) . "\n0000000000 65535 f \n";
    for ($i = 1; $i <= count($objects); $i++) {
        $pdf .= sprintf("%010d 00000 n \n", $offsets[$i]);
    }
    $pdf .= "trailer\n<< /Size " . (count($objects) + 1) . " /Root 1 0 R >>\nstartxref\n" . $xref . "\n%%EOF\n";
    return $pdf;
}

function sendGeneratedFileByMail($request, $config)
{
    $recipient = isset($request['recipient']) ? trim($request['recipient']) : $config['default_mail_recipient'];
    $token = isset($request['token']) ? $request['token'] : '';
    $fileName = isset($request['fileName']) ? basename($request['fileName']) : '';
    $filePath = rtrim($config['files_dir'], '/') . '/' . $fileName;

    if (!filter_var($recipient, FILTER_VALIDATE_EMAIL) || !preg_match('/^[a-f0-9]{24}$/', $token)
        || strpos($fileName, $token . '_') !== 0 || !is_file($filePath)) {
        chatResponse(false, null, 'CHAT_MAIL_INVALID', 'Destinataire ou fichier invalide.');
    }

    $boundary = md5(uniqid('', true));
    $content = chunk_split(base64_encode(file_get_contents($filePath)));
    $headers = 'From: ' . $config['mail_from'] . "\r\n";
    $headers .= 'MIME-Version: 1.0' . "\r\n";
    $headers .= 'Content-Type: multipart/mixed; boundary="' . $boundary . '"';
    $body = '--' . $boundary . "\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nVoici le fichier produit par Loft Station.\r\n\r\n";
    $body .= '--' . $boundary . "\r\nContent-Type: application/octet-stream; name=\"" . $fileName . "\"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=\"" . $fileName . "\"\r\n\r\n" . $content . '--' . $boundary . '--';

    if (!@mail($recipient, 'Fichier produit par Loft Station', $body, $headers)) {
        chatResponse(false, null, 'CHAT_MAIL_FAILED', 'Le serveur mail a refusé l\'envoi.');
    }

    chatResponse(true, array('sentTo' => $recipient));
}
