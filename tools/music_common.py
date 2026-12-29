# -*- coding: utf-8 -*-
"""
Loft Music - fonctions partagées entre le diagnostic, l'indexeur et le service.
"""

import hashlib
import os
import re
import unicodedata

DEFAULT_MUSIC_ROOT = "/volume1/music"

AUDIO_EXTENSIONS = (".mp3", ".flac", ".wav", ".m4a", ".aac", ".ogg", ".wma")

# Formats lus nativement par Safari 9 (les autres passent par ffmpeg).
NATIVE_EXTENSIONS = (".mp3", ".m4a", ".aac", ".wav")

MIME_TYPES = {
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".wav": "audio/wav",
    ".flac": "audio/flac",
    ".ogg": "audio/ogg",
    ".wma": "audio/x-ms-wma",
}

IGNORED_DIRS = ("@eaDir", "#recycle", "@tmp")

COVER_NAMES = ("cover", "folder", "front", "album", "albumart", "albumartlarge")
IMAGE_EXTENSIONS = (".jpg", ".jpeg", ".png")

# Séparateurs d'artistes invités : "X feat. Y", "X ft Y", "X featuring Y".
FEAT_PATTERN = re.compile(r"\s*[\(\[]?\s*\b(feat\.?|ft\.?|featuring)\s+", re.IGNORECASE)


def track_id(relative_path):
    """Identifiant stable d'un titre, basé sur son chemin relatif."""
    normalized = relative_path.replace("\\", "/")
    return hashlib.sha1(normalized.encode("utf-8")).hexdigest()[:16]


def normalize_key(name):
    """
    Clé de comparaison d'un nom d'artiste ou d'album :
    minuscules, sans accents, '&'/'and'/'et' unifiés, article 'The' ignoré.
    """
    if not name:
        return ""

    text = unicodedata.normalize("NFKD", name)
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = text.lower().strip()

    # "Beatles, The" -> "the beatles"
    match = re.match(r"^(.*),\s*(the|les|le|la)$", text)
    if match:
        text = match.group(2) + " " + match.group(1)

    # "R.E.M." -> "rem"
    text = re.sub(r"\b(\w)\.", r"\1", text)

    text = re.sub(r"\s+(&|and|et|\+)\s+", " and ", text)
    text = re.sub(r"[^\w\s]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()

    if text.startswith("the "):
        text = text[4:]

    return text


def split_featuring(artist):
    """Sépare 'X feat. Y' en ('X', ['Y'])."""
    if not artist:
        return "", []

    parts = FEAT_PATTERN.split(artist, maxsplit=1)
    if len(parts) < 3:
        return artist.strip(), []

    main = parts[0].strip()
    guests = parts[2].strip().rstrip(")]").strip()
    guest_list = [g.strip() for g in re.split(r"\s*(?:,|&| and | et )\s*", guests) if g.strip()]
    return main, guest_list


def iter_audio_files(root):
    """Parcourt la bibliothèque et renvoie les chemins relatifs des fichiers audio."""
    for current, dirs, files in os.walk(root):
        dirs[:] = sorted(d for d in dirs if d not in IGNORED_DIRS and not d.startswith("."))

        for name in sorted(files):
            if name.startswith("."):
                continue

            if os.path.splitext(name)[1].lower() in AUDIO_EXTENSIONS:
                full_path = os.path.join(current, name)
                yield os.path.relpath(full_path, root).replace("\\", "/")


def find_folder_cover(folder):
    """Cherche une image de pochette (cover.jpg, folder.jpg...) dans un dossier."""
    try:
        names = os.listdir(folder)
    except OSError:
        return None

    images = [n for n in names if os.path.splitext(n)[1].lower() in IMAGE_EXTENSIONS]

    for image in images:
        if os.path.splitext(image)[0].lower() in COVER_NAMES:
            return os.path.join(folder, image)

    return os.path.join(folder, images[0]) if len(images) == 1 else None
