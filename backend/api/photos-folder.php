<?php

header('Content-Type: application/json; charset=utf-8');

$databaseFile = '/volume1/loftstation/photos.db';


function sendError($code, $message) {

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
 * Validation
 */

if (!isset($_GET['folder'])) {

    sendError(
        'FOLDER_MISSING',
        'Dossier manquant.'
    );
}

$folder = $_GET['folder'];

if (!is_string($folder)) {

    sendError(
        'FOLDER_INVALID',
        'Dossier invalide.'
    );
}


/*
 * Pagination
 */

$limit = isset($_GET['limit'])
    ? intval($_GET['limit'])
    : 100;

$offset = isset($_GET['offset'])
    ? intval($_GET['offset'])
    : 0;

if ($limit < 1) {
    $limit = 1;
}

if ($limit > 200) {
    $limit = 200;
}

if ($offset < 0) {
    $offset = 0;
}


/*
 * Base SQLite
 */

if (!file_exists($databaseFile)) {

    sendError(
        'PHOTO_DATABASE_NOT_FOUND',
        'Base photo introuvable.'
    );
}

if (!class_exists('SQLite3')) {

    sendError(
        'SQLITE_NOT_AVAILABLE',
        'SQLite3 non disponible.'
    );
}


try {

    $db = new SQLite3(
        $databaseFile,
        SQLITE3_OPEN_READONLY
    );


    /*
     * Nombre total de photos
     * dans le dossier.
     */

    $countStatement = $db->prepare(
        'SELECT COUNT(*)
         FROM photos
         WHERE folder = :folder'
    );

    $countStatement->bindValue(
        ':folder',
        $folder,
        SQLITE3_TEXT
    );

    $countResult =
        $countStatement->execute();

    $countRow =
        $countResult->fetchArray(
            SQLITE3_NUM
        );

    $total =
        intval($countRow[0]);


    /*
     * Photos du dossier.
     *
     * Tri par nom pour avoir un ordre stable.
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
         WHERE folder = :folder
         ORDER BY name COLLATE NOCASE
         LIMIT :limit
         OFFSET :offset'
    );

    $statement->bindValue(
        ':folder',
        $folder,
        SQLITE3_TEXT
    );

    $statement->bindValue(
        ':limit',
        $limit,
        SQLITE3_INTEGER
    );

    $statement->bindValue(
        ':offset',
        $offset,
        SQLITE3_INTEGER
    );

    $result =
        $statement->execute();

    $photos = array();

    while (
        $row =
        $result->fetchArray(
            SQLITE3_ASSOC
        )
    ) {

        $photos[] = array(
            'id' =>
                intval($row['id']),

            'name' =>
                $row['name'],

            'path' =>
                $row['path'],

            'folder' =>
                $row['folder'],

            'extension' =>
                $row['extension'],

            'size' =>
                $row['size'] !== null
                    ? intval($row['size'])
                    : null,

            'modified' =>
                $row['modified'] !== null
                    ? intval($row['modified'])
                    : null
        );
    }

    $db->close();


    echo json_encode(
        array(
            'success' => true,

            'data' => array(

                'folder' =>
                    $folder,

                'total' =>
                    $total,

                'offset' =>
                    $offset,

                'limit' =>
                    $limit,

                'hasMore' =>
                    ($offset + count($photos))
                    < $total,

                'photos' =>
                    $photos
            )
        ),

        JSON_UNESCAPED_UNICODE |
        JSON_UNESCAPED_SLASHES
    );


} catch (Exception $e) {

    sendError(
        'PHOTO_DATABASE_ERROR',
        $e->getMessage()
    );
}