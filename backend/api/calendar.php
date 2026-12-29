<?php

header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Europe/Paris');

$configPath = dirname(__DIR__) . '/config/calendar.php';

if (!file_exists($configPath)) {
	calendarResponse(false, null, 'CALENDAR_CONFIG_MISSING', 'Configuration Calendar introuvable.');
}

$config = require $configPath;
$startDate = getDateParameter('start', date('Y-m-d', strtotime('monday this week')));
$endDate = getDateParameter('end', date('Y-m-d', strtotime($startDate . ' +6 days')));

if (!$startDate || !$endDate || $endDate < $startDate) {
	calendarResponse(false, null, 'CALENDAR_DATE_INVALID', 'Les dates doivent être au format YYYY-MM-DD.');
}

$startTime = strtotime($startDate . ' 00:00:00');
$endTime = strtotime($endDate . ' 23:59:59');
$timeMin = date('c', $startTime);
$timeMax = date('c', $endTime);
$calendars = isset($config['calendars']) && is_array($config['calendars'])
	? $config['calendars']
	: array();

$cacheFile = getCacheFile($config, md5('calendar-v2|' . $timeMin . '|' . $timeMax . '|' . serialize($calendars)));

if ($cacheFile && !empty($config['cache_duration']) && file_exists($cacheFile)
	&& time() - filemtime($cacheFile) < (int) $config['cache_duration']) {
	$cached = json_decode(file_get_contents($cacheFile), true);
	if (is_array($cached)) {
		echo json_encode(array('success' => true, 'data' => $cached));
		exit;
	}
}

$authMethod = isset($config['auth_method']) ? $config['auth_method'] : '';
$accessToken = null;
$serviceAccountEmail = null;

if ($authMethod === 'service_account') {
	$serviceAccountPath = isset($config['service_account_json_path'])
		? $config['service_account_json_path']
		: '';
	$serviceAccountEmail = getServiceAccountEmail($serviceAccountPath);
	$accessToken = getServiceAccountToken($serviceAccountPath, $config);

	if ($accessToken === false) {
		calendarResponse(false, null, 'CALENDAR_AUTH_FAILED', 'Authentification Google impossible. Consultez le journal Calendar.');
	}
} elseif ($authMethod !== 'api_key') {
	calendarResponse(false, null, 'CALENDAR_AUTH_METHOD_INVALID', 'Méthode d\'authentification Calendar invalide.');
}

if (isset($_GET['discover']) && $_GET['discover'] === '1') {
	$calendarList = fetchCalendarList(
		isset($config['api_key']) ? $config['api_key'] : '',
		$accessToken,
		$config
	);

	if ($calendarList['success'] === false) {
		calendarResponse(false, null, $calendarList['code'], $calendarList['message']);
	}

	calendarResponse(true, array(
		'serviceAccountEmail' => $serviceAccountEmail,
		'calendars' => $calendarList['calendars']
	));
}

if (isset($_GET['probe']) && $_GET['probe'] !== '') {
	$probeId = trim($_GET['probe']);
	$probeResult = fetchCalendarEvents(
		$probeId,
		$timeMin,
		$timeMax,
		isset($config['api_key']) ? $config['api_key'] : '',
		$accessToken,
		$config
	);

	if ($probeResult['success'] === false) {
		calendarResponse(false, array(
			'serviceAccountEmail' => $serviceAccountEmail,
			'calendarId' => $probeId
		), $probeResult['code'], $probeResult['message']);
	}

	calendarResponse(true, array(
		'serviceAccountEmail' => $serviceAccountEmail,
		'calendarId' => $probeId,
		'eventCount' => count($probeResult['events'])
	));
}

$events = array();
$warnings = array();
$successfulCalendars = 0;

if (count($calendars) === 0) {
	$calendarList = fetchCalendarList(
		isset($config['api_key']) ? $config['api_key'] : '',
		$accessToken,
		$config
	);

	if ($calendarList['success'] === false) {
		calendarResponse(false, null, $calendarList['code'], $calendarList['message']);
	}

	foreach ($calendarList['calendars'] as $discoveredCalendar) {
		$calendars[$discoveredCalendar['id']] = array(
			'name' => $discoveredCalendar['summary'],
			'color' => '#3182ce'
		);
	}

	if (count($calendars) === 0) {
		calendarResponse(false, null, 'CALENDAR_LIST_EMPTY', 'Le compte de service n\'a accès à aucun agenda. Partagez au moins un agenda Google avec son adresse e-mail.');
	}
}

foreach ($calendars as $calendarId => $calendarConfig) {
	$calendarName = isset($calendarConfig['name']) ? $calendarConfig['name'] : $calendarId;
	$calendarColor = isset($calendarConfig['color']) ? $calendarConfig['color'] : '#3182ce';
	$result = fetchCalendarEvents(
		$calendarId,
		$timeMin,
		$timeMax,
		isset($config['api_key']) ? $config['api_key'] : '',
		$accessToken,
		$config
	);

	if ($result['success'] === false) {
		$warnings[] = array(
			'calendarId' => $calendarId,
			'code' => $result['code'],
			'message' => $result['message']
		);
		calendarLog($config, 'Calendar inaccessible: ' . $calendarId . ' [' . $result['code'] . '] ' . $result['message']);
		continue;
	}

	$successfulCalendars++;
	foreach ($result['events'] as $event) {
		$event['calendarId'] = $calendarId;
		$event['calendarName'] = $calendarName;
		$event['calendarColor'] = $calendarColor;
		$events[] = $event;
	}
}

if (count($calendars) > 0 && $successfulCalendars === 0) {
	calendarResponse(false, array('warnings' => $warnings), 'CALENDAR_ALL_REQUESTS_FAILED', 'Aucun agenda Google n\'a pu être lu. Consultez le journal Calendar.');
}

usort($events, 'compareCalendarEvents');

$data = array(
	'timeMin' => $timeMin,
	'timeMax' => $timeMax,
	'calendars' => $calendars,
	'events' => $events,
	'warnings' => $warnings,
	'generatedAt' => date('c')
);

if ($cacheFile && !empty($config['cache_duration'])) {
	@file_put_contents($cacheFile, json_encode($data));
}

echo json_encode(array('success' => true, 'data' => $data));
exit;

function getDateParameter($name, $default)
{
	$value = isset($_GET[$name]) ? $_GET[$name] : $default;
	if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
		return false;
	}

	$date = DateTime::createFromFormat('!Y-m-d', $value);
	return $date && $date->format('Y-m-d') === $value ? $value : false;
}

function getCacheFile($config, $key)
{
	$cacheDir = isset($config['cache_dir']) ? $config['cache_dir'] : '';
	if (!$cacheDir) {
		return false;
	}

	if (!is_dir($cacheDir)) {
		@mkdir($cacheDir, 0755, true);
	}

	return is_writable($cacheDir) ? $cacheDir . '/calendar_' . $key . '.json' : false;
}

function calendarLog($config, $message)
{
	$logFile = isset($config['log_file']) ? $config['log_file'] : '';
	if (!$logFile) {
		$logFile = sys_get_temp_dir() . '/loftstation-calendar.log';
	}

	$written = @file_put_contents(
		$logFile,
		'[' . date('c') . '] ' . $message . PHP_EOL,
		FILE_APPEND | LOCK_EX
	);

	if ($written === false) {
		@file_put_contents(
			sys_get_temp_dir() . '/loftstation-calendar.log',
			'[' . date('c') . '] ' . $message . PHP_EOL,
			FILE_APPEND | LOCK_EX
		);
	}
}

function calendarResponse($success, $data, $code = null, $message = null)
{
	$response = array('success' => $success);
	if ($success) {
		$response['data'] = $data;
	} else {
		$response['error'] = array('code' => $code, 'message' => $message);
		if ($data !== null) {
			$response['data'] = $data;
		}
	}

	echo json_encode($response);
	exit;
}

function base64UrlEncode($value)
{
	return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
}

function getServiceAccountEmail($jsonPath)
{
	if (!$jsonPath || !is_readable($jsonPath)) {
		return null;
	}

	$serviceAccount = json_decode(file_get_contents($jsonPath), true);
	return is_array($serviceAccount) && !empty($serviceAccount['client_email'])
		? $serviceAccount['client_email']
		: null;
}

function getServiceAccountToken($jsonPath, $config)
{
	if (!$jsonPath || !is_readable($jsonPath)) {
		calendarLog($config, 'Fichier service account absent ou illisible: ' . $jsonPath);
		return false;
	}

	$serviceAccount = json_decode(file_get_contents($jsonPath), true);
	if (!is_array($serviceAccount) || empty($serviceAccount['client_email']) || empty($serviceAccount['private_key'])) {
		calendarLog($config, 'JSON service account invalide ou incomplet.');
		return false;
	}

	$now = time();
	$header = base64UrlEncode(json_encode(array('alg' => 'RS256', 'typ' => 'JWT')));
	$payload = base64UrlEncode(json_encode(array(
		'iss' => $serviceAccount['client_email'],
		'scope' => 'https://www.googleapis.com/auth/calendar.readonly',
		'aud' => 'https://oauth2.googleapis.com/token',
		'iat' => $now,
		'exp' => $now + 3600
	)));
	$unsignedToken = $header . '.' . $payload;
	$signature = '';

	if (!openssl_sign($unsignedToken, $signature, $serviceAccount['private_key'], OPENSSL_ALGO_SHA256)) {
		calendarLog($config, 'Signature JWT impossible: ' . openssl_error_string());
		return false;
	}

	$ch = curl_init('https://oauth2.googleapis.com/token');
	curl_setopt($ch, CURLOPT_POST, true);
	curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
	curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);
	curl_setopt($ch, CURLOPT_TIMEOUT, 15);
	curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query(array(
		'grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer',
		'assertion' => $unsignedToken . '.' . base64UrlEncode($signature)
	)));
	$response = curl_exec($ch);
	$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
	$curlError = curl_error($ch);
	curl_close($ch);

	if ($response === false || $httpCode !== 200) {
		calendarLog($config, 'Token Google refusé. HTTP ' . $httpCode . ($curlError ? ' cURL: ' . $curlError : '') . ' Réponse: ' . substr((string) $response, 0, 500));
		return false;
	}

	$tokenData = json_decode($response, true);
	if (empty($tokenData['access_token'])) {
		calendarLog($config, 'Réponse OAuth sans access_token: ' . substr($response, 0, 500));
		return false;
	}

	return $tokenData['access_token'];
}

function fetchCalendarEvents($calendarId, $timeMin, $timeMax, $apiKey, $accessToken, $config)
{
	$pageToken = null;
	$events = array();

	do {
		$url = 'https://www.googleapis.com/calendar/v3/calendars/' . rawurlencode($calendarId) . '/events'
			. '?timeMin=' . rawurlencode($timeMin)
			. '&timeMax=' . rawurlencode($timeMax)
			. '&singleEvents=true&orderBy=startTime&maxResults=2500';

		if ($pageToken) {
			$url .= '&pageToken=' . rawurlencode($pageToken);
		}
		$headers = array();
		if ($accessToken) {
			$headers[] = 'Authorization: Bearer ' . $accessToken;
		} elseif ($apiKey) {
			$url .= '&key=' . rawurlencode($apiKey);
		} else {
			return array('success' => false, 'code' => 'CALENDAR_CREDENTIALS_MISSING', 'message' => 'Identifiants Google absents.');
		}

		$ch = curl_init($url);
		curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
		curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
		curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);
		curl_setopt($ch, CURLOPT_TIMEOUT, 20);
		$response = curl_exec($ch);
		$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
		$curlError = curl_error($ch);
		curl_close($ch);

		if ($response === false || $httpCode !== 200) {
			$message = 'HTTP ' . $httpCode;
			if ($curlError) {
				$message .= ' cURL: ' . $curlError;
			}
			$decodedError = json_decode((string) $response, true);
			if (isset($decodedError['error']['message'])) {
				$message .= ' Google: ' . $decodedError['error']['message'];
			}
			return array('success' => false, 'code' => 'CALENDAR_GOOGLE_REQUEST_FAILED', 'message' => $message);
		}

		$data = json_decode($response, true);
		if (!is_array($data) || !isset($data['items'])) {
			return array('success' => false, 'code' => 'CALENDAR_INVALID_RESPONSE', 'message' => 'Réponse Google invalide.');
		}

		$events = array_merge($events, $data['items']);
		$pageToken = isset($data['nextPageToken']) ? $data['nextPageToken'] : null;
	} while ($pageToken);

	return array('success' => true, 'events' => $events);
}

function fetchCalendarList($apiKey, $accessToken, $config)
{
	$url = 'https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=250';
	$headers = array();

	if ($accessToken) {
		$headers[] = 'Authorization: Bearer ' . $accessToken;
	} elseif ($apiKey) {
		$url .= '&key=' . rawurlencode($apiKey);
	} else {
		return array('success' => false, 'code' => 'CALENDAR_CREDENTIALS_MISSING', 'message' => 'Identifiants Google absents.');
	}

	$ch = curl_init($url);
	curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
	curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
	curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);
	curl_setopt($ch, CURLOPT_TIMEOUT, 20);
	$response = curl_exec($ch);
	$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
	$curlError = curl_error($ch);
	curl_close($ch);

	if ($response === false || $httpCode !== 200) {
		$message = 'HTTP ' . $httpCode;
		if ($curlError) {
			$message .= ' cURL: ' . $curlError;
		}
		$decodedError = json_decode((string) $response, true);
		if (isset($decodedError['error']['message'])) {
			$message .= ' Google: ' . $decodedError['error']['message'];
		}
		calendarLog($config, 'Découverte des calendriers impossible: ' . $message);
		return array('success' => false, 'code' => 'CALENDAR_LIST_FAILED', 'message' => $message);
	}

	$data = json_decode($response, true);
	if (!is_array($data) || !isset($data['items'])) {
		calendarLog($config, 'Réponse calendarList invalide: ' . substr($response, 0, 500));
		return array('success' => false, 'code' => 'CALENDAR_INVALID_RESPONSE', 'message' => 'Réponse Google calendarList invalide.');
	}

	$calendars = array();
	foreach ($data['items'] as $item) {
		if (empty($item['id'])) {
			continue;
		}
		$calendars[] = array(
			'id' => $item['id'],
			'summary' => isset($item['summary']) ? $item['summary'] : '',
			'description' => isset($item['description']) ? $item['description'] : '',
			'accessRole' => isset($item['accessRole']) ? $item['accessRole'] : '',
			'primary' => !empty($item['primary'])
		);
	}

	return array('success' => true, 'calendars' => $calendars);
}

function compareCalendarEvents($first, $second)
{
	$firstStart = isset($first['start']['dateTime']) ? $first['start']['dateTime'] : $first['start']['date'];
	$secondStart = isset($second['start']['dateTime']) ? $second['start']['dateTime'] : $second['start']['date'];
	return strcmp($firstStart, $secondStart);
}
