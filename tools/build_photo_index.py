import os
import json
import time

PHOTO_ROOT = "/volume1/photo"
OUTPUT_FILE = "/volume1/homes/iweuss/loftstation-data/photos-index.json"

ALLOWED_EXTENSIONS = {
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".heic",
    ".heif"
}

SKIP_DIRS = {
    "@eaDir"
}


def scan_photos():
    photos = []
    folders = set()

    started_at = time.time()

    for current_dir, dirnames, filenames in os.walk(PHOTO_ROOT):

        # Ne pas parcourir les dossiers système Synology.
        dirnames[:] = [
            name
            for name in dirnames
            if name not in SKIP_DIRS
        ]

        relative_dir = os.path.relpath(
            current_dir,
            PHOTO_ROOT
        )

        if relative_dir == ".":
            relative_dir = ""

        folders.add(relative_dir)

        for filename in filenames:

            extension = os.path.splitext(
                filename
            )[1].lower()

            if extension not in ALLOWED_EXTENSIONS:
                continue

            full_path = os.path.join(
                current_dir,
                filename
            )

            relative_path = os.path.relpath(
                full_path,
                PHOTO_ROOT
            )

            try:
                stat = os.stat(full_path)

                modified = int(stat.st_mtime)
                size = int(stat.st_size)

            except OSError:
                modified = None
                size = None

            photos.append({
                "name": filename,
                "path": relative_path.replace(
                    os.sep,
                    "/"
                ),
                "folder": relative_dir.replace(
                    os.sep,
                    "/"
                ),
                "extension": extension,
                "size": size,
                "modified": modified
            })

    elapsed = round(
        time.time() - started_at,
        2
    )

    return {
        "generatedAt": int(time.time()),
        "scanDurationSeconds": elapsed,
        "photoCount": len(photos),
        "folderCount": len(folders),
        "folders": sorted(folders),
        "photos": photos
    }


def main():

    print("Scan de la photothèque...")

    index = scan_photos()

    os.makedirs(
        os.path.dirname(OUTPUT_FILE),
        exist_ok=True
    )

    temporary_file = OUTPUT_FILE + ".tmp"

    with open(
        temporary_file,
        "w",
        encoding="utf-8"
    ) as handle:

        json.dump(
            index,
            handle,
            ensure_ascii=False,
            separators=(",", ":")
        )

    os.replace(
        temporary_file,
        OUTPUT_FILE
    )

    print()
    print("Index terminé.")
    print(
        "Photos :",
        index["photoCount"]
    )
    print(
        "Dossiers :",
        index["folderCount"]
    )
    print(
        "Durée :",
        index["scanDurationSeconds"],
        "secondes"
    )
    print(
        "Fichier :",
        OUTPUT_FILE
    )


if __name__ == "__main__":
    main()