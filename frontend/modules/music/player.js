(function (global, document) {
    "use strict";

    var audio;
    var queue = [];
    var currentIndex = -1;
    var initialized = false;
    var isSeeking = false;
    var bar;
    var floatingButton;
    var currentTitle;
    var currentLabel;
    var progress;
    var timeElement;
    var playButton;
    var dailyTrack = false;
    var statusMessage = "";
    var statusIsError = false;

    function escapeHtml(value) {
        if (global.LoftUtils && global.LoftUtils.escapeHtml) {
            return global.LoftUtils.escapeHtml(String(value));
        }

        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function apiGet(url, callback) {
        global.LoftApi.get(url, callback);
    }

    function formatTime(value) {
        var seconds;

        if (!value || !isFinite(value)) {
            return "0:00";
        }

        seconds = Math.floor(value);
        return Math.floor(seconds / 60) + ":" + ("0" + (seconds % 60)).slice(-2);
    }

    function setStatus(message, isError) {
        statusMessage = message || "";
        statusIsError = !!isError;
        if (currentLabel) {
            currentLabel.innerHTML = escapeHtml(statusMessage || (dailyTrack ? "Chanson du jour" : ""));
            currentLabel.className = statusIsError ? "lm-player-label lm-error" : "lm-player-label";
        }
    }

    function getBottomReserve() {
        var navbar = document.getElementById("navbar");
        var photoToolbar = document.querySelector(".photos-browser-toolbar");
        var rect;
        var reserve = 0;

        if (navbar && navbar.getBoundingClientRect) {
            rect = navbar.getBoundingClientRect();
            if (rect.top < global.innerHeight) {
                reserve = Math.max(reserve, global.innerHeight - rect.top);
            }
        }

        if (photoToolbar && photoToolbar.offsetHeight && photoToolbar.getBoundingClientRect) {
            rect = photoToolbar.getBoundingClientRect();
            if (rect.top < global.innerHeight && rect.bottom > 0) {
                reserve = Math.max(reserve, global.innerHeight - rect.top);
            }
        }

        return Math.max(0, reserve);
    }

    function resizeMusicRoot() {
        var root = document.getElementById("lm-root");
        var content = document.getElementById("content");
        var style;
        var paddingTop;
        var paddingBottom;
        var available;
        var playerHeight = 66;

        if (!root || !content || !global.getComputedStyle) {
            return;
        }

        style = global.getComputedStyle(content, null);
        paddingTop = parseInt(style.paddingTop, 10) || 0;
        paddingBottom = parseInt(style.paddingBottom, 10) || 0;
        available = content.clientHeight - paddingTop - paddingBottom;

        if (root.offsetHeight > 0 && bar.style.display !== "none") {
            root.style.height = Math.max(100, available - playerHeight) + "px";
        } else {
            root.style.height = "100%";
        }
    }

    function reserveFloatingPlayerSpace(enabled) {
        var content = document.getElementById("content");

        if (content) {
            content.style.paddingRight = enabled ? "82px" : "";
        }
    }

    function saveQueue() {
        var stored = {
            queue: queue,
            currentIndex: currentIndex
        };

        try {
            global.localStorage.setItem("loftMusicQueue", JSON.stringify(stored));
        } catch (e) {
            setStatus("Impossible de sauvegarder la file de lecture.", true);
        }
    }

    function restoreQueue() {
        var stored;
        var i;
        var item;

        try {
            stored = global.localStorage.getItem("loftMusicQueue");
            if (!stored) {
                return;
            }

            stored = JSON.parse(stored);
            if (!stored || Object.prototype.toString.call(stored.queue) !== "[object Array]") {
                return;
            }

            for (i = 0; i < stored.queue.length; i++) {
                item = stored.queue[i];
                if (item && /^[0-9a-f]{16}$/.test(item.id)) {
                    queue.push({
                        id: item.id,
                        title: String(item.title || "Titre sans nom"),
                        artist: String(item.artist || ""),
                        album: String(item.album || ""),
                        duration: parseInt(item.duration, 10) || 0,
                        playable: item.playable !== false
                    });
                }
            }

            if (queue.length) {
                currentIndex = Math.max(0, Math.min(queue.length - 1, parseInt(stored.currentIndex, 10) || 0));
            }
        } catch (e) {
            queue = [];
            currentIndex = -1;
            setStatus("La file de lecture sauvegardée est illisible.", true);
        }
    }

    function currentTrack() {
        return currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;
    }

    function updateDisplay() {
        var track = currentTrack();
        var text = track ? track.title + (track.artist ? " — " + track.artist : "") : "Aucun titre";
        var rootVisible = !!document.getElementById("lm-root");
        var homeVisible = !!document.querySelector(".home-page");
        var showBar = !!track && (rootVisible || homeVisible);

        reserveFloatingPlayerSpace(!!track && !rootVisible && !homeVisible);
        currentTitle.innerHTML = escapeHtml(text);
        currentLabel.innerHTML = escapeHtml(statusMessage || (dailyTrack && homeVisible ? "Chanson du jour" : ""));
        currentLabel.className = statusIsError ? "lm-player-label lm-error" : "lm-player-label";
        floatingButton.innerHTML = track ? (audio.paused ? "▶" : "♫") : "♫";
        floatingButton.setAttribute("aria-label", track ? text : "Loft Music");
        bar.style.display = showBar ? "block" : "none";
        floatingButton.style.display = track && !rootVisible && !homeVisible ? "block" : "none";
        playButton.innerHTML = audio.paused ? "Lecture" : "Pause";

        if (showBar) {
            bar.style.bottom = getBottomReserve() + "px";
        }
        if (track && !rootVisible && !homeVisible) {
            floatingButton.style.bottom = (getBottomReserve() + 12) + "px";
        }
        var content = document.getElementById("content");
        if (content) {
            if (homeVisible && showBar) {
                content.className = "home-player-active";
            } else {
                content.className = "";
            }
        }

        if (track && audio.duration && isFinite(audio.duration) && !isSeeking) {
            progress.value = Math.round(1000 * audio.currentTime / audio.duration);
        }
        timeElement.innerHTML = formatTime(audio.currentTime) + " / " + formatTime(audio.duration);
        resizeMusicRoot();
    }

    function playAt(index) {
        var track;

        while (index >= 0 && index < queue.length && queue[index].playable === false) {
            index++;
        }

        if (index < 0 || index >= queue.length) {
            currentIndex = -1;
            saveQueue();
            updateDisplay();
            return;
        }

        track = queue[index];
        currentIndex = index;
        setStatus("");
        audio.src = "backend/api/music-stream.php?id=" + encodeURIComponent(track.id);
        audio.load();
        updateDisplay();
        saveQueue();

        try {
            audio.play();
        } catch (e) {
            setStatus("Impossible de démarrer la lecture audio.", true);
        }
    }

    function normalizeTrack(track) {
        return {
            id: String(track.id),
            title: String(track.title || "Titre sans nom"),
            artist: track.artist && track.artist.name ? String(track.artist.name) : "",
            album: track.album && track.album.title ? String(track.album.title) : "",
            duration: parseInt(track.duration, 10) || 0,
            playable: track.playable !== false
        };
    }

    function playQueue(tracks, index) {
        var i;
        var nextQueue = [];

        if (!tracks || Object.prototype.toString.call(tracks) !== "[object Array]") {
            setStatus("File de lecture invalide.", true);
            return;
        }

        for (i = 0; i < tracks.length; i++) {
            if (tracks[i] && /^[0-9a-f]{16}$/.test(String(tracks[i].id))) {
                nextQueue.push(normalizeTrack(tracks[i]));
            }
        }

        queue = nextQueue;
        dailyTrack = false;
        currentIndex = Math.max(0, Math.min(queue.length - 1, parseInt(index, 10) || 0));
        if (!queue.length) {
            setStatus("Aucun titre lisible dans cette file.", true);
            updateDisplay();
            return;
        }

        playAt(currentIndex);
    }

    function setDailyTrack(track) {
        if (!track || !/^[0-9a-f]{16}$/.test(String(track.id))) {
            setStatus("Le titre sélectionné est invalide.", true);
            return;
        }

        if (!audio.paused) {
            updateDisplay();
            return;
        }

        queue = [normalizeTrack(track)];
        currentIndex = 0;
        dailyTrack = true;
        setStatus("");
        saveQueue();
        updateDisplay();
    }

    function createPlayer() {
        var html;

        audio = document.createElement("audio");
        audio.id = "lm-audio";
        audio.preload = "none";
        document.body.appendChild(audio);

        html = '<div id="lm-player-bar" class="lm-player">' +
            '<div class="lm-player-track-info"><span id="lm-player-label" class="lm-player-label"></span>' +
            '<span id="lm-player-now" class="lm-player-now">Aucun titre</span></div>' +
            '<div class="lm-player-controls">' +
            '<button type="button" id="lm-player-prev" aria-label="Titre précédent">|◀</button>' +
            '<button type="button" id="lm-player-toggle">Lecture</button>' +
            '<button type="button" id="lm-player-next" aria-label="Titre suivant">▶|</button>' +
            '<input type="range" id="lm-player-progress" class="lm-player-progress" min="0" max="1000" value="0">' +
            '<span id="lm-player-time" class="lm-player-time">0:00 / 0:00</span>' +
            '</div></div>';
        document.body.insertAdjacentHTML("beforeend", html);
        document.body.insertAdjacentHTML("beforeend",
            '<button type="button" id="lm-floating-player" class="lm-floating-player" aria-label="Loft Music">♫</button>');

        bar = document.getElementById("lm-player-bar");
        floatingButton = document.getElementById("lm-floating-player");
        currentTitle = document.getElementById("lm-player-now");
        currentLabel = document.getElementById("lm-player-label");
        progress = document.getElementById("lm-player-progress");
        timeElement = document.getElementById("lm-player-time");
        playButton = document.getElementById("lm-player-toggle");

        document.getElementById("lm-player-prev").onclick = function () {
            playAt(currentIndex - 1);
        };
        document.getElementById("lm-player-next").onclick = function () {
            playAt(currentIndex + 1);
        };
        playButton.onclick = function () {
            if (!currentTrack()) {
                playAt(0);
            } else if (audio.paused) {
                if (!audio.src || audio.src.indexOf(currentTrack().id) === -1) {
                    audio.src = "backend/api/music-stream.php?id=" + encodeURIComponent(currentTrack().id);
                    audio.load();
                }
                audio.play();
            } else {
                audio.pause();
            }
        };
        floatingButton.onclick = function () {
            if (global.LoftRouter) {
                global.LoftRouter.navigateTo("music");
            }
        };
        progress.addEventListener("touchstart", function () {
            isSeeking = true;
        }, false);
        progress.addEventListener("change", function () {
            isSeeking = false;
            if (audio.duration && isFinite(audio.duration)) {
                audio.currentTime = audio.duration * progress.value / 1000;
            }
        }, false);

        audio.addEventListener("timeupdate", updateDisplay, false);
        audio.addEventListener("play", updateDisplay, false);
        audio.addEventListener("pause", updateDisplay, false);
        audio.addEventListener("playing", function () {
            setStatus("");
            updateDisplay();
        }, false);
        audio.addEventListener("ended", function () {
            playAt(currentIndex + 1);
        }, false);
        audio.addEventListener("error", function () {
            setStatus("Erreur de lecture du flux audio.", true);
            updateDisplay();
        }, false);
        global.addEventListener("resize", updateDisplay, false);
    }

    function init() {
        if (!initialized) {
            initialized = true;
            createPlayer();
            restoreQueue();
        }
        updateDisplay();
    }

    global.LoftMusicPlayer = {
        init: init,
        apiGet: apiGet,
        playQueue: playQueue,
        setDailyTrack: setDailyTrack,
        showMessage: function (text) {
            setStatus(text);
        },
        refresh: updateDisplay
    };

    init();
}(window, document));
