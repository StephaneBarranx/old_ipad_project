<?php

/*
 * Loft Station
 * API d'affichage d'une photo
 *
 * Usage :
 *   photo.php?id=12345
 *
 * Si la photo optimisée n'existe pas encore :
 *   - appel du Photo Service Python local
 *   - génération du cache
 *   - envoi de l'image
 */

$cacheRoot = '/volume1/loftstation/cache/photos';
$photoServiceUrl = 'http://127.0.0.1:8765';


function sendJsonError(
    $httpCode,
    $code,
    $message
) {

    http_response_code($httpCode);

    header(
        'Content-Type: application/json; charset=utf-8'
    );

    echo json_encode(
        array(
            'success' => false,
            'error' => array(
                'code' => $code,
                'message' => $message
            )
        ),
        JSON_UNESCAPED_UNICODE |
        JSON_UNESCAPED_SLASHES
    );

    exit;
}


/*
 * Validation de l'identifiant
 */

if (!isset($_GET['id'])) {

    sendJsonError(
        400,
        'PHOTO_ID_MISSING',
        'Identifiant photo manquant.'
    );
}

$photoId = intval(
    $_GET['id']
);

if ($photoId <= 0) {

    sendJsonError(
        400,
        'PHOTO_ID_INVALID',
        'Identifiant photo invalide.'
    );
}


/*
 * Calcul du chemin du cache
 */

$bucket = intval(
    floor($photoId / 1000)
);

$file = $cacheRoot
    . '/'
    . $bucket
    . '/'
    . $photoId
    . '.jpg';


/*
 * Si l'image n'existe pas encore,
 * demander sa génération au service Python.
 */

if (!file_exists($file)) {

    $generateUrl =
        $photoServiceUrl
        . '/generate?id='
        . urlencode(
            strval($photoId)
        );

    $ch = curl_init();

    curl_setopt(
        $ch,
        CURLOPT_URL,
        $generateUrl
    );

    curl_setopt(
        $ch,
        CURLOPT_RETURNTRANSFER,
        true
    );

    /*
     * ImageMagick peut prendre quelques secondes
     * sur une grosse photo ou un HEIC.
     */

    curl_setopt(
        $ch,
        CURLOPT_TIMEOUT,
        20
    );

    curl_setopt(
        $ch,
        CURLOPT_CONNECTTIMEOUT,
        2
    );

    $response = curl_exec(
        $ch
    );

    $curlError = curl_error(
        $ch
    );

    $httpCode = curl_getinfo(
        $ch,
        CURLINFO_HTTP_CODE
    );

    curl_close(
        $ch
    );

    if ($response === false) {

        sendJsonError(
            502,
            'PHOTO_SERVICE_UNAVAILABLE',
            'Le service photo est indisponible : '
            . $curlError
        );
    }

    if ($httpCode !== 200) {

        sendJsonError(
            502,
            'PHOTO_GENERATION_FAILED',
            'La génération de la photo a échoué.'
        );
    }

    $serviceResponse = json_decode(
        $response,
        true
    );

    if (
        !is_array($serviceResponse) ||
        !isset($serviceResponse['success']) ||
        $serviceResponse['success'] !== true
    ) {

        sendJsonError(
            502,
            'PHOTO_GENERATION_FAILED',
            'Réponse invalide du service photo.'
        );
    }

    /*
     * Vérification finale :
     * le service doit réellement avoir créé le fichier.
     */

    clearstatcache(
        true,
        $file
    );

    if (!file_exists($file)) {

        sendJsonError(
            500,
            'PHOTO_CACHE_NOT_CREATED',
            'La photo a été générée mais le fichier cache est introuvable.'
        );
    }
}


/*
 * Vérification de lecture
 */

if (!is_readable($file)) {

    sendJsonError(
        403,
        'PHOTO_CACHE_NOT_READABLE',
        'Photo non lisible.'
    );
}


/*
 * Envoi de l'image
 */

$fileSize = filesize(
    $file
);

header(
    'Content-Type: image/jpeg'
);

if ($fileSize !== false) {

    header(
        'Content-Length: '
        . $fileSize
    );
}

/*
 * L'ID correspond à une image stable.
 * Safari peut donc la conserver en cache.
 */

header(
    'Cache-Control: public, max-age=86400'
);

readfile(
    $file
);

exit;