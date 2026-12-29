<?php

$config = require dirname(__DIR__) . '/config/chat.php';
$token = isset($_GET['token']) ? $_GET['token'] : '';
$fileName = isset($_GET['name']) ? basename($_GET['name']) : '';
$directory = rtrim($config['files_dir'], '/');

if (!preg_match('/^[a-f0-9]{24}$/', $token) || !$fileName || strpos($fileName, $token . '_') !== 0) {
    http_response_code(400);
    exit('Fichier invalide.');
}

$path = $directory . '/' . $fileName;
if (!is_file($path) || !is_readable($path)) {
    http_response_code(404);
    exit('Fichier introuvable.');
}

$extension = strtolower(pathinfo($fileName, PATHINFO_EXTENSION));
$contentTypes = array(
    'pdf' => 'application/pdf',
    'txt' => 'text/plain; charset=utf-8',
    'md' => 'text/markdown; charset=utf-8',
    'html' => 'text/html; charset=utf-8',
    'csv' => 'text/csv; charset=utf-8'
);
$contentType = isset($contentTypes[$extension]) ? $contentTypes[$extension] : 'application/octet-stream';

header('Content-Type: ' . $contentType);
header('Content-Length: ' . filesize($path));
header('Content-Disposition: inline; filename="' . basename(substr($fileName, 25)) . '"');
readfile($path);
