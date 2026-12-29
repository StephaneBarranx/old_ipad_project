<?php

header('Content-Type: application/json; charset=utf-8');

$dbFile = '/volume1/loftstation/photos.db';

function sendError($code, $message)
{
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

$parent = '';

if (
    isset($_GET['parent']) &&
    is_string($_GET['parent'])
) {
    $parent = trim(
        str_replace(
            '\\',
            '/',
            $_GET['parent']
        ),
        '/'
    );
}

try {

    $db = new SQLite3(
        $dbFile,
        SQLITE3_OPEN_READONLY
    );

    $statement = $db->prepare(
        'SELECT
            f.path,
            f.name,
            EXISTS(
                SELECT 1
                FROM folders c
                WHERE c.parent = f.path
                LIMIT 1
            ) AS hasChildren
         FROM folders f
         WHERE f.parent = :parent
         ORDER BY f.name COLLATE NOCASE'
    );

    $statement->bindValue(
        ':parent',
        $parent,
        SQLITE3_TEXT
    );

    $result = $statement->execute();

    $folders = array();

    while (
        $row = $result->fetchArray(
            SQLITE3_ASSOC
        )
    ) {

        $folders[] = array(
            'name' => $row['name'],
            'path' => $row['path'],
            'hasChildren' =>
                intval($row['hasChildren']) === 1
        );
    }

    $db->close();

    echo json_encode(
        array(
            'success' => true,
            'data' => array(
                'parent' => $parent,
                'count' => count($folders),
                'folders' => $folders
            )
        ),
        JSON_UNESCAPED_UNICODE |
        JSON_UNESCAPED_SLASHES
    );

} catch (Throwable $e) {

    http_response_code(500);

    echo json_encode(
        array(
            'success' => false,
            'error' => array(
                'code' => 'PHOTO_DATABASE_ERROR',
                'message' => $e->getMessage()
            )
        ),
        JSON_UNESCAPED_UNICODE |
        JSON_UNESCAPED_SLASHES
    );
}