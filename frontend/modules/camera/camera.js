(function (global) {
    var archiveDays = [];

    function formatSize(bytes) {
        return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " Mo" : Math.round(bytes / 1024) + " Ko";
    }
    function escape(text) { return LoftUtils.escapeHtml(text || ""); }

    function renderArchives(days) {
        var html = "";
        var i;
        var period;
        var j;
        var day;
        var videos;
        for (i = 0; i < days.length; i++) {
            day = days[i];
            html += '<div class="camera-day"><h3>' + escape(day.date) + '</h3>';
            for (j = 0; j < 2; j++) {
                period = j === 0 ? "AM" : "PM";
                videos = day.periods[period] || [];
                html += '<div class="camera-period"><strong>' + period + '</strong>';
                if (!videos.length) {
                    html += '<span class="camera-no-video">Aucune vidéo</span>';
                }
                for (var k = 0; k < videos.length; k++) {
                    if (!passesFilters(videos[k])) { continue; }
                    html += '<button class="camera-video-button" type="button" data-url="' +
                        escape(videos[k].url) + '">' + escape(videos[k].name) +
                        ' <small>(' + formatSize(videos[k].size || 0) + ')</small></button>';
                }
                html += '</div>';
            }
            html += '</div>';
        }
        LoftUtils.setHtml("camera-archive-list", html || "Aucune archive disponible.");
        bindVideos();
    }

    function passesFilters(video) {
        var filter8 = document.getElementById("camera-filter-8").checked;
        var filter16 = document.getElementById("camera-filter-16").checked;
        var size = video.size || 0;
        if (filter8 && size <= 8 * 1024 * 1024) { return false; }
        if (filter16 && size <= 16 * 1024 * 1024) { return false; }
        return true;
    }

    function bindVideos() {
        var buttons = document.querySelectorAll(".camera-video-button");
        for (var i = 0; i < buttons.length; i++) {
            buttons[i].onclick = function () {
                var video = document.getElementById("camera-video");
                var loading = document.getElementById("camera-loading");
                var live = document.getElementById("camera-live");
                var player = document.getElementById("camera-archive-player");
                var error = document.getElementById("camera-video-error");
                document.getElementById("camera-player-title").innerHTML = "Archive";
                live.className = "camera-live is-hidden";
                player.className = "camera-archive-player";
                loading.className = "camera-loading";
                error.className = "camera-video-error is-hidden";
                video.src = this.getAttribute("data-url");
                video.load();
                video.oncanplay = function () {
                    loading.className = "camera-loading is-hidden";
                    error.className = "camera-video-error is-hidden";
                    video.play();
                };
                video.onplaying = function () {
                    loading.className = "camera-loading is-hidden";
                    error.className = "camera-video-error is-hidden";
                };
                video.onplay = function () {
                    loading.className = "camera-loading is-hidden";
                    error.className = "camera-video-error is-hidden";
                };
                video.ontimeupdate = function () {
                    if (video.currentTime > 0) {
                        error.className = "camera-video-error is-hidden";
                    }
                };
                video.onloadedmetadata = function () {
                    error.className = "camera-video-error is-hidden";
                };
                video.onerror = function () {
                    // Si la vidéo est déjà en cours de lecture ou a déjà avancé, on ignore l'erreur transitoire
                    if (video.currentTime > 0) {
                        return;
                    }
                    loading.className = "camera-loading is-hidden";
                    error.className = "camera-video-error";
                };
                video.onclick = function () {
                    if (video.paused) { video.play(); } else { video.pause(); }
                };
            };
        }
    }

    function showLive() {
        var video = document.getElementById("camera-video");
        video.pause();
        // Désactiver les écouteurs pour éviter que le nettoyage de la source ne déclenche un onerror transitoire
        video.onerror = null;
        video.oncanplay = null;
        video.onplaying = null;
        video.onplay = null;
        video.ontimeupdate = null;
        video.onloadedmetadata = null;
        video.removeAttribute("src");
        try {
            video.load();
        } catch (e) {}
        document.getElementById("camera-archive-player").className = "camera-archive-player is-hidden";
        document.getElementById("camera-loading").className = "camera-loading is-hidden";
        document.getElementById("camera-video-error").className = "camera-video-error is-hidden";
        startLive();
        document.getElementById("camera-player-title").innerHTML = "Direct";
    }

    function startLive() {
        var live = document.getElementById("camera-live");
        live.className = "camera-live";
        live.onerror = function () {
            document.getElementById("camera-status").innerHTML = "Direct indisponible";
        };
        live.src = "backend/api/camera.php?action=live&ts=" + new Date().getTime();
    }

    function init() {
        LoftApi.get("backend/api/camera.php?action=days", function (response) {
            if (!response.success) {
                LoftUtils.setHtml("camera-archive-list", "Archives indisponibles.");
                return;
            }
            renderArchives(response.data.days || []);
            archiveDays = response.data.days || [];
            document.getElementById("camera-filter-8").onchange = function () { renderArchives(archiveDays); };
            document.getElementById("camera-filter-16").onchange = function () { renderArchives(archiveDays); };
            document.getElementById("camera-direct-button").onclick = showLive;
            document.getElementById("camera-status").innerHTML = "Direct et archives";
            startLive();
        });
    }

    if (!global.LoftModules) { global.LoftModules = {}; }
    global.LoftModules.camera = { init: init };
}(window));
