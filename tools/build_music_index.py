# -*- coding: utf-8 -*-
"""
Loft Music - construction de l'index music.db.

1. Scan de la bibliothèque et lecture des tags (incrémental : seuls les
   fichiers nouveaux ou modifiés sont relus).
2. Consolidation : artistes, albums et titres homogènes, en combinant les
   tags, les noms de dossiers et les noms de fichiers.
3. Écriture de music.db (base temporaire puis remplacement atomique, pour
   que PHP ne lise jamais une base à moitié construite).
4. Rapport de consolidation : ce qui a été déduit, ce qui reste douteux.

Utilisation sur le NAS :
    .venv/bin/python tools/build_music_index.py
    .venv/bin/python tools/build_music_index.py --root /volume1/music --full

Test hors NAS, à partir du JSON produit par music_diagnostic.py :
    python tools/build_music_index.py --from-json music-diagnostic.json --db music.db
"""

import argparse
import collections
import difflib
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from music_common import (  # noqa: E402
    DEFAULT_MUSIC_ROOT,
    NATIVE_EXTENSIONS,
    find_folder_cover,
    iter_audio_files,
    normalize_key,
    split_featuring,
    track_id,
)

DEFAULT_DB = "/volume1/loftstation/music.db"
DEFAULT_RULES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "music_rules.json")

UNKNOWN_ARTIST = "Artiste inconnu"
VARIOUS_ARTISTS = "Artistes divers"
SINGLES_ALBUM = "Titres isolés"

TAG_FIELDS = ("title", "artist", "albumartist", "album", "tracknumber", "discnumber", "date", "genre")

# Part minimale de titres d'un même artiste pour qu'il devienne l'artiste de l'album.
ALBUM_ARTIST_MAJORITY = 0.6

PLACEHOLDER_PATTERN = re.compile(
    r"^(|title|titre|album|artist|artiste|unknown.*|inconnu|untitled|no title|no artist|no album|sans titre|"
    r"various|(track|piste|audiotrack)\s*\d*)$",
    re.IGNORECASE,
)
DISC_FOLDER_PATTERN = re.compile(r"^(?:disc|disk|cd)[\s\-_.]*(\d{1,2})$", re.IGNORECASE)
DISC_IN_ALBUM_PATTERN = re.compile(r"\s*[\(\[\-]?\s*(?:disc|disk|cd)\s*(\d{1,2})\s*[\)\]]?\s*$", re.IGNORECASE)
YEAR_PATTERN = re.compile(r"\b(19[5-9]\d|20[0-4]\d)\b")
LEADING_NUMBER_PATTERN = re.compile(r"^(\d{1,3})(?:\s*[\.\-_)]\s*|\s+)(.+)$")
TITLE_NOISE_PATTERN = re.compile(
    r"\s*[\(\[][^\)\]]*\b(?:clip|officiel|official|audio|lyrics?|paroles|video|vidéo|kbps|remaster(?:ed)?|hq|hd)\b"
    r"[^\)\]]*[\)\]]|(?:\s+-)?\s+(?:paroles|lyrics?)$",
    re.IGNORECASE,
)
VARIOUS_KEYS = ("various", "various artist", "various artists", "va", "artistes divers", "compilation")
TRACK_WORD_PATTERN = re.compile(r"^(?:track|piste|audiotrack)\s*(\d{1,3})$", re.IGNORECASE)

# Bruit fréquent dans les noms de dossiers téléchargés.
FOLDER_NOISE_PATTERNS = [
    re.compile(r"\[[^\]]*\]"),                                  # [www.site.com], [mp3], [2008]
    re.compile(r"\((?:[^)]*_[^)]*|\d{1,2}|de|fr|en)\)", re.IGNORECASE),  # (Darkside_RG), (6), (de)
    re.compile(r"\(\s*full album\s*\)", re.IGNORECASE),
    re.compile(r"\bdiscography\b", re.IGNORECASE),
    re.compile(r"\balbum'?s\b", re.IGNORECASE),
    re.compile(r"\b(?:mp3|flac|320|vbr)\b", re.IGNORECASE),
    re.compile(r"-[A-Z0-9]{2,6}$"),                             # -FNT (groupe de diffusion)
    re.compile(r"\b\w*(?:Release|Inc)\b.*$"),
]


# ---------------------------------------------------------------------------
# Lecture des fichiers
# ---------------------------------------------------------------------------

def read_tags(full_path):
    """Lit les tags avec mutagen. Renvoie un dict, avec 'error' en cas d'échec."""
    import mutagen

    info = {field: "" for field in TAG_FIELDS}
    info.update({"duration": 0, "bitrate": 0, "embedded_cover": False, "error": None})

    try:
        audio = mutagen.File(full_path, easy=True)
    except Exception as exc:
        info["error"] = str(exc)
        return info

    if audio is None:
        info["error"] = "format non reconnu"
        return info

    tags = audio.tags or {}
    for field in TAG_FIELDS:
        try:
            value = tags.get(field)
        except Exception:
            value = None
        if isinstance(value, list):
            value = value[0] if value else ""
        info[field] = str(value).strip() if value else ""

    if audio.info is not None:
        info["duration"] = int(getattr(audio.info, "length", 0) or 0)
        info["bitrate"] = int(getattr(audio.info, "bitrate", 0) or 0)

    try:
        raw = mutagen.File(full_path)
        if getattr(raw, "pictures", None):
            info["embedded_cover"] = True
        elif raw is not None and raw.tags is not None:
            info["embedded_cover"] = any(k.startswith("APIC") or k == "covr" for k in raw.tags.keys())
    except Exception:
        pass

    return info


def load_previous_files(db_path):
    """Fichiers déjà indexés, pour ne relire que ceux qui ont changé."""
    if not os.path.isfile(db_path):
        return {}

    try:
        connection = sqlite3.connect(db_path)
        rows = connection.execute("SELECT path, size, mtime, tags FROM files").fetchall()
        connection.close()
    except sqlite3.Error:
        return {}

    return {row[0]: {"size": row[1], "mtime": row[2], "tags": json.loads(row[3])} for row in rows}


def scan_files(root, previous, limit):
    files = []
    reused = 0

    for relative_path in iter_audio_files(root):
        full_path = os.path.join(root, relative_path)
        try:
            stat = os.stat(full_path)
        except OSError:
            continue

        size, mtime = stat.st_size, int(stat.st_mtime)
        old = previous.get(relative_path)

        if old and old["size"] == size and old["mtime"] == mtime:
            tags = old["tags"]
            reused += 1
        else:
            tags = read_tags(full_path)

        files.append({"path": relative_path, "size": size, "mtime": mtime, "tags": tags})

        if len(files) % 500 == 0:
            print("  {} fichiers ({} déjà connus)...".format(len(files), reused))

        if limit and len(files) >= limit:
            break

    return files, reused


def files_from_json(json_path):
    """Charge les tags depuis le JSON du diagnostic (tests hors NAS)."""
    with open(json_path, encoding="utf-8") as handle:
        items = json.load(handle)

    files = []
    for item in items:
        tags = {field: item.get(field, "") or "" for field in TAG_FIELDS}
        tags.update({
            "duration": item.get("duration", 0),
            "bitrate": item.get("bitrate", 0),
            "embedded_cover": bool(item.get("embedded_cover")),
            "error": item.get("error"),
        })
        files.append({"path": item["path"], "size": 0, "mtime": 0, "tags": tags})

    return files


# ---------------------------------------------------------------------------
# Nettoyage des noms
# ---------------------------------------------------------------------------

def is_placeholder(value):
    return bool(PLACEHOLDER_PATTERN.match((value or "").strip()))


def tidy(text):
    text = (text or "").replace("\u2013", "-").replace("\u2014", "-")
    text = re.sub(r"\s+[_~:]\s+|\s*:\s+|(?<=[A-Z]):(?=\S)", " - ", text)
    text = text.replace("_", " ").replace("~", "-")
    text = re.sub(r"\s+", " ", text).strip(" .-")
    return text


def clean_title(title, artist):
    """Retire 'Artiste - ' en tête et le bruit des vidéos ('(Clip officiel)', '(128 kbps)'...)."""
    text = TITLE_NOISE_PATTERN.sub("", title)
    text = re.sub(r"\(\s*\)|\[\s*\]", "", text)
    text = re.sub(r"\.(wmv|avi|mp4|flv)$", "", text.strip(), flags=re.IGNORECASE)
    text = tidy(text)

    pair = split_artist_album(text) if " - " in text else None
    if pair and normalize_key(pair[0]) == normalize_key(artist):
        text = pair[1]

    return text.strip(' "') or title


def fix_case(text):
    """'SPEAK TO ME' -> 'Speak To Me'. Les noms en minuscules sont laissés : ils perdent face aux tags."""
    if len(text) > 3 and text.isupper():
        return " ".join(w.capitalize() if len(w) > 1 else w for w in text.lower().split(" "))
    return text


def clean_folder_name(name):
    """Retire le bruit d'un nom de dossier et extrait l'année. Renvoie (nom, année)."""
    year_match = YEAR_PATTERN.search(name)
    year = year_match.group(1) if year_match else ""

    text = name
    for pattern in FOLDER_NOISE_PATTERNS:
        text = pattern.sub(" ", text)

    # "1973 - The Dark Side of the Moon", "Album (2009)"
    text = re.sub(r"^\s*(19|20)\d\d\s*[-.]\s*", "", text)
    text = re.sub(r"[\(\[]\s*(19|20)\d\d\s*[\)\]]", " ", text)
    text = re.sub(r"\s-\s(19|20)\d\d\s-\s", " - ", text)
    text = re.sub(r"-(19|20)\d\d$", "", text.strip())

    return tidy(text), year


def split_artist_album(name):
    """'Daft Punk - Discovery' -> ('Daft Punk', 'Discovery'). Renvoie None sans séparateur."""
    for separator in (" - ", " -", "- ", "-"):
        if separator in name:
            left, right = name.split(separator, 1)
            left, right = tidy(left), tidy(right)
            if left and right and not left.isdigit():
                return left, right
    return None


def strip_disc_suffix(album):
    """'The Definitive Collection (Disc1)' -> ('The Definitive Collection', 1)."""
    match = DISC_IN_ALBUM_PATTERN.search(album)
    if match and match.start() > 0:
        return tidy(album[:match.start()]), int(match.group(1))
    return album, 0


def parse_number(value):
    """'7/12' -> 7."""
    match = re.match(r"^\s*(\d+)", value or "")
    return int(match.group(1)) if match else 0


def parse_filename(filename, known_names):
    """
    Déduit (numéro, artiste, titre) d'un nom de fichier.
    known_names : clés normalisées à retirer (artiste et album du dossier).
    """
    stem = tidy(os.path.splitext(filename)[0])
    number = 0
    artist = ""

    match = TRACK_WORD_PATTERN.match(stem)
    if match:
        return int(match.group(1)), "", "Piste " + match.group(1)

    match = LEADING_NUMBER_PATTERN.match(stem)
    if match:
        number, stem = int(match.group(1)), match.group(2).strip()

    parts = [tidy(p) for p in re.split(r"\s+-\s+|\s-|-\s", stem) if tidy(p)]
    if len(parts) == 1 and "-" in stem and not number:
        # "09-the_heavy-what_you_want" : séparateurs sans espaces.
        parts = [tidy(p) for p in stem.split("-") if tidy(p)]

    remaining = []
    for part in parts:
        number_match = re.match(r"^(\d{1,3})(?:\s*[\.\-_)]\s*|\s+)(.+)$", part)
        if number_match and not number:
            number, part = int(number_match.group(1)), number_match.group(2)
        elif re.match(r"^\d{1,3}$", part) and not number:
            number = int(part)
            continue

        if normalize_key(part) in known_names:
            artist = artist or part
            continue
        remaining.append(part)

    if not remaining:
        return number, artist, stem

    if len(remaining) >= 2 and not artist:
        return number, remaining[0], " - ".join(remaining[1:])

    title = " - ".join(remaining)
    match = TRACK_WORD_PATTERN.match(title)
    if match:
        title = "Piste " + match.group(1)

    return number, artist, title


# ---------------------------------------------------------------------------
# Consolidation
# ---------------------------------------------------------------------------

class Rules(object):
    def __init__(self, path):
        data = {}
        if path and os.path.isfile(path):
            with open(path, encoding="utf-8") as handle:
                data = json.load(handle)

        self.collections = set(normalize_key(c) for c in data.get("collections", []))
        self.playlist_roots = set(normalize_key(c) for c in data.get("playlist_roots", []))
        self.artist_aliases = {normalize_key(k): v for k, v in data.get("artist_aliases", {}).items()}
        self.album_aliases = {normalize_key(k): v for k, v in data.get("album_aliases", {}).items()}
        self.artist_display = {normalize_key(k): v for k, v in data.get("artist_display", {}).items()}

    def artist(self, name):
        alias = self.artist_aliases.get(normalize_key(name))
        return alias or name

    def album(self, name):
        alias = self.album_aliases.get(normalize_key(name))
        return alias or name


class NameVotes(object):
    """Choisit la graphie affichée d'un nom parmi toutes celles rencontrées."""

    def __init__(self):
        self.votes = collections.defaultdict(collections.Counter)

    def add(self, key, name, weight):
        if key and name:
            self.votes[key][name] += weight

    def best(self, key, fallback):
        names = self.votes.get(key)
        if not names:
            return fallback

        def score(item):
            name, count = item
            mixed_case = not name.islower() and not name.isupper()
            return (mixed_case, count)

        return max(names.items(), key=score)[0]


def describe_path(relative_path, rules):
    """
    Découpe un chemin en contexte : collection, dossier de playlist,
    dossiers significatifs (sans les dossiers de disque) et numéro de disque.
    """
    parts = relative_path.split("/")
    filename = parts[-1]
    folders = parts[:-1]

    context = {"collection": "", "playlist": "", "folders": [], "disc": 0, "filename": filename}

    if folders and normalize_key(folders[0]) in rules.playlist_roots and len(folders) >= 2:
        context["playlist"] = folders[1]
        folders = folders[2:]
    elif folders and normalize_key(folders[0]) in rules.collections:
        context["collection"] = folders[0]
        folders = folders[1:]

    meaningful = []
    for folder in folders:
        match = DISC_FOLDER_PATTERN.match(folder.strip())
        if match:
            context["disc"] = int(match.group(1))
        else:
            meaningful.append(folder)

    context["folders"] = meaningful
    return context


def guess_from_path(context, rules):
    """Artiste, album et année déduits des dossiers seuls."""
    folders = context["folders"]
    artist, album, year = "", "", ""

    if not folders:
        return artist, album, year

    if len(folders) == 1:
        name, year = clean_folder_name(folders[0])
        pair = split_artist_album(name)
        if pair:
            artist, album = pair
        else:
            # Un seul dossier sans séparateur : nom d'artiste ou de compilation.
            artist, album = name, name
        return rules.artist(artist), album, year

    artist, _ = clean_folder_name(folders[0])
    album, year = clean_folder_name(folders[-1])

    # "Radiohead/Radiohead - Unplugged" ou "Pink Floyd/1973 - The Dark Side of the Moon"
    pair = split_artist_album(album)
    if pair and normalize_key(rules.artist(pair[0])) == normalize_key(rules.artist(artist)):
        album = pair[1]

    if not album:
        album = artist

    return rules.artist(artist), album, year


def consolidate(files, rules):
    """Transforme la liste des fichiers en catalogue consolidé."""
    artist_names = NameVotes()
    album_names = NameVotes()
    notes = collections.Counter()

    # 1. Une fiche par titre, en combinant tags, dossiers et nom de fichier.
    entries = []
    for item in files:
        tags = item["tags"]
        context = describe_path(item["path"], rules)
        path_artist, path_album, path_year = guess_from_path(context, rules)

        known = set(k for k in (normalize_key(path_artist), normalize_key(path_album)) if k)
        tag_artist_main = ""
        if not is_placeholder(tags.get("artist")):
            tag_artist_main = split_featuring(tags["artist"])[0]
            known.add(normalize_key(rules.artist(tag_artist_main)))

        file_number, file_artist, file_title = parse_filename(context["filename"], known)

        # Artiste du titre : tag, sinon nom de fichier, sinon dossier.
        guests = []
        if tag_artist_main:
            artist, guests = split_featuring(tags["artist"])
            source = "tag"
        elif file_artist and context["folders"] == [] or (file_artist and not path_artist):
            artist, source = file_artist, "fichier"
        elif path_artist:
            artist, source = path_artist, "dossier"
        elif file_artist:
            artist, source = file_artist, "fichier"
        else:
            artist, source = UNKNOWN_ARTIST, "inconnu"
        notes["artiste:" + source] += 1

        # Titre : tag, sinon nom de fichier.
        title = tags.get("title", "")
        if is_placeholder(title):
            title = file_title
            notes["titre:fichier"] += 1
        else:
            notes["titre:tag"] += 1

        for guest in split_featuring(title)[1]:
            if guest not in guests:
                guests.append(guest)

        # Album : tag, sinon dossier, sinon "Titres isolés".
        album = tags.get("album", "")
        disc = context["disc"] or parse_number(tags.get("discnumber"))
        if is_placeholder(album):
            if context["folders"]:
                album = path_album
                notes["album:dossier"] += 1
            else:
                album = SINGLES_ALBUM
                notes["album:isolé"] += 1
        else:
            notes["album:tag"] += 1
        title = clean_title(tidy(title), artist)
        if normalize_key(album) and normalize_key(clean_title(tidy(album), artist)) == normalize_key(title):
            # Album identique au titre : extrait de vidéo ou single, rangé avec les titres isolés.
            album = SINGLES_ALBUM
            notes["album:isolé"] += 1
        album, disc_from_name = strip_disc_suffix(tidy(album))
        disc = disc or disc_from_name or 1

        year = (tags.get("date") or "")[:4]
        if not YEAR_PATTERN.match(year):
            year = path_year

        artist = rules.artist(tidy(artist)) or UNKNOWN_ARTIST
        album = rules.album(album) or SINGLES_ALBUM
        album_artist_tag = "" if is_placeholder(tags.get("albumartist")) else rules.artist(
            split_featuring(tags["albumartist"])[0])
        if normalize_key(album_artist_tag) in VARIOUS_KEYS:
            album_artist_tag = VARIOUS_ARTISTS

        weight = 1.0 if source == "tag" else 0.5
        artist_names.add(normalize_key(artist), artist, weight)
        if album_artist_tag:
            artist_names.add(normalize_key(album_artist_tag), album_artist_tag, 1.0)
        album_names.add(normalize_key(album), album, 1.0)

        entries.append({
            "id": track_id(item["path"]),
            "path": item["path"],
            "extension": os.path.splitext(item["path"])[1].lower(),
            "folder": os.path.dirname(item["path"]),
            "title": fix_case(title) or context["filename"],
            "artist": artist,
            "guests": [rules.artist(tidy(g)) for g in guests if tidy(g)],
            "album": album,
            "album_artist_tag": album_artist_tag,
            "disc": disc,
            "track_no": parse_number(tags.get("tracknumber")) or file_number,
            "year": year,
            "genre": "" if is_placeholder(tags.get("genre")) else tidy(tags.get("genre")),
            "duration": tags.get("duration") or 0,
            "bitrate": tags.get("bitrate") or 0,
            "embedded_cover": bool(tags.get("embedded_cover")),
            "playlist": context["playlist"],
            "error": tags.get("error"),
        })

    # 1 bis. "Radiohead - (2003) Hail To The Thief" en tag artiste : on garde l'artiste connu.
    artist_counts = collections.Counter(normalize_key(e["artist"]) for e in entries)
    for entry in entries:
        pair = split_artist_album(entry["artist"]) if " - " in entry["artist"] else None
        if pair and artist_counts[normalize_key(pair[0])] >= 3:
            entry["artist"] = pair[0]

    # 2. Albums : regroupement par dossier parent (hors disques) et titre d'album.
    groups = collections.defaultdict(list)
    for entry in entries:
        album_folder = entry["folder"]
        if DISC_FOLDER_PATTERN.match(os.path.basename(album_folder).strip()):
            album_folder = os.path.dirname(album_folder)
        entry["album_folder"] = album_folder

        if entry["album"] == SINGLES_ALBUM:
            group_key = ("isolés", normalize_key(entry["artist"]))
        else:
            group_key = (album_folder, normalize_key(entry["album"]))
        groups[group_key].append(entry)

    # Un titre seul dans son "album", au milieu d'un dossier qui en contient d'autres,
    # est un titre isolé (bonus live, single rangé en vrac...).
    albums_per_folder = collections.Counter(k[0] for k in groups if k[0] != "isolés")
    for group_key in list(groups):
        members = groups[group_key]
        if group_key[0] != "isolés" and len(members) == 1 and albums_per_folder[group_key[0]] > 1:
            entry = members[0]
            entry["album"] = SINGLES_ALBUM
            groups[("isolés", normalize_key(entry["artist"]))].append(entry)
            del groups[group_key]

    albums = {}
    for group_key, members in groups.items():
        if group_key[0] == "isolés":
            album_artist = members[0]["artist"]
        else:
            album_artist = decide_album_artist(members)
        album_title = album_names.best(normalize_key(members[0]["album"]), members[0]["album"])
        album_key = (normalize_key(album_artist), normalize_key(album_title))

        # Même artiste et même titre dans deux dossiers : un seul album.
        album = albums.get(album_key)
        if album is None:
            album = {
                "id": track_id("album:{}|{}".format(*album_key)),
                "key": "{}|{}".format(*album_key),
                "title": album_title,
                "artist": album_artist,
                "folders": set(),
                "tracks": [],
            }
            albums[album_key] = album

        album["folders"].add(group_key[0] if group_key[0] != "isolés" else "")
        album["tracks"].extend(members)

    # 3. Artistes : toutes les clés rencontrées (principaux, invités, artistes d'albums).
    artists = {}

    def artist_record(name):
        key = normalize_key(name) or normalize_key(UNKNOWN_ARTIST)
        if key not in artists:
            display = rules.artist_display.get(key) or artist_names.best(key, name)
            artists[key] = {"id": track_id("artist:" + key), "key": key, "name": display}
        return artists[key]

    for album in albums.values():
        album["artist_record"] = artist_record(album["artist"])
        for entry in album["tracks"]:
            entry["album_id"] = album["id"]
            entry["artist_record"] = artist_record(entry["artist"])
            entry["guest_records"] = [artist_record(g) for g in entry["guests"]]

    return entries, albums, artists, notes


def decide_album_artist(members):
    """Artiste de l'album : tag albumartist majoritaire, sinon artiste très majoritaire, sinon divers."""
    tagged = collections.Counter(normalize_key(m["album_artist_tag"]) for m in members if m["album_artist_tag"])
    if tagged:
        key = tagged.most_common(1)[0][0]
        return next(m["album_artist_tag"] for m in members if normalize_key(m["album_artist_tag"]) == key)

    counts = collections.Counter(normalize_key(m["artist"]) for m in members)
    key, count = counts.most_common(1)[0]
    if count >= ALBUM_ARTIST_MAJORITY * len(members):
        return next(m["artist"] for m in members if normalize_key(m["artist"]) == key)

    return VARIOUS_ARTISTS


# ---------------------------------------------------------------------------
# Écriture de la base
# ---------------------------------------------------------------------------

SCHEMA = """
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE files (
    path TEXT PRIMARY KEY, size INTEGER, mtime INTEGER, tags TEXT
);

CREATE TABLE artists (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, sort_name TEXT, key TEXT UNIQUE,
    album_count INTEGER DEFAULT 0, track_count INTEGER DEFAULT 0, cover_album_id TEXT
);

CREATE TABLE albums (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, key TEXT UNIQUE, artist_id TEXT,
    year TEXT, track_count INTEGER, disc_count INTEGER, duration INTEGER,
    is_compilation INTEGER DEFAULT 0, is_singles INTEGER DEFAULT 0,
    folder TEXT, cover_source TEXT, added INTEGER
);
CREATE INDEX albums_artist ON albums(artist_id);
CREATE INDEX albums_added ON albums(added);

CREATE TABLE tracks (
    id TEXT PRIMARY KEY, path TEXT UNIQUE, extension TEXT, title TEXT NOT NULL,
    album_id TEXT, artist_id TEXT, disc INTEGER, track_no INTEGER,
    duration INTEGER, bitrate INTEGER, year TEXT, genre TEXT, folder TEXT,
    native INTEGER, readable INTEGER, mtime INTEGER
);
CREATE INDEX tracks_album ON tracks(album_id, disc, track_no);
CREATE INDEX tracks_artist ON tracks(artist_id);
CREATE INDEX tracks_folder ON tracks(folder);
CREATE INDEX tracks_genre ON tracks(genre);

CREATE TABLE track_artists (
    track_id TEXT, artist_id TEXT, role TEXT, PRIMARY KEY (track_id, artist_id)
);
CREATE INDEX track_artists_artist ON track_artists(artist_id, role);

CREATE TABLE folders (
    path TEXT PRIMARY KEY, parent TEXT, name TEXT, track_count INTEGER
);
CREATE INDEX folders_parent ON folders(parent);

CREATE TABLE folder_playlists (
    id TEXT PRIMARY KEY, name TEXT, path TEXT, track_count INTEGER
);
CREATE TABLE folder_playlist_tracks (
    playlist_id TEXT, position INTEGER, track_id TEXT, PRIMARY KEY (playlist_id, position)
);
"""


def has_fts5(connection):
    try:
        connection.execute("CREATE VIRTUAL TABLE temp.fts_probe USING fts5(x)")
        connection.execute("DROP TABLE temp.fts_probe")
        return True
    except sqlite3.Error:
        return False


def cover_source(root, album):
    """Source de pochette : fichier image du dossier, sinon image intégrée d'un titre."""
    if root:
        for folder in sorted(album["folders"]):
            if not folder:
                continue
            image = find_folder_cover(os.path.join(root, folder))
            if image:
                return "file:" + os.path.relpath(image, root).replace("\\", "/")

    for entry in album["tracks"]:
        if entry["embedded_cover"]:
            return "embedded:" + entry["path"]

    return ""


def sort_name(name):
    return re.sub(r"^(the|les|le|la|l')\s*", "", normalize_key(name))


def write_database(db_path, root, files, entries, albums, artists):
    """
    Construit la base dans un dossier temporaire local, puis la copie à sa place.
    SQLite écrit mal sur un partage réseau (lancement depuis Windows), et une
    erreur de copie ne fait pas perdre le scan : la base locale est conservée.
    """
    work_dir = tempfile.mkdtemp(prefix="loft-music-")
    temporary = os.path.join(work_dir, "music.db")

    connection = sqlite3.connect(temporary)
    connection.executescript(SCHEMA)
    fts = has_fts5(connection)

    if fts:
        connection.execute(
            "CREATE VIRTUAL TABLE search USING fts5(kind UNINDEXED, ref_id UNINDEXED, text, "
            "tokenize = 'unicode61 remove_diacritics 2')")
    else:
        connection.execute("CREATE TABLE search (kind TEXT, ref_id TEXT, text TEXT)")
        connection.execute("CREATE INDEX search_text ON search(text)")

    now = int(time.time())
    mtimes = {f["path"]: f["mtime"] for f in files}

    connection.executemany(
        "INSERT INTO files VALUES (?, ?, ?, ?)",
        [(f["path"], f["size"], f["mtime"], json.dumps(f["tags"], ensure_ascii=False)) for f in files])

    album_counts = collections.Counter()
    track_counts = collections.Counter()
    newest_album = {}

    for album in albums.values():
        tracks = album["tracks"]
        artist = album["artist_record"]
        is_singles = album["title"] == SINGLES_ALBUM
        years = collections.Counter(t["year"] for t in tracks if t["year"])
        added = max(mtimes.get(t["path"], 0) for t in tracks) or now
        year = years.most_common(1)[0][0] if years else ""

        album_counts[artist["key"]] += 1
        if year >= newest_album.get(artist["key"], ("", ""))[0]:
            newest_album[artist["key"]] = (year, album["id"])

        connection.execute(
            "INSERT INTO albums VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (album["id"], album["title"], album["key"], artist["id"], year, len(tracks),
             max(t["disc"] for t in tracks), sum(t["duration"] for t in tracks),
             1 if album["artist"] == VARIOUS_ARTISTS else 0, 1 if is_singles else 0,
             sorted(album["folders"])[0], cover_source(root, album), added))

        connection.execute("INSERT INTO search VALUES ('album', ?, ?)",
                           (album["id"], album["title"] + " " + artist["name"]))

    for entry in entries:
        artist = entry["artist_record"]
        track_counts[artist["key"]] += 1
        connection.execute(
            "INSERT INTO tracks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (entry["id"], entry["path"], entry["extension"], entry["title"], entry["album_id"],
             artist["id"], entry["disc"], entry["track_no"], entry["duration"], entry["bitrate"],
             entry["year"], entry["genre"], entry["folder"],
             1 if entry["extension"] in NATIVE_EXTENSIONS else 0,
             0 if entry["error"] else 1, mtimes.get(entry["path"], 0)))

        connection.execute("INSERT OR IGNORE INTO track_artists VALUES (?, ?, 'main')", (entry["id"], artist["id"]))
        for guest in entry["guest_records"]:
            track_counts[guest["key"]] += 1
            connection.execute("INSERT OR IGNORE INTO track_artists VALUES (?, ?, 'guest')",
                               (entry["id"], guest["id"]))

        connection.execute("INSERT INTO search VALUES ('track', ?, ?)",
                           (entry["id"], " ".join([entry["title"], artist["name"]] +
                                                  [g["name"] for g in entry["guest_records"]])))

    for artist in artists.values():
        connection.execute(
            "INSERT INTO artists VALUES (?, ?, ?, ?, ?, ?, ?)",
            (artist["id"], artist["name"], sort_name(artist["name"]), artist["key"],
             album_counts[artist["key"]], track_counts[artist["key"]],
             newest_album.get(artist["key"], ("", None))[1]))
        connection.execute("INSERT INTO search VALUES ('artist', ?, ?)", (artist["id"], artist["name"]))

    write_folders(connection, entries)
    write_folder_playlists(connection, entries)

    connection.executemany("INSERT INTO meta VALUES (?, ?)", [
        ("built_at", str(now)),
        ("root", root or ""),
        ("fts5", "1" if fts else "0"),
        ("schema_version", "1"),
    ])

    connection.commit()
    connection.close()

    try:
        staging = db_path + ".building"
        shutil.copyfile(temporary, staging)
        os.replace(staging, db_path)
    except OSError as exc:
        print("")
        print("Impossible d'écrire {} ({})".format(db_path, exc))
        print("La base construite est conservée ici : " + temporary)
        print("Copie-la à la main à la place de music.db.")
        sys.exit(1)

    shutil.rmtree(work_dir, ignore_errors=True)
    return fts


def write_folders(connection, entries):
    counts = collections.Counter()
    for entry in entries:
        folder = entry["folder"]
        while True:
            counts[folder] += 1
            if not folder:
                break
            folder = os.path.dirname(folder)

    for path, count in counts.items():
        if not path:
            continue
        connection.execute("INSERT INTO folders VALUES (?, ?, ?, ?)",
                           (path, os.path.dirname(path), os.path.basename(path), count))


def write_folder_playlists(connection, entries):
    """Les sous-dossiers des racines de playlists (ex. playlists/Stan) deviennent des playlists."""
    playlists = collections.defaultdict(list)
    for entry in entries:
        if entry["playlist"]:
            playlists[entry["playlist"]].append(entry)

    for name, members in playlists.items():
        playlist_id = track_id("folder-playlist:" + normalize_key(name))
        prefix = members[0]["path"].split("/")[0] + "/" + name
        connection.execute("INSERT INTO folder_playlists VALUES (?, ?, ?, ?)",
                           (playlist_id, name, prefix, len(members)))
        for position, entry in enumerate(sorted(members, key=lambda e: e["path"].lower())):
            connection.execute("INSERT INTO folder_playlist_tracks VALUES (?, ?, ?)",
                               (playlist_id, position, entry["id"]))


# ---------------------------------------------------------------------------
# Rapport
# ---------------------------------------------------------------------------

def build_report(entries, albums, artists, notes, elapsed, reused, fts):
    lines = []
    add = lines.append
    total = len(entries)

    def share(name):
        return "{:6d}  ({:4.1f} %)".format(notes[name], 100.0 * notes[name] / total if total else 0)

    add("Loft Music - rapport de consolidation")
    add("Date : " + time.strftime("%Y-%m-%d %H:%M"))
    add("Durée : {:.0f} s, fichiers déjà connus : {}, recherche FTS5 : {}".format(
        elapsed, reused, "oui" if fts else "non"))
    add("")
    add("== Catalogue ==")
    add("  Titres   : {}".format(total))
    add("  Albums   : {}  (dont {} compilations, {} groupes de titres isolés)".format(
        len(albums),
        sum(1 for a in albums.values() if a["artist"] == VARIOUS_ARTISTS),
        sum(1 for a in albums.values() if a["title"] == SINGLES_ALBUM)))
    add("  Artistes : {}".format(len(artists)))
    add("")
    add("== Origine des informations ==")
    for name, label in (("artiste:tag", "artiste lu dans les tags"),
                        ("artiste:dossier", "artiste déduit du dossier"),
                        ("artiste:fichier", "artiste déduit du nom de fichier"),
                        ("artiste:inconnu", "artiste inconnu"),
                        ("titre:tag", "titre lu dans les tags"),
                        ("titre:fichier", "titre déduit du nom de fichier"),
                        ("album:tag", "album lu dans les tags"),
                        ("album:dossier", "album déduit du dossier"),
                        ("album:isolé", "titre isolé (sans album)")):
        add("  {:34} {}".format(label, share(name)))
    add("")

    # Noms d'artistes proches : candidats pour music_rules.json.
    keys = sorted(artists)
    suspects = []
    for index, key in enumerate(keys):
        for other in keys[index + 1:]:
            if abs(len(key) - len(other)) > 3 or key[:1] != other[:1]:
                continue
            if re.sub(r"\d", "", key) == re.sub(r"\d", "", other):
                continue
            ratio = difflib.SequenceMatcher(None, key, other).ratio()
            if ratio >= 0.85:
                suspects.append((ratio, artists[key]["name"], artists[other]["name"]))

    add("== Artistes aux noms proches (à fusionner via music_rules.json si besoin) : {} ==".format(len(suspects)))
    for ratio, first, second in sorted(suspects, reverse=True)[:40]:
        add("  {:3.0f} %  {}  <->  {}".format(ratio * 100, first, second))
    add("")

    compilations = [a for a in albums.values() if a["artist"] == VARIOUS_ARTISTS]
    add("== Compilations (Artistes divers) ==")
    for album in sorted(compilations, key=lambda a: a["title"].lower()):
        add("  {}  ({} titres, {})".format(album["title"], len(album["tracks"]), ", ".join(sorted(album["folders"]))))
    add("")

    single_track_albums = [a for a in albums.values() if len(a["tracks"]) == 1 and a["title"] != SINGLES_ALBUM]
    add("== Albums d'un seul titre : {} (souvent des tags d'album incohérents) ==".format(len(single_track_albums)))
    for album in sorted(single_track_albums, key=lambda a: a["artist"].lower())[:40]:
        add("  {} - {}   [{}]".format(album["artist"], album["title"], album["tracks"][0]["path"]))
    add("")

    unknown = [e for e in entries if e["artist"] == UNKNOWN_ARTIST]
    add("== Titres sans artiste identifiable : {} ==".format(len(unknown)))
    for entry in unknown[:30]:
        add("  " + entry["path"])
    add("")

    add("== Aperçu par artiste (20 plus gros) ==")
    by_artist = collections.defaultdict(list)
    for album in albums.values():
        by_artist[album["artist_record"]["name"]].append(album)
    biggest = sorted(by_artist.items(), key=lambda kv: -sum(len(a["tracks"]) for a in kv[1]))[:20]
    for name, artist_albums in biggest:
        add("  {}".format(name))
        for album in sorted(artist_albums, key=lambda a: a["title"].lower()):
            add("      {}  ({} titres)".format(album["title"], len(album["tracks"])))
    add("")

    return "\n".join(lines)


def main():
    # Affichage immédiat même quand la sortie est redirigée vers un fichier (nohup).
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(line_buffering=True)

    parser = argparse.ArgumentParser(description="Construction de l'index Loft Music")
    parser.add_argument("--root", default=DEFAULT_MUSIC_ROOT, help="racine de la bibliothèque")
    parser.add_argument("--db", default=DEFAULT_DB, help="base SQLite à produire")
    parser.add_argument("--rules", default=DEFAULT_RULES, help="fichier de règles (alias...)")
    parser.add_argument("--full", action="store_true", help="relire tous les fichiers")
    parser.add_argument("--limit", type=int, default=0, help="nombre maximum de fichiers")
    parser.add_argument("--from-json", help="tags issus de music_diagnostic.py (test hors NAS)")
    args = parser.parse_args()

    db_dir = os.path.dirname(os.path.abspath(args.db))
    if not os.path.isdir(db_dir):
        print("Dossier de la base introuvable : " + db_dir)
        print("Depuis Windows, ajouter par exemple : --db \\\\192.168.1.54\\loftstation\\music.db")
        sys.exit(1)

    # Vérifie le droit d'écriture avant le scan, qui peut durer plusieurs minutes.
    probe = os.path.join(db_dir, ".loft-music-write-test")
    try:
        with open(probe, "w") as handle:
            handle.write("ok")
        os.remove(probe)
    except OSError as exc:
        print("Pas de droit d'écriture dans {} ({})".format(db_dir, exc))
        sys.exit(1)

    started = time.time()
    rules = Rules(args.rules)
    reused = 0

    if args.from_json:
        files = files_from_json(args.from_json)
        root = ""
    else:
        if not os.path.isdir(args.root):
            print("Bibliothèque introuvable ou illisible : " + args.root)
            sys.exit(1)
        previous = {} if args.full else load_previous_files(args.db)
        files, reused = scan_files(args.root, previous, args.limit)
        root = args.root

    print("Consolidation de {} fichiers...".format(len(files)))
    entries, albums, artists, notes = consolidate(files, rules)

    fts = write_database(args.db, root, files, entries, albums, artists)
    report = build_report(entries, albums, artists, notes, time.time() - started, reused, fts)

    report_path = os.path.splitext(args.db)[0] + "-report.txt"
    with open(report_path, "w", encoding="utf-8") as handle:
        handle.write(report)

    print(report)
    print("Base : " + args.db)
    print("Rapport : " + report_path)


if __name__ == "__main__":
    main()
