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
 * Validation de l'ID
 */

if (!isset($_GET['id'])) {

    sendError(
        'PHOTO_ID_MISSING',
        'Identifiant photo manquant.'
    );
}

$photoId = intval($_GET['id']);

if ($photoId <= 0) {

    sendError(
        'PHOTO_ID_INVALID',
        'Identifiant photo invalide.'
    );
}


/*
 * Nombre de photos avant / après.
 */

$radius = isset($_GET['radius'])
    ? intval($_GET['radius'])
    : 50;

if ($radius < 10) {
    $radius = 10;
}

if ($radius > 100) {
    $radius = 100;
}


if (!file_exists($databaseFile)) {

    sendError(
        'PHOTO_DATABASE_NOT_FOUND',
        'Base photo introuvable.'
    );
}


try {

    $db = new SQLite3(
        $databaseFile,
        SQLITE3_OPEN_READONLY
    );


    /*
     * Retrouver la photo sélectionnée.
     */

    $photoStatement = $db->prepare(
        'SELECT
            id,
            name,
            path,
            folder
         FROM photos
         WHERE id = :id'
    );

    $photoStatement->bindValue(
        ':id',
        $photoId,
        SQLITE3_INTEGER
    );

    $photoResult =
        $photoStatement->execute();

    $selectedPhoto =
        $photoResult->fetchArray(
            SQLITE3_ASSOC
        );

    if (!$selectedPhoto) {

        $db->close();

        sendError(
            'PHOTO_NOT_FOUND',
            'Photo introuvable.'
        );
    }

    $folder =
        $selectedPhoto['folder'];

    $name =
        $selectedPhoto['name'];


    /*
     * Déterminer la position de la photo
     * dans son dossier selon le même tri
     * que l'explorateur.
     *
     * En cas de noms identiques, l'ID sert
     * de second critère stable.
     */

    $positionStatement = $db->prepare(
        'SELECT COUNT(*)
         FROM photos
         WHERE folder = :folder
         AND (
             name COLLATE NOCASE
                 < :name COLLATE NOCASE

             OR (
                 name COLLATE NOCASE
                     = :name COLLATE NOCASE
                 AND id < :id
             )
         )'
    );

    $positionStatement->bindValue(
        ':folder',
        $folder,
        SQLITE3_TEXT
    );

    $positionStatement->bindValue(
        ':name',
        $name,
        SQLITE3_TEXT
    );

    $positionStatement->bindValue(
        ':id',
        $photoId,
        SQLITE3_INTEGER
    );

    $positionResult =
        $positionStatement->execute();

    $positionRow =
        $positionResult->fetchArray(
            SQLITE3_NUM
        );

    $position =
        intval($positionRow[0]);


    /*
     * Nombre total dans le dossier.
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
     * Fenêtre autour de la photo.
     */

    $offset =
        $position - $radius;

    if ($offset < 0) {
        $offset = 0;
    }

    $limit =
        ($radius * 2) + 1;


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
         ORDER BY
            name COLLATE NOCASE,
            id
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

    $selectedIndex = -1;

    while (
        $row =
        $result->fetchArray(
            SQLITE3_ASSOC
        )
    ) {

        if (
            intval($row['id'])
            === $photoId
        ) {

            $selectedIndex =
                count($photos);
        }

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

                /*
                 * Position globale, base 0.
                 */

                'position' =>
                    $position,

                'total' =>
                    $total,

                /*
                 * Position dans la fenêtre
                 * renvoyée par cette requête.
                 */

                'selectedIndex' =>
                    $selectedIndex,

                'offset' =>
                    $offset,

                'hasPrevious' =>
                    $offset > 0,

                'hasNext' =>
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