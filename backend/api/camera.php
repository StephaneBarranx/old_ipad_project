<?php

$config = require dirname(__DIR__) . '/config/camera.php';
$action = isset($_GET['action']) ? $_GET['action'] : 'days';

if ($action === 'live') {
    proxyLive($config);
}

if ($action === 'archive') {
    serveArchive($config);
}

header('Content-Type: application/json; charset=utf-8');
$root = rtrim($config['archive_root'], '/');
$days = array();

if (is_dir($root)) {
    $entries = scandir($root, SCANDIR_SORT_DESCENDING);
    foreach ($entries as $entry) {
        if (!preg_match('/^(\d{8})(AM|PM)$/', $entry, $match)) {
            continue;
        }
        $path = $root . '/' . $entry;
        if (!is_dir($path)) {
            continue;
        }
        $date = substr($match[1], 0, 4) . '-' . substr($match[1], 4, 2) . '-' . substr($match[1], 6, 2);
        if (!isset($days[$date])) {
            $days[$date] = array('date' => $date, 'periods' => array());
        }
        $videos = array();
        $files = scandir($path, SCANDIR_SORT_ASCENDING);
        foreach ($files as $file) {
            if (strtolower(pathinfo($file, PATHINFO_EXTENSION)) !== 'mp4') {
                continue;
            }
            $videos[] = array(
                'name' => $file,
                'url' => 'backend/api/camera.php?action=archive&file=' . rawurlencode($entry . '/' . $file),
                'size' => @filesize($path . '/' . $file),
                'modified' => @filemtime($path . '/' . $file)
            );
        }
        $days[$date]['periods'][$match[2]] = $videos;
    }
}

$result = array_values($days);
usort($result, function ($a, $b) { return strcmp($b['date'], $a['date']); });
$result = array_slice($result, 0, (int) $config['max_days']);
echo json_encode(array('success' => true, 'data' => array('days' => $result)));
exit;

function proxyLive($config)
{
    $url = rtrim($config['camera_url'], '/') . '/video/mjpg.cgi';
    header('Content-Type: multipart/x-mixed-replace; boundary=--myboundary');
    header('Cache-Control: no-cache, no-store, must-revalidate');
    header('Pragma: no-cache');
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, false);
    curl_setopt($ch, CURLOPT_HTTPAUTH, CURLAUTH_ANY);
    curl_setopt($ch, CURLOPT_USERPWD, $config['username'] . ':' . $config['password']);
    curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);
    curl_setopt($ch, CURLOPT_TIMEOUT, 0);
    curl_setopt($ch, CURLOPT_HEADERFUNCTION, function ($ch, $header) {
        if (stripos($header, 'Content-Type:') === 0) {
            $contentType = trim(substr($header, strlen('Content-Type:')));
            if (stripos($contentType, 'multipart/') === 0) {
                header('Content-Type: ' . $contentType);
            }
        }
        return strlen($header);
    });
    curl_exec($ch);
    curl_close($ch);
    exit;
}

function serveArchive($config)
{
    $file = isset($_GET['file']) ? str_replace('\\', '/', $_GET['file']) : '';
    $root = realpath(rtrim($config['archive_root'], '/'));
    $path = $root && $file ? realpath($root . '/' . ltrim($file, '/')) : false;

    if (!$root || !$path || strpos($path, $root . DIRECTORY_SEPARATOR) !== 0 || strtolower(pathinfo($path, PATHINFO_EXTENSION)) !== 'mp4' || !is_readable($path)) {
        http_response_code(404);
        exit('Archive introuvable.');
    }

    $fileSize = filesize($path);
    $start = 0;
    $end = $fileSize - 1;
    $status = 200;

    if (isset($_SERVER['HTTP_RANGE']) && preg_match('/bytes=(\d*)-(\d*)/', $_SERVER['HTTP_RANGE'], $range)) {
        if ($range[1] !== '') {
            $start = (int) $range[1];
        }
        if ($range[2] !== '') {
            $end = (int) $range[2];
        }
        if ($range[1] === '' && $range[2] !== '') {
            $start = max(0, $fileSize - (int) $range[2]);
        }
        $end = min($end, $fileSize - 1);
        if ($start > $end || $start >= $fileSize) {
            http_response_code(416);
            header('Content-Range: bytes */' . $fileSize);
            exit;
        }
        $status = 206;
    }

    $length = $end - $start + 1;
    http_response_code($status);
    header('Content-Type: video/mp4');
    header('Content-Length: ' . $length);
    header('Accept-Ranges: bytes');
    if ($status === 206) {
        header('Content-Range: bytes ' . $start . '-' . $end . '/' . $fileSize);
    }

    $handle = fopen($path, 'rb');
    fseek($handle, $start);
    $remaining = $length;
    while ($remaining > 0 && !feof($handle)) {
        $chunk = fread($handle, min(1048576, $remaining));
        if ($chunk === false) {
            break;
        }
        echo $chunk;
        $remaining -= strlen($chunk);
        flush();
    }
    fclose($handle);
    exit;
}
