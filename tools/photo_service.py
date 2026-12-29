from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs
import json
import os
import sqlite3
import subprocess


HOST = "127.0.0.1"
PORT = 8765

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


def generate_photo(photo_id):

    photo = get_photo_by_id(photo_id)

    if not photo:
        raise RuntimeError(
            "Photo ID introuvable : " + str(photo_id)
        )

    _, relative_path, extension = photo

    photo_root_real = os.path.realpath(
        PHOTO_ROOT
    )

    source = os.path.realpath(
        os.path.join(
            PHOTO_ROOT,
            relative_path
        )
    )

    # Sécurité : la source doit obligatoirement
    # rester dans /volume1/photo.

    if not source.startswith(
        photo_root_real + os.sep
    ):
        raise RuntimeError(
            "Chemin photo invalide."
        )

    if not os.path.isfile(source):
        raise RuntimeError(
            "Fichier source introuvable."
        )

    destination = build_cache_path(
        photo_id
    )

    # Si l'image existe déjà dans le cache,
    # inutile de la recalculer.

    if os.path.isfile(destination):

        return {
            "generated": False,
            "cached": True,
            "path": destination
        }

    # On génère d'abord un fichier temporaire.
    # Cela évite que PHP lise une image
    # pendant qu'ImageMagick est encore en train
    # de l'écrire.

    temporary = destination + ".tmp.jpg"

    command = [
        "/bin/convert",
        source,
        "-auto-orient",
        "-resize",
        MAX_SIZE,
        "-strip",
        "-quality",
        JPEG_QUALITY,
        temporary
    ]

    try:

        subprocess.run(
            command,
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE
        )

        os.replace(
            temporary,
            destination
        )

    except subprocess.CalledProcessError as exc:

        if os.path.exists(temporary):
            os.remove(temporary)

        error_message = exc.stderr.decode(
            "utf-8",
            errors="replace"
        )

        raise RuntimeError(
            "Erreur ImageMagick : " +
            error_message
        )

    except Exception:

        if os.path.exists(temporary):
            os.remove(temporary)

        raise

    return {
        "generated": True,
        "cached": False,
        "path": destination
    }


class Handler(BaseHTTPRequestHandler):

    def send_json(
        self,
        status_code,
        payload
    ):

        body = json.dumps(
            payload,
            ensure_ascii=False
        ).encode("utf-8")

        self.send_response(
            status_code
        )

        self.send_header(
            "Content-Type",
            "application/json; charset=utf-8"
        )

        self.send_header(
            "Content-Length",
            str(len(body))
        )

        self.end_headers()

        self.wfile.write(
            body
        )


    def do_GET(self):

        parsed = urlparse(
            self.path
        )

        # -------------------------
        # HEALTH
        # -------------------------

        if parsed.path == "/health":

            self.send_json(
                200,
                {
                    "success": True,
                    "data": {
                        "status": "ok",
                        "service":
                            "Loft Station Photo Service"
                    }
                }
            )

            return

        # -------------------------
        # GENERATE
        # -------------------------

        if parsed.path == "/generate":

            query = parse_qs(
                parsed.query
            )

            if "id" not in query:

                self.send_json(
                    400,
                    {
                        "success": False,
                        "error": {
                            "code":
                                "PHOTO_ID_MISSING",
                            "message":
                                "Identifiant photo manquant."
                        }
                    }
                )

                return

            try:

                photo_id = int(
                    query["id"][0]
                )

                if photo_id <= 0:
                    raise ValueError()

            except (ValueError, IndexError):

                self.send_json(
                    400,
                    {
                        "success": False,
                        "error": {
                            "code":
                                "PHOTO_ID_INVALID",
                            "message":
                                "Identifiant photo invalide."
                        }
                    }
                )

                return

            try:

                result = generate_photo(
                    photo_id
                )

                self.send_json(
                    200,
                    {
                        "success": True,
                        "data": {
                            "id": photo_id,
                            "generated":
                                result["generated"],
                            "cached":
                                result["cached"]
                        }
                    }
                )

            except Exception as exc:

                self.send_json(
                    500,
                    {
                        "success": False,
                        "error": {
                            "code":
                                "PHOTO_GENERATION_ERROR",
                            "message":
                                str(exc)
                        }
                    }
                )

            return

        # -------------------------
        # 404
        # -------------------------

        self.send_json(
            404,
            {
                "success": False,
                "error": {
                    "code": "NOT_FOUND",
                    "message":
                        "Endpoint inconnu."
                }
            }
        )


    def log_message(
        self,
        format,
        *args
    ):
        return


def main():

    server = HTTPServer(
        (HOST, PORT),
        Handler
    )

    print(
        "Loft Station Photo Service"
    )

    print(
        "Écoute sur http://%s:%s"
        % (HOST, PORT)
    )

    print(
        "Ctrl+C pour arrêter."
    )

    try:

        server.serve_forever()

    except KeyboardInterrupt:

        print(
            "\nArrêt du service."
        )

    finally:

        server.server_close()


if __name__ == "__main__":
    main()