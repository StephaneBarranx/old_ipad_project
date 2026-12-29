<?php

header('Content-Type: application/json; charset=utf-8');

$root = '/volume1/photo';

$allowedExtensions = array(
    'jpg',
    'jpeg',
    'png'
);

$photos = array();

function scanPhotos(
    $directory,
    $root,
    $allowedExtensions,
    &$photos,
    $limit
) {

    if (count($photos) >= $limit) {
        return;
    }

    $items = scandir($directory);

    if ($items === false) {
        return;
    }

    foreach ($items as $item) {

        if ($item === '.' || $item === '..') {
            continue;
        }

        $fullPath = $directory . '/' . $item;

        if (is_dir($fullPath)) {

            scanPhotos(
                $fullPath,
                $root,
                $allowedExtensions,
                $photos,
                $limit
            );

            if (count($photos) >= $limit) {
                return;
            }

            continue;
        }

        $extension = strtolower(
            pathinfo(
                $item,
                PATHINFO_EXTENSION
            )
        );

        if (
            !in_array(
                $extension,
                $allowedExtensions
            )
        ) {
            continue;
        }

        $relativePath = substr(
            $fullPath,
            strlen($root)
        );

        $photos[] = array(
            'name' => $item,
            'relativePath' => $relativePath,
            'directory' => str_replace(
                '\\',
                '/',
                dirname($relativePath)
            )
        );

        if (count($photos) >= $limit) {
            return;
        }
    }
}

scanPhotos(
    $root,
    $root,
    $allowedExtensions,
    $photos,
    50
);

echo json_encode(array(
    'success' => true,
    'data' => array(
        'count' => count($photos),
        'photos' => $photos
    )
));