<?php

header('Content-Type: application/json; charset=utf-8');

$databaseFile = '/volume1/loftstation/photos.db';

$count = isset($_GET['count'])
    ? intval($_GET['count'])
    : 10;

if ($count < 1) {
    $count = 1;
}

if ($count > 50) {
    $count = 50;
}

/*
 * Vérification de la base
 */

if (!file_exists($databaseFile)) {

    echo json_encode(array(
        'success' => false,
        'error' => array(
            'code' => 'PHOTO_DATABASE_NOT_FOUND',
            'message' => 'Base de données photo introuvable.'
        )
    ));

    exit;
}

if (!is_readable($databaseFile)) {

    echo json_encode(array(
        'success' => false,
        'error' => array(
            'code' => 'PHOTO_DATABASE_NOT_READABLE',
            'message' => 'Base de données photo non lisible.'
        )
    ));

    exit;
}

/*
 * Vérification de SQLite côté PHP
 */

if (!class_exists('SQLite3')) {

    echo json_encode(array(
        'success' => false,
        'error' => array(
            'code' => 'SQLITE_NOT_AVAILABLE',
            'message' => 'Extension SQLite3 non disponible dans PHP.'
        )
    ));

    exit;
}

try {

    /*
     * Ouverture explicite en lecture seule.
     *
     * Important :
     * PHP n'a pas besoin de modifier photos.db.
     */

    $db = new SQLite3(
        $databaseFile,
        SQLITE3_OPEN_READONLY
    );

    /*
     * Nombre total de photos
     */

    $total = $db->querySingle(
        'SELECT COUNT(*) FROM photos'
    );

    /*
     * Pour ce premier test :
     * sélection aléatoire simple.
     *
     * Avec 241 000 photos, ORDER BY RANDOM()
     * peut avoir un coût, mais pour quelques photos
     * cela nous permet d'abord de valider le fonctionnement.
     */

    $statement = $db->prepare(
        'SELECT
            id,
            name,
            path,
            folder,
            extension,
            size,
            modified
         FROM photos
         ORDER BY RANDOM()
         LIMIT :count'
    );

    $statement->bindValue(
        ':count',
        $count,
        SQLITE3_INTEGER
    );

    $result = $statement->execute();

    $photos = array();

    while ($row = $result->fetchArray(SQLITE3_ASSOC)) {

        $photos[] = array(
            'id' => intval($row['id']),
            'name' => $row['name'],
            'path' => $row['path'],
            'folder' => $row['folder'],
            'extension' => $row['extension'],
            'size' => $row['size'] !== null
                ? intval($row['size'])
                : null,
            'modified' => $row['modified'] !== null
                ? intval($row['modified'])
                : null
        );
    }

    $db->close();

    echo json_encode(
        array(
            'success' => true,
            'data' => array(
                'total' => intval($total),
                'count' => count($photos),
                'photos' => $photos
            )
        ),
        JSON_UNESCAPED_UNICODE |
        JSON_UNESCAPED_SLASHES
    );

} catch (Exception $e) {

    echo json_encode(array(
        'success' => false,
        'error' => array(
            'code' => 'PHOTO_DATABASE_ERROR',
            'message' => $e->getMessage()
        )
    ));
}