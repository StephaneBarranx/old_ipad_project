<?php

header('Content-Type: application/json; charset=utf-8');

$latitude = 48.86;
$longitude = 2.44;

$url =
    'https://api.open-meteo.com/v1/forecast'
    . '?latitude=' . urlencode($latitude)
    . '&longitude=' . urlencode($longitude)
    . '&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m'
    . '&hourly=temperature_2m,weather_code,precipitation_probability,precipitation'
    . '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
    . '&minutely_15=precipitation,precipitation_probability'
    . '&models=meteofrance_arome_france'
    . '&timezone=Europe%2FParis'
    . '&forecast_days=7'
    . '&forecast_minutely_15=96';

$ch = curl_init();

curl_setopt($ch, CURLOPT_URL, $url);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_TIMEOUT, 10);

$result = curl_exec($ch);

if ($result === false) {

    $error = curl_error($ch);
    curl_close($ch);

    echo json_encode(array(
        'success' => false,
        'error' => array(
            'code' => 'WEATHER_REQUEST_FAILED',
            'message' => $error
        )
    ));

    exit;
}

$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);

curl_close($ch);

if ($httpCode != 200) {

    echo json_encode(array(
        'success' => false,
        'error' => array(
            'code' => 'WEATHER_HTTP_ERROR',
            'message' => 'Erreur HTTP ' . $httpCode
        )
    ));

    exit;
}

$data = json_decode($result, true);

if (!isset($data['current']) || !isset($data['hourly']) || !isset($data['daily'])) {

    echo json_encode(array(
        'success' => false,
        'error' => array(
            'code' => 'WEATHER_INVALID_RESPONSE',
            'message' => 'Réponse météo invalide.'
        )
    ));

    exit;
}

$airQualityUrl =
    'https://air-quality-api.open-meteo.com/v1/air-quality'
    . '?latitude=' . urlencode($latitude)
    . '&longitude=' . urlencode($longitude)
    . '&current=european_aqi,pm2_5,pm10'
    . '&timezone=Europe%2FParis';

$airQualityResult = requestJson($airQualityUrl, 10);
$airQuality = array(
    'europeanAqi' => null,
    'pm2_5' => null,
    'pm10' => null
);

if ($airQualityResult['success'] && isset($airQualityResult['data']['current'])) {
    $airCurrent = $airQualityResult['data']['current'];
    $airQuality['europeanAqi'] = isset($airCurrent['european_aqi']) ? $airCurrent['european_aqi'] : null;
    $airQuality['pm2_5'] = isset($airCurrent['pm2_5']) ? $airCurrent['pm2_5'] : null;
    $airQuality['pm10'] = isset($airCurrent['pm10']) ? $airCurrent['pm10'] : null;
}

$precipitation15 = array();
if (isset($data['minutely_15']['time']) && isset($data['minutely_15']['precipitation'])) {
    for ($i = 0; $i < count($data['minutely_15']['time']) && $i < 96; $i++) {
        $precipitation15[] = array(
            'time' => $data['minutely_15']['time'][$i],
            'precipitation' => isset($data['minutely_15']['precipitation'][$i])
                ? $data['minutely_15']['precipitation'][$i]
                : 0,
            'probability' => isset($data['minutely_15']['precipitation_probability'][$i])
                ? $data['minutely_15']['precipitation_probability'][$i]
                : 0
        );
    }
}

/*
 * Regroupement des données horaires par jour.
 * On conserve uniquement 06h -> 22h.
 */

$hourlyByDay = array();

for ($i = 0; $i < count($data['hourly']['time']); $i++) {

    $time = $data['hourly']['time'][$i];

    $date = substr($time, 0, 10);
    $hour = intval(substr($time, 11, 2));

    if ($hour < 6 || $hour > 22) {
        continue;
    }

    if (!isset($hourlyByDay[$date])) {
        $hourlyByDay[$date] = array();
    }

    $hourlyByDay[$date][] = array(
        'hour' => $hour,
        'temperature' =>
            $data['hourly']['temperature_2m'][$i],
        'weatherCode' =>
            $data['hourly']['weather_code'][$i],
        'precipitationProbability' =>
            $data['hourly']['precipitation_probability'][$i],
        'precipitation' =>
            $data['hourly']['precipitation'][$i]
    );
}

/*
 * Prévisions journalières.
 */

$daily = array();

for ($i = 0; $i < count($data['daily']['time']); $i++) {

    $date = $data['daily']['time'][$i];

    $daily[] = array(
        'date' => $date,
        'weatherCode' =>
            $data['daily']['weather_code'][$i],
        'temperatureMin' =>
            $data['daily']['temperature_2m_min'][$i],
        'temperatureMax' =>
            $data['daily']['temperature_2m_max'][$i],
        'precipitationProbabilityMax' =>
            $data['daily']['precipitation_probability_max'][$i],
        'hourly' =>
            isset($hourlyByDay[$date])
                ? $hourlyByDay[$date]
                : array()
    );
}

echo json_encode(array(
    'success' => true,
    'data' => array(
        'current' => array(
            'temperature' =>
                $data['current']['temperature_2m'],
            'weatherCode' =>
                $data['current']['weather_code'],
            'windSpeed' =>
                isset($data['current']['wind_speed_10m'])
                    ? $data['current']['wind_speed_10m']
                    : null,
            'windDirection' =>
                isset($data['current']['wind_direction_10m'])
                    ? $data['current']['wind_direction_10m']
                    : null,
            'updatedAt' =>
                $data['current']['time']
        ),
        'airQuality' => $airQuality,
        'precipitation15' => $precipitation15,
        'daily' => $daily
    )
));

function requestJson($url, $timeout)
{
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, $timeout);
    curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 3);

    $result = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($result === false || $httpCode !== 200) {
        return array('success' => false, 'data' => null);
    }

    $decoded = json_decode($result, true);
    return array(
        'success' => is_array($decoded),
        'data' => $decoded
    );
}