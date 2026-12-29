# -*- coding: utf-8 -*-
"""
Loft Music - Music Service.

Petit serveur HTTP local qui sert les fichiers audio de la bibliothèque,
sous un compte autorisé à la lire. PHP l'interroge via music-*.php,
il n'est jamais exposé directement au réseau.

Endpoints :
    GET /health
    GET /test-tracks?offset=0&limit=50     liste de titres (phase de test, sans base)
    GET /stream?id=...                     fichier audio, avec support HTTP Range
    GET /rescan                            relance le scan de la bibliothèque
    GET /cover?album=...                   prépare la pochette d'un album (2 tailles + couleur)

Le support de Range (réponse 206) est indispensable : Safari iOS refuse de
lire ou de se déplacer dans un fichier audio servi sans.

Les formats que Safari 9 ne lit pas (FLAC, OGG, WMA) sont convertis en MP3
par ffmpeg lors de la première lecture, puis gardés en cache.

Utilisation sur le NAS :
    .venv/bin/python tools/music_service.py --root /volume1/music
"""

import argparse
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import threading
import time

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from music_common import (  # noqa: E402
    DEFAULT_MUSIC_ROOT,
    MIME_TYPES,
    NATIVE_EXTENSIONS,
    iter_audio_files,
    track_id,
)

SERVICE_NAME = "Loft Station Music Service"
DEFAULT_PORT = 8766
DEFAULT_CACHE = "/volume1/loftstation/cache/music"
DEFAULT_DB = "/volume1/loftstation/music.db"
DEFAULT_CONVERT = "/bin/convert"
COVER_SIZES = {"small": 300, "large": 640}
CHUNK_SIZE = 64 * 1024
ID_PATTERN = re.compile(r"^[0-9a-f]{16}$")
RANGE_PATTERN = re.compile(r"^bytes=(\d*)-(\d*)$")


class Library(object):
    """Liste des fichiers audio en mémoire, en attendant la base music.db."""

    def __init__(self, root):
        self.root = root
        self.tracks = []
        self.by_id = {}
        self.scanned_at = None
        self.scanning = False
        self.lock = threading.Lock()

    def scan(self):
        with self.lock:
            if self.scanning:
                return
            self.scanning = True

        started = time.time()
        tracks = []
        by_id = {}

        try:
            for relative_path in iter_audio_files(self.root):
                item = {
                    "id": track_id(relative_path),
                    "path": relative_path,
                    "name": os.path.splitext(os.path.basename(relative_path))[0],
                    "folder": os.path.dirname(relative_path),
                    "extension": os.path.splitext(relative_path)[1].lower(),
                }
                tracks.append(item)
                by_id[item["id"]] = item
        finally:
            with self.lock:
                self.tracks = tracks
                self.by_id = by_id
                self.scanned_at = time.time()
                self.scanning = False

        log("Scan terminé : {} fichiers en {:.1f} s".format(len(tracks), time.time() - started))

    def scan_in_background(self):
        thread = threading.Thread(target=self.scan)
        thread.daemon = True
        thread.start()

    def get(self, item_id):
        with self.lock:
            return self.by_id.get(item_id)


class Transcoder(object):
    """Conversion en MP3 des formats non lus par Safari 9, avec cache disque."""

    def __init__(self, cache_dir, ffmpeg=None):
        self.cache_dir = os.path.join(cache_dir, "transcoded")
        self.ffmpeg = ffmpeg or shutil.which("ffmpeg")
        self.locks = {}
        self.global_lock = threading.Lock()

    def available(self):
        return self.ffmpeg is not None

    def mp3_path(self, item_id):
        return os.path.join(self.cache_dir, item_id + ".mp3")

    def ensure_mp3(self, item_id, source):
        target = self.mp3_path(item_id)
        if os.path.isfile(target):
            return target

        with self.global_lock:
            lock = self.locks.setdefault(item_id, threading.Lock())

        # Un seul ffmpeg par titre, même si l'iPad envoie plusieurs requêtes.
        with lock:
            if os.path.isfile(target):
                return target

            if not os.path.isdir(self.cache_dir):
                os.makedirs(self.cache_dir)

            temporary = target + ".part"
            command = [
                self.ffmpeg, "-v", "error", "-y", "-i", source,
                "-vn", "-codec:a", "libmp3lame", "-b:a", "256k", "-f", "mp3", temporary,
            ]
            subprocess.check_call(command)
            os.rename(temporary, target)

        return target


class CoverMaker(object):
    """
    Pochettes d'albums : image du dossier ou image intégrée au fichier audio,
    redimensionnée par ImageMagick en deux tailles, plus la couleur dominante.
    Cache : <cache>/covers/<2 premiers caractères>/<album>-small.jpg, -large.jpg, .color
    """

    def __init__(self, root, cache_dir, db_path, convert):
        self.root = root
        self.cache_dir = os.path.join(cache_dir, "covers")
        self.db_path = db_path
        self.convert = convert if os.path.isfile(convert) else shutil.which("convert")
        self.lock = threading.Lock()

    def available(self):
        return self.convert is not None and os.path.isfile(self.db_path)

    def base_path(self, album_id):
        return os.path.join(self.cache_dir, album_id[:2], album_id)

    def cover_source(self, album_id):
        connection = sqlite3.connect("file:{}?mode=ro".format(self.db_path), uri=True)
        try:
            row = connection.execute("SELECT cover_source FROM albums WHERE id = ?", (album_id,)).fetchone()
        finally:
            connection.close()
        return row[0] if row else None

    def source_image(self, source, temporary):
        """Chemin d'une image lisible par ImageMagick, en extrayant l'image intégrée si besoin."""
        kind, _, relative = source.partition(":")
        full_path = os.path.join(self.root, relative)

        if kind == "file":
            return full_path

        import mutagen

        audio = mutagen.File(full_path)
        data = None
        if getattr(audio, "pictures", None):
            data = audio.pictures[0].data
        elif audio is not None and audio.tags is not None:
            for key in audio.tags.keys():
                if key.startswith("APIC"):
                    data = audio.tags[key].data
                    break
                if key == "covr":
                    data = bytes(audio.tags[key][0])
                    break

        if not data:
            return None

        with open(temporary, "wb") as handle:
            handle.write(data)
        return temporary

    def ensure(self, album_id):
        """Renvoie la couleur dominante ('#rrggbb'), ou None si l'album n'a pas de pochette."""
        base = self.base_path(album_id)
        color_file = base + ".color"

        if os.path.isfile(color_file):
            with open(color_file) as handle:
                return handle.read().strip()

        source = self.cover_source(album_id)
        if not source:
            return None

        with self.lock:
            if os.path.isfile(color_file):
                with open(color_file) as handle:
                    return handle.read().strip()

            folder = os.path.dirname(base)
            if not os.path.isdir(folder):
                os.makedirs(folder)

            temporary = base + ".source"
            try:
                image = self.source_image(source, temporary)
                if image is None:
                    return None

                for name, pixels in COVER_SIZES.items():
                    subprocess.check_call([
                        self.convert, image + "[0]", "-auto-orient", "-strip",
                        "-resize", "{0}x{0}^".format(pixels), "-gravity", "center",
                        "-extent", "{0}x{0}".format(pixels), "-quality", "85",
                        "{}-{}.jpg".format(base, name),
                    ])

                color = subprocess.check_output([
                    self.convert, "{}-small.jpg".format(base), "-resize", "1x1!",
                    "-format", "%[hex:p{0,0}]", "info:",
                ]).decode("ascii").strip()[:6].lower()
                color = "#" + color

                with open(color_file, "w") as handle:
                    handle.write(color)
                return color
            finally:
                if os.path.isfile(temporary):
                    os.remove(temporary)


def log(message):
    print("[{}] {}".format(time.strftime("%Y-%m-%d %H:%M:%S"), message))
    sys.stdout.flush()


def parse_range(header, size):
    """Renvoie (début, fin) inclusifs, ou None si l'en-tête est absent ou invalide."""
    if not header:
        return None

    match = RANGE_PATTERN.match(header.strip())
    if not match:
        return None

    start_text, end_text = match.groups()

    if start_text == "" and end_text == "":
        return None

    if start_text == "":
        # "bytes=-500" : les 500 derniers octets.
        length = min(int(end_text), size)
        return size - length, size - 1

    start = int(start_text)
    end = int(end_text) if end_text else size - 1
    end = min(end, size - 1)

    if start > end:
        return None

    return start, end


class MusicHandler(BaseHTTPRequestHandler):
    server_version = "LoftMusic/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        # Les requêtes Range de l'iPad sont très nombreuses : pas de log par requête.
        pass

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_error_json(self, status, code, message):
        self.send_json(status, {"success": False, "error": {"code": code, "message": message}})

    def do_GET(self):
        url = urlparse(self.path)
        params = parse_qs(url.query)

        try:
            if url.path == "/health":
                self.handle_health()
            elif url.path == "/test-tracks":
                self.handle_test_tracks(params)
            elif url.path == "/stream":
                self.handle_stream(params, send_body=True)
            elif url.path == "/cover":
                self.handle_cover(params)
            elif url.path == "/rescan":
                self.server.library.scan_in_background()
                self.send_json(200, {"success": True, "data": {"scanning": True}})
            else:
                self.send_error_json(404, "MUSIC_ENDPOINT_NOT_FOUND", "Endpoint inconnu")
        except (BrokenPipeError, ConnectionResetError):
            # Safari coupe souvent ses requêtes audio en cours de route : c'est normal.
            pass

    def do_HEAD(self):
        url = urlparse(self.path)
        if url.path == "/stream":
            try:
                self.handle_stream(parse_qs(url.query), send_body=False)
            except (BrokenPipeError, ConnectionResetError):
                pass
        else:
            self.send_response(405)
            self.send_header("Content-Length", "0")
            self.end_headers()

    def handle_health(self):
        library = self.server.library
        self.send_json(200, {
            "success": True,
            "data": {
                "status": "ok",
                "service": SERVICE_NAME,
                "root": library.root,
                "tracks": len(library.tracks),
                "scanning": library.scanning,
                "ffmpeg": self.server.transcoder.available(),
                "covers": self.server.covers.available(),
            },
        })

    def handle_test_tracks(self, params):
        library = self.server.library

        try:
            offset = max(0, int(params.get("offset", ["0"])[0]))
            limit = min(200, max(1, int(params.get("limit", ["50"])[0])))
        except ValueError:
            self.send_error_json(400, "MUSIC_PARAMETER_INVALID", "offset ou limit invalide")
            return

        with library.lock:
            page = library.tracks[offset:offset + limit]
            total = len(library.tracks)

        native_or_ffmpeg = self.server.transcoder.available()
        items = []
        for item in page:
            entry = dict(item)
            entry["playable"] = item["extension"] in NATIVE_EXTENSIONS or native_or_ffmpeg
            items.append(entry)

        self.send_json(200, {
            "success": True,
            "data": {
                "total": total,
                "offset": offset,
                "scanning": library.scanning,
                "items": items,
            },
        })

    def handle_cover(self, params):
        album_id = params.get("album", [""])[0]

        if not ID_PATTERN.match(album_id):
            self.send_error_json(400, "MUSIC_ID_INVALID", "Identifiant invalide")
            return

        if not self.server.covers.available():
            self.send_error_json(503, "MUSIC_COVER_UNAVAILABLE", "ImageMagick ou music.db indisponible")
            return

        try:
            color = self.server.covers.ensure(album_id)
        except (OSError, subprocess.CalledProcessError, sqlite3.Error) as exc:
            log("Erreur de pochette : {} ({})".format(album_id, exc))
            self.send_error_json(500, "MUSIC_COVER_FAILED", "Pochette impossible à générer")
            return

        if color is None:
            self.send_error_json(404, "MUSIC_COVER_NOT_FOUND", "Pas de pochette pour cet album")
            return

        self.send_json(200, {"success": True, "data": {"album": album_id, "color": color}})

    def resolve_file(self, item):
        """Chemin du fichier à servir et son type MIME, après conversion si besoin."""
        source = os.path.join(self.server.library.root, item["path"])

        if item["extension"] in NATIVE_EXTENSIONS:
            return source, MIME_TYPES[item["extension"]]

        if not self.server.transcoder.available():
            return None, None

        log("Conversion MP3 : " + item["path"])
        return self.server.transcoder.ensure_mp3(item["id"], source), "audio/mpeg"

    def handle_stream(self, params, send_body):
        item_id = params.get("id", [""])[0]

        if not ID_PATTERN.match(item_id):
            self.send_error_json(400, "MUSIC_ID_INVALID", "Identifiant invalide")
            return

        item = self.server.library.get(item_id)
        if item is None:
            self.send_error_json(404, "MUSIC_TRACK_NOT_FOUND", "Titre introuvable")
            return

        try:
            path, mime = self.resolve_file(item)
        except (OSError, subprocess.CalledProcessError) as exc:
            log("Erreur de conversion : {} ({})".format(item["path"], exc))
            self.send_error_json(500, "MUSIC_TRANSCODE_FAILED", "Conversion impossible")
            return

        if path is None:
            self.send_error_json(415, "MUSIC_FORMAT_UNSUPPORTED", "Format non lisible sans ffmpeg")
            return

        try:
            size = os.path.getsize(path)
            handle = open(path, "rb")
        except OSError:
            self.send_error_json(404, "MUSIC_FILE_NOT_READABLE", "Fichier illisible")
            return

        with handle:
            byte_range = parse_range(self.headers.get("Range"), size)

            if self.headers.get("Range") and byte_range is None:
                self.send_response(416)
                self.send_header("Content-Range", "bytes */{}".format(size))
                self.send_header("Content-Length", "0")
                self.end_headers()
                return

            if byte_range is None:
                start, end = 0, size - 1
                self.send_response(200)
            else:
                start, end = byte_range
                self.send_response(206)
                self.send_header("Content-Range", "bytes {}-{}/{}".format(start, end, size))

            length = end - start + 1
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(length))
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Cache-Control", "private, max-age=86400")
            self.end_headers()

            if not send_body:
                return

            handle.seek(start)
            remaining = length
            while remaining > 0:
                chunk = handle.read(min(CHUNK_SIZE, remaining))
                if not chunk:
                    break
                self.wfile.write(chunk)
                remaining -= len(chunk)


def main():
    parser = argparse.ArgumentParser(description=SERVICE_NAME)
    parser.add_argument("--root", default=DEFAULT_MUSIC_ROOT, help="racine de la bibliothèque")
    parser.add_argument("--cache", default=DEFAULT_CACHE, help="dossier de cache")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--db", default=DEFAULT_DB, help="base music.db (pochettes)")
    parser.add_argument("--convert", default=DEFAULT_CONVERT, help="commande ImageMagick")
    parser.add_argument("--ffmpeg", default=None, help="chemin de ffmpeg s'il n'est pas dans le PATH")
    args = parser.parse_args()

    if not os.path.isdir(args.root):
        log("Bibliothèque introuvable ou illisible : " + args.root)
        sys.exit(1)

    server = ThreadingHTTPServer((args.host, args.port), MusicHandler)
    server.daemon_threads = True
    server.library = Library(args.root)
    server.transcoder = Transcoder(args.cache, args.ffmpeg)
    server.covers = CoverMaker(args.root, args.cache, args.db, args.convert)

    log("{} sur http://{}:{} (bibliothèque : {}, ffmpeg : {})".format(
        SERVICE_NAME, args.host, args.port, args.root,
        "oui" if server.transcoder.available() else "non"))

    server.library.scan_in_background()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
