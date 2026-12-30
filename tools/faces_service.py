# -*- coding: utf-8 -*-
"""
Loft Station - Faces Service.

Petit service local qui arrête ou relance la reconnaissance des visages de
Synology Photos (synofoto-face-extraction), trop gourmande pour le NAS.

Il reprend exactement les deux tâches DSM déjà utilisées à la main :

    Arrêter : chmod a-x synofoto-face-extraction, puis kill -9 des processus
    Relancer : chmod a+x synofoto-face-extraction, puis synopkg restart SynologyPhotos

Ces commandes demandent root, alors que PHP tourne sous le compte http.
Le service tourne donc sous root (tâche DSM déclenchée au démarrage),
n'écoute que sur 127.0.0.1 et n'accepte que trois actions fixes :
aucune commande, aucun chemin ni argument ne vient de la requête.

Endpoints :
    GET  /health
    GET  /status    état : running | idle | stopped | restarting
    POST /stop      arrête la reconnaissance des visages
    POST /start     autorise et relance (redémarre Synology Photos, ~1 min)

Bibliothèque standard uniquement (python3 du système DSM).

Utilisation sur le NAS (tâche déclenchée au démarrage, utilisateur root) :
    python3 /volume1/web/ipad/tools/faces_service.py
"""

import argparse
import json
import os
import signal
import stat
import subprocess
import sys
import threading
import time

from http.server import BaseHTTPRequestHandler, HTTPServer

try:
    from http.server import ThreadingHTTPServer
except ImportError:  # Python < 3.7
    from socketserver import ThreadingMixIn

    class ThreadingHTTPServer(ThreadingMixIn, HTTPServer):
        daemon_threads = True

SERVICE_NAME = "Loft Station Faces Service"
DEFAULT_PORT = 8768
DEFAULT_BINARY = "/var/packages/SynologyPhotos/target/usr/sbin/synofoto-face-extraction"
PROCESS_NAME = "synofoto-face-extraction"
PACKAGE_NAME = "SynologyPhotos"
SYNOPKG_CANDIDATES = ("/usr/syno/bin/synopkg", "/usr/syno/sbin/synopkg", "synopkg")
RESTART_TIMEOUT = 600
EXEC_BITS = stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH


def log(message):
    sys.stdout.write(time.strftime("%Y-%m-%d %H:%M:%S") + " " + message + "\n")
    sys.stdout.flush()


def find_synopkg():
    for candidate in SYNOPKG_CANDIDATES:
        if os.path.isabs(candidate):
            if os.path.isfile(candidate):
                return candidate
        else:
            return candidate
    return "synopkg"


class FaceExtraction(object):
    """État et actions sur synofoto-face-extraction."""

    def __init__(self, binary, synopkg):
        self.binary = binary
        self.synopkg = synopkg
        self.lock = threading.Lock()
        self.restarting = False
        self.last_action = None
        self.last_error = None

    # --- lecture de l'état ---

    def find_pids(self):
        pids = []
        own = os.getpid()
        try:
            entries = os.listdir("/proc")
        except OSError:
            return pids
        for entry in entries:
            if not entry.isdigit():
                continue
            pid = int(entry)
            if pid == own:
                continue
            try:
                with open("/proc/" + entry + "/cmdline", "rb") as handle:
                    cmdline = handle.read()
            except (IOError, OSError):
                continue
            if not cmdline:
                continue
            program = cmdline.split(b"\0")[0].decode("utf-8", "replace")
            if os.path.basename(program) == PROCESS_NAME:
                pids.append(pid)
        return pids

    def is_enabled(self):
        try:
            mode = os.stat(self.binary).st_mode
        except OSError:
            return None
        return bool(mode & EXEC_BITS)

    def status(self):
        enabled = self.is_enabled()
        pids = self.find_pids()
        if self.restarting:
            state = "restarting"
        elif enabled is None:
            state = "missing"
        elif not enabled:
            state = "stopped"
        elif pids:
            state = "running"
        else:
            state = "idle"
        return {
            "state": state,
            "enabled": enabled,
            "processes": len(pids),
            "lastAction": self.last_action,
            "lastError": self.last_error,
        }

    # --- actions ---

    def set_executable(self, executable):
        mode = stat.S_IMODE(os.stat(self.binary).st_mode)
        if executable:
            new_mode = mode | EXEC_BITS
        else:
            new_mode = mode & ~EXEC_BITS
        if new_mode != mode:
            os.chmod(self.binary, new_mode)

    def stop(self):
        with self.lock:
            if self.restarting:
                return False, "Synology Photos est en cours de redémarrage."
            self.set_executable(False)
            killed = 0
            for pid in self.find_pids():
                try:
                    os.kill(pid, signal.SIGKILL)
                    killed += 1
                except OSError:
                    pass
            self.last_action = {"action": "stop", "at": int(time.time()), "killed": killed}
            self.last_error = None
            log("Reconnaissance des visages arrêtée (%d processus tués)." % killed)
            return True, None

    def start(self):
        with self.lock:
            if self.restarting:
                return False, "Synology Photos est déjà en cours de redémarrage."
            self.set_executable(True)
            self.restarting = True
            self.last_action = {"action": "start", "at": int(time.time())}
            self.last_error = None
        worker = threading.Thread(target=self._restart_package)
        worker.daemon = True
        worker.start()
        return True, None

    def _restart_package(self):
        log("Redémarrage de " + PACKAGE_NAME + "...")
        try:
            result = subprocess.run(
                [self.synopkg, "restart", PACKAGE_NAME],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                timeout=RESTART_TIMEOUT,
            )
            output = result.stdout.decode("utf-8", "replace").strip()
            if result.returncode != 0:
                self.last_error = "synopkg a échoué (code %d) : %s" % (result.returncode, output[-300:])
                log(self.last_error)
            else:
                log(PACKAGE_NAME + " redémarré.")
        except Exception as error:  # noqa: BLE001
            self.last_error = "Redémarrage impossible : %s" % error
            log(self.last_error)
        finally:
            self.restarting = False


class Handler(BaseHTTPRequestHandler):
    server_version = "LoftFaces/1.0"
    faces = None

    def log_message(self, format, *args):  # noqa: A002
        return

    def send_json(self, payload, status=200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/health":
            self.send_json({"success": True, "service": SERVICE_NAME})
        elif path == "/status":
            self.send_json({"success": True, "data": self.faces.status()})
        else:
            self.send_json({"success": False, "error": "Not found"}, 404)

    def do_POST(self):
        path = self.path.split("?")[0]
        if path == "/stop":
            action = self.faces.stop
        elif path == "/start":
            action = self.faces.start
        else:
            self.send_json({"success": False, "error": "Not found"}, 404)
            return
        try:
            ok, message = action()
        except OSError as error:
            log("Erreur : %s" % error)
            self.send_json({"success": False, "error": str(error)}, 500)
            return
        if not ok:
            self.send_json({"success": False, "error": message, "data": self.faces.status()}, 409)
            return
        self.send_json({"success": True, "data": self.faces.status()})


def main():
    parser = argparse.ArgumentParser(description=SERVICE_NAME)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--binary", default=DEFAULT_BINARY,
                        help="chemin de synofoto-face-extraction (tests uniquement)")
    parser.add_argument("--synopkg", default=None,
                        help="chemin de synopkg (tests uniquement)")
    args = parser.parse_args()

    Handler.faces = FaceExtraction(args.binary, args.synopkg or find_synopkg())
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    log("%s sur 127.0.0.1:%d (%s)" % (SERVICE_NAME, args.port, args.binary))
    if os.geteuid() != 0:
        log("Attention : le service ne tourne pas sous root, les actions échoueront.")
    server.serve_forever()


if __name__ == "__main__":
    main()
