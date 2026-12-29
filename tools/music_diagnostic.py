# -*- coding: utf-8 -*-
"""
Loft Music - diagnostic de la bibliothèque musicale.

Parcourt la bibliothèque, lit les tags et produit un rapport sur leur qualité.
Le rapport sert à calibrer les règles de consolidation de l'indexeur.

Utilisation sur le NAS :
    .venv/bin/python tools/music_diagnostic.py
    .venv/bin/python tools/music_diagnostic.py --root /volume1/music --limit 500

Dépendance : mutagen (pip install mutagen).
"""

import argparse
import collections
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from music_common import (  # noqa: E402
    DEFAULT_MUSIC_ROOT,
    find_folder_cover,
    iter_audio_files,
    normalize_key,
    split_featuring,
)

try:
    import mutagen
    from mutagen.easyid3 import EasyID3  # noqa: F401  (active les clés "easy" ID3)
except ImportError:
    print("mutagen est requis : .venv/bin/pip install mutagen")
    sys.exit(1)

DEFAULT_OUTPUT = "/volume1/loftstation/music-diagnostic"

TAG_FIELDS = ("title", "artist", "albumartist", "album", "tracknumber", "date", "genre")


def first_tag(tags, name):
    if not tags or name not in tags:
        return ""

    value = tags[name]
    if isinstance(value, list):
        value = value[0] if value else ""

    return str(value).strip()


def has_embedded_cover(path):
    try:
        audio = mutagen.File(path)
    except Exception:
        return False

    if audio is None:
        return False

    if getattr(audio, "pictures", None):
        return True

    tags = getattr(audio, "tags", None)
    if tags is None:
        return False

    try:
        return any(key.startswith("APIC") or key == "covr" for key in tags.keys())
    except Exception:
        return False


def read_track(root, relative_path):
    full_path = os.path.join(root, relative_path)
    info = {"path": relative_path, "error": None, "duration": 0, "bitrate": 0}

    for field in TAG_FIELDS:
        info[field] = ""

    try:
        audio = mutagen.File(full_path, easy=True)
    except Exception as exc:
        info["error"] = str(exc)
        return info

    if audio is None:
        info["error"] = "format non reconnu"
        return info

    for field in TAG_FIELDS:
        info[field] = first_tag(audio.tags, field)

    if audio.info is not None:
        info["duration"] = int(getattr(audio.info, "length", 0) or 0)
        info["bitrate"] = int(getattr(audio.info, "bitrate", 0) or 0)

    info["embedded_cover"] = has_embedded_cover(full_path)
    return info


def percent(count, total):
    return "{:5.1f} %".format(100.0 * count / total) if total else "  -  "


def build_report(root, tracks, files_by_ext, size_by_ext, elapsed):
    total = len(tracks)
    lines = []
    add = lines.append

    add("Loft Music - diagnostic de la bibliothèque")
    add("Racine : " + root)
    add("Date   : " + time.strftime("%Y-%m-%d %H:%M"))
    add("Durée du scan : {:.0f} s".format(elapsed))
    add("")

    add("== Fichiers par format ==")
    for ext, count in files_by_ext.most_common():
        add("  {:6} {:7d} fichiers  {:8.1f} Go".format(ext, count, size_by_ext[ext] / 1e9))
    add("")

    errors = [t for t in tracks if t["error"]]
    readable = [t for t in tracks if not t["error"]]

    add("== Lecture des tags ==")
    add("  Fichiers lus          : {}".format(len(readable)))
    add("  Fichiers illisibles   : {}".format(len(errors)))
    add("")

    add("== Tags manquants (sur les fichiers lus) ==")
    for field in TAG_FIELDS:
        missing = sum(1 for t in readable if not t[field])
        add("  {:12} {:7d}  {}".format(field, missing, percent(missing, len(readable))))

    no_cover = [t for t in readable if not t.get("embedded_cover")]
    add("  {:12} {:7d}  {}".format("pochette", len(no_cover), percent(len(no_cover), len(readable))))
    add("")

    # Profondeur des chemins : aide à déduire Artiste/Album/Titre depuis le chemin.
    depth = collections.Counter(t["path"].count("/") for t in tracks)
    add("== Profondeur des dossiers (0 = fichier à la racine) ==")
    for level in sorted(depth):
        add("  niveau {:2d} : {:7d} fichiers".format(level, depth[level]))
    add("")

    # Pochettes : intégrées ou présentes dans le dossier.
    folders = collections.defaultdict(list)
    for t in readable:
        folders[os.path.dirname(t["path"])].append(t)

    folders_without_cover = []
    for folder, folder_tracks in folders.items():
        if any(t.get("embedded_cover") for t in folder_tracks):
            continue
        if find_folder_cover(os.path.join(root, folder)):
            continue
        folders_without_cover.append(folder)

    add("== Dossiers ==")
    add("  Dossiers contenant de la musique : {}".format(len(folders)))
    add("  Dossiers sans aucune pochette    : {}".format(len(folders_without_cover)))
    add("")

    # Dossiers mélangeant plusieurs artistes sans 'albumartist' : compilations probables.
    compilations = []
    for folder, folder_tracks in folders.items():
        artists = set(normalize_key(split_featuring(t["artist"])[0]) for t in folder_tracks if t["artist"])
        album_artists = set(t["albumartist"] for t in folder_tracks if t["albumartist"])
        if len(artists) > 1 and not album_artists:
            compilations.append((folder, len(artists)))

    add("== Compilations probables (plusieurs artistes, sans albumartist) : {} ==".format(len(compilations)))
    for folder, count in sorted(compilations, key=lambda c: -c[1])[:20]:
        add("  {:3d} artistes  {}".format(count, folder))
    add("")

    # Variantes d'écriture d'un même artiste, fusionnées par la clé normalisée.
    spellings = collections.defaultdict(collections.Counter)
    featuring_count = 0
    for t in readable:
        for raw in (t["artist"], t["albumartist"]):
            if not raw:
                continue
            main, guests = split_featuring(raw)
            if guests:
                featuring_count += 1
            spellings[normalize_key(main)][main] += 1

    variants = [(key, names) for key, names in spellings.items() if key and len(names) > 1]
    add("== Artistes ==")
    add("  Artistes distincts (après normalisation) : {}".format(len([k for k in spellings if k])))
    add("  Tags avec artistes invités (feat.)        : {}".format(featuring_count))
    add("  Artistes écrits de plusieurs façons       : {}".format(len(variants)))
    for key, names in sorted(variants, key=lambda v: -sum(v[1].values()))[:30]:
        add("    " + "  |  ".join("{} ({})".format(n, c) for n, c in names.most_common()))
    add("")

    # Albums éclatés : même titre normalisé mais artistes d'album différents.
    album_owners = collections.defaultdict(set)
    for t in readable:
        if t["album"]:
            owner = t["albumartist"] or t["artist"]
            album_owners[normalize_key(t["album"])].add(normalize_key(split_featuring(owner)[0]))

    split_albums = [(k, o) for k, o in album_owners.items() if k and len(o) > 1]
    add("== Albums ==")
    add("  Albums distincts (titre normalisé)              : {}".format(len([k for k in album_owners if k])))
    add("  Albums répartis sur plusieurs artistes          : {}".format(len(split_albums)))
    for key, owners in sorted(split_albums, key=lambda a: -len(a[1]))[:20]:
        add("    {}  ({} artistes)".format(key, len(owners)))
    add("")

    if errors:
        add("== Exemples de fichiers illisibles ==")
        for t in errors[:20]:
            add("  {}  ->  {}".format(t["path"], t["error"]))
        add("")

    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description="Diagnostic de la bibliothèque Loft Music")
    parser.add_argument("--root", default=DEFAULT_MUSIC_ROOT, help="racine de la bibliothèque")
    parser.add_argument("--output", default=DEFAULT_OUTPUT, help="préfixe des fichiers de rapport")
    parser.add_argument("--limit", type=int, default=0, help="nombre maximum de fichiers (0 = tous)")
    args = parser.parse_args()

    if not os.path.isdir(args.root):
        print("Dossier introuvable ou illisible : " + args.root)
        sys.exit(1)

    started = time.time()
    tracks = []
    files_by_ext = collections.Counter()
    size_by_ext = collections.Counter()

    for relative_path in iter_audio_files(args.root):
        full_path = os.path.join(args.root, relative_path)
        ext = os.path.splitext(relative_path)[1].lower()
        files_by_ext[ext] += 1

        try:
            size_by_ext[ext] += os.path.getsize(full_path)
        except OSError:
            pass

        tracks.append(read_track(args.root, relative_path))

        if len(tracks) % 500 == 0:
            print("  {} fichiers lus...".format(len(tracks)))

        if args.limit and len(tracks) >= args.limit:
            break

    report = build_report(args.root, tracks, files_by_ext, size_by_ext, time.time() - started)
    print("")
    print(report)

    output_dir = os.path.dirname(args.output)
    if output_dir and os.path.isdir(output_dir):
        with open(args.output + ".txt", "w", encoding="utf-8") as handle:
            handle.write(report)
        with open(args.output + ".json", "w", encoding="utf-8") as handle:
            json.dump(tracks, handle, ensure_ascii=False, indent=1)
        print("")
        print("Rapport enregistré : {0}.txt et {0}.json".format(args.output))
    else:
        print("")
        print("Dossier de sortie absent, rapport non enregistré : " + output_dir)


if __name__ == "__main__":
    main()
