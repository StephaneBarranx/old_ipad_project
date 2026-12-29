import os
import sqlite3
import time

PHOTO_ROOT = "/volume1/photo"
DATABASE_FILE = "/volume1/loftstation/photos.db"

ALLOWED_EXTENSIONS = {
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".heic",
    ".heif",
}

SKIP_DIRS = {
    "@eaDir",
}


def init_database(connection):
    cursor = connection.cursor()

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS photos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            path TEXT NOT NULL UNIQUE,
            folder TEXT NOT NULL,
            extension TEXT NOT NULL,
            size INTEGER,
            modified INTEGER
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS folders (
            path TEXT PRIMARY KEY,
            parent TEXT NOT NULL,
            name TEXT NOT NULL
        )
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_folders_parent
        ON folders(parent)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_photos_folder
        ON photos(folder)
    """)

    cursor.execute("""
        CREATE INDEX IF NOT EXISTS idx_photos_extension
        ON photos(extension)
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS metadata (
            key TEXT PRIMARY KEY,
            value TEXT
        )
    """)

    connection.commit()


def scan_and_insert(connection):
    cursor = connection.cursor()
    folder_paths = set()

    # Rebuild complet pour l'instant.
    cursor.execute("DELETE FROM photos")

    cursor.execute("DELETE FROM folders")

    photo_count = 0
    folder_count = 0

    started_at = time.time()

    for current_dir, dirnames, filenames in os.walk(PHOTO_ROOT):

        dirnames[:] = [
            name
            for name in dirnames
            if name not in SKIP_DIRS
        ]

        relative_dir = os.path.relpath(
            current_dir,
            PHOTO_ROOT
        )

        if relative_dir:
            parts = relative_dir.split("/")

            for i in range(1, len(parts) + 1):
                folder_paths.add(
                    "/".join(parts[:i])
                )

        if relative_dir == ".":
            relative_dir = ""

        relative_dir = relative_dir.replace(
            os.sep,
            "/"
        )

        folder_count += 1

        rows = []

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
            ).replace(
                os.sep,
                "/"
            )

            try:
                stat = os.stat(full_path)
                size = int(stat.st_size)
                modified = int(stat.st_mtime)
            except OSError:
                size = None
                modified = None

            rows.append((
                filename,
                relative_path,
                relative_dir,
                extension,
                size,
                modified
            ))

        if rows:
            cursor.executemany("""
                INSERT OR REPLACE INTO photos (
                    name,
                    path,
                    folder,
                    extension,
                    size,
                    modified
                )
                VALUES (?, ?, ?, ?, ?, ?)
            """, rows)

            photo_count += len(rows)

        # Commit périodique pour éviter une transaction gigantesque.
        if photo_count > 0 and photo_count % 5000 < len(rows):
            connection.commit()
            print(
                photo_count,
                "photos indexées..."
            )

    folder_rows = []

    for path in sorted(folder_paths):

        if "/" in path:
            parent, name = path.rsplit("/", 1)
        else:
            parent = ""
            name = path

        folder_rows.append((
            path,
            parent,
            name
        ))

    cursor.executemany("""
        INSERT OR REPLACE INTO folders (
            path,
            parent,
            name
        )
        VALUES (?, ?, ?)
    """, folder_rows)

    connection.commit()

    elapsed = round(
        time.time() - started_at,
        2
    )

    cursor.execute(
        "INSERT OR REPLACE INTO metadata(key, value) VALUES (?, ?)",
        ("generatedAt", str(int(time.time())))
    )

    cursor.execute(
        "INSERT OR REPLACE INTO metadata(key, value) VALUES (?, ?)",
        ("scanDurationSeconds", str(elapsed))
    )

    cursor.execute(
        "INSERT OR REPLACE INTO metadata(key, value) VALUES (?, ?)",
        ("photoCount", str(photo_count))
    )

    cursor.execute(
        "INSERT OR REPLACE INTO metadata(key, value) VALUES (?, ?)",
        ("folderCount", str(folder_count))
    )

    connection.commit()

    return photo_count, folder_count, elapsed


def main():

    print("Construction de l'index SQLite...")

    os.makedirs(
        os.path.dirname(DATABASE_FILE),
        exist_ok=True
    )

    connection = sqlite3.connect(
        DATABASE_FILE
    )

    try:
        init_database(connection)

        photo_count, folder_count, elapsed = \
            scan_and_insert(connection)

    finally:
        connection.close()

    print()
    print("Index terminé.")
    print("Photos :", photo_count)
    print("Dossiers :", folder_count)
    print("Durée :", elapsed, "secondes")
    print("Base :", DATABASE_FILE)


if __name__ == "__main__":
    main()