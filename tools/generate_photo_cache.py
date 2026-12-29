import os
import sqlite3
import subprocess
import sys

PHOTO_ROOT = "/volume1/photo"
DATABASE_FILE = "/volume1/loftstation/photos.db"
CACHE_ROOT = "/volume1/loftstation/cache/photos"

MAX_SIZE = "1600x1600>"
JPEG_QUALITY = "82"


def get_photo_by_id(photo_id):
    connection = sqlite3.connect(DATABASE_FILE)

    try:
        cursor = connection.cursor()

        cursor.execute(
            """
            SELECT id, path, extension
            FROM photos
            WHERE id = ?
            """,
            (photo_id,)
        )

        return cursor.fetchone()

    finally:
        connection.close()


def build_cache_path(photo_id):
    # Répartition en sous-dossiers pour éviter
    # des centaines de milliers de fichiers dans un seul dossier.
    bucket = str(photo_id // 1000)

    directory = os.path.join(
        CACHE_ROOT,
        bucket
    )

    os.makedirs(
        directory,
        exist_ok=True
    )

    return os.path.join(
        directory,
        str(photo_id) + ".jpg"
    )


def generate(photo_id):
    photo = get_photo_by_id(photo_id)

    if not photo:
        raise RuntimeError(
            "Photo ID introuvable : " + str(photo_id)
        )

    _, relative_path, extension = photo

    source = os.path.realpath(
        os.path.join(
            PHOTO_ROOT,
            relative_path
        )
    )

    photo_root_real = os.path.realpath(
        PHOTO_ROOT
    )

    if not source.startswith(
        photo_root_real + os.sep
    ):
        raise RuntimeError(
            "Chemin photo invalide."
        )

    if not os.path.isfile(source):
        raise RuntimeError(
            "Fichier source introuvable : " +
            source
        )

    destination = build_cache_path(
        photo_id
    )

    # Si déjà généré, ne rien refaire.
    if os.path.isfile(destination):
        print(destination)
        return

    command = [
        "/bin/convert",
        source,
        "-auto-orient",
        "-resize",
        MAX_SIZE,
        "-strip",
        "-quality",
        JPEG_QUALITY,
        destination
    ]

    subprocess.run(
        command,
        check=True
    )

    print(destination)


def main():

    if len(sys.argv) != 2:
        print(
            "Usage : generate_photo_cache.py PHOTO_ID"
        )
        sys.exit(1)

    try:
        photo_id = int(sys.argv[1])
    except ValueError:
        print("PHOTO_ID invalide")
        sys.exit(1)

    try:
        generate(photo_id)

    except Exception as exc:
        print(
            "Erreur :",
            str(exc)
        )
        sys.exit(1)


if __name__ == "__main__":
    main()