(function (global, document) {
    "use strict";

    var root;
    var content;
    var message;
    var searchInput;
    var page;
    var history = [];
    var currentTracks = [];
    var searchTimer = null;
    var requestSerial = 0;
    var pageSize = 60;

    function escapeHtml(value) {
        return global.LoftUtils.escapeHtml(String(value === null || value === undefined ? "" : value));
    }

    function apiGet(url, callback) {
        global.LoftMusicPlayer.apiGet("backend/api/" + url, callback);
    }

    function showMessage(text, isError) {
        message.innerHTML = escapeHtml(text);
        message.className = isError ? "lm-message lm-visible lm-error" : "lm-message lm-visible";
    }

    function clearMessage() {
        message.innerHTML = "";
        message.className = "lm-message";
    }

    function request(url, callback) {
        var serial = ++requestSerial;
        showMessage("Chargement…");
        apiGet(url, function (response) {
            if (serial !== requestSerial) {
                return;
            }
            if (!response || !response.success) {
                var error = response && response.error ? response.error.message : "Réponse invalide du serveur.";
                showMessage(error, true);
                return;
            }
            clearMessage();
            callback(response.data);
        });
    }

    function imageHtml(url, name, className) {
        if (!url) {
            return '<div class="' + className + '"></div>';
        }
        return '<img class="' + className + '" src="' + escapeHtml(url) + '" alt="' + escapeHtml(name) + '">';
    }

    function albumCard(album) {
        return '<button type="button" class="lm-card" data-action="album" data-id="' + escapeHtml(album.id) + '">' +
            imageHtml(album.cover, album.title, "lm-card-image") +
            '<span class="lm-card-name">' + escapeHtml(album.title) + '</span>' +
            '<span class="lm-card-detail">' + escapeHtml(album.artist ? album.artist.name : "") +
            (album.year ? " · " + escapeHtml(album.year) : "") + '</span></button>';
    }

    function artistCard(artist) {
        return '<button type="button" class="lm-card" data-action="artist" data-id="' + escapeHtml(artist.id) + '">' +
            imageHtml(artist.image, artist.name, "lm-card-image") +
            '<span class="lm-card-name">' + escapeHtml(artist.name) + '</span>' +
            '<span class="lm-card-detail">' + escapeHtml(artist.albumCount) + ' albums</span></button>';
    }

    function renderCards(items, kind) {
        var html = '<div class="lm-grid">';
        var i;
        for (i = 0; i < items.length; i++) {
            html += kind === "artist" ? artistCard(items[i]) : albumCard(items[i]);
        }
        return html + "</div>";
    }

    function trackRows(tracks, showAlbum) {
        var html = '<div class="lm-track-list">';
        var i;
        currentTracks = tracks || [];

        if (!currentTracks.length) {
            return '<div class="lm-empty">Aucun titre dans cette sélection.</div>';
        }

        for (i = 0; i < currentTracks.length; i++) {
            html += '<button type="button" class="lm-track' +
                (currentTracks[i].playable ? "" : " lm-unplayable") +
                '" data-action="play-track" data-index="' + i + '">' +
                '<span class="lm-track-name">' + escapeHtml(currentTracks[i].title) + '</span>' +
                '<span class="lm-track-detail">' + escapeHtml(showAlbum && currentTracks[i].album ? currentTracks[i].album.title : currentTracks[i].artist.name) +
                '</span></button>';
        }
        return html + "</div>";
    }

    function openPage(nextPage, push) {
        if (push !== false && page) {
            history.push(page);
        }
        page = nextPage;
        renderPage();
    }

    function showHome() {
        request("music-home.php", function (data) {
            openPage({ type: "home", data: data });
        });
    }

    function showAlbums(offset, sort, push) {
        request("music-albums.php?offset=" + offset + "&limit=" + pageSize + "&sort=" + encodeURIComponent(sort || "name"), function (data) {
            openPage({ type: "albums", data: data, sort: sort || "name" }, push);
        });
    }

    function showArtists(offset, push) {
        request("music-artists.php?offset=" + offset + "&limit=" + pageSize, function (data) {
            openPage({ type: "artists", data: data }, push);
        });
    }

    function showAlbum(id, push) {
        request("music-album.php?id=" + encodeURIComponent(id), function (data) {
            openPage({ type: "album", data: data }, push);
        });
    }

    function showArtist(id, push) {
        request("music-artist.php?id=" + encodeURIComponent(id), function (data) {
            openPage({ type: "artist", data: data }, push);
        });
    }

    function showFolder(path, push) {
        request("music-folder.php?path=" + encodeURIComponent(path || ""), function (data) {
            openPage({ type: "folder", data: data }, push);
        });
    }

    function showPlaylist(id, push) {
        request("music-folder-playlist.php?id=" + encodeURIComponent(id), function (data) {
            openPage({ type: "playlist", data: data }, push);
        });
    }

    function showSearch(query, push) {
        request("music-search.php?q=" + encodeURIComponent(query), function (data) {
            openPage({ type: "search", data: data, query: query }, push);
        });
    }

    function section(title, body) {
        if (!body) {
            return "";
        }
        return '<div class="lm-section"><h2>' + escapeHtml(title) + '</h2>' + body + '</div>';
    }

    function pagination(data, action) {
        var html = '<div class="lm-toolbar">';
        var offset = parseInt(data.offset, 10) || 0;

        if (offset > 0) {
            html += '<button type="button" data-action="' + action + '" data-offset="' + Math.max(0, offset - pageSize) + '">Précédent</button>';
        }
        if (data.hasMore) {
            html += '<button type="button" data-action="' + action + '" data-offset="' + (offset + pageSize) + '">Suivant</button>';
        }
        return html + '<span class="lm-card-detail">' + escapeHtml(data.total) + ' résultats</span></div>';
    }

    function renderHome(data) {
        var html = section("Albums ajoutés récemment", renderCards(data.recentAlbums, "album"));
        html += section("Albums au hasard", renderCards(data.randomAlbums, "album"));
        html += section("Artistes à explorer", renderCards(data.topArtists, "artist"));
        if (data.folderPlaylists && data.folderPlaylists.length) {
            var playlists = '<div class="lm-grid">';
            var i;
            for (i = 0; i < data.folderPlaylists.length; i++) {
                playlists += '<button type="button" class="lm-card" data-action="playlist" data-id="' +
                    escapeHtml(data.folderPlaylists[i].id) + '"><span class="lm-card-name">' +
                    escapeHtml(data.folderPlaylists[i].name) + '</span><span class="lm-card-detail">' +
                    escapeHtml(data.folderPlaylists[i].trackCount) + ' titres</span></button>';
            }
            html += section("Playlists des dossiers", playlists + "</div>");
        }
        content.innerHTML = html;
    }

    function renderAlbum(data) {
        var tracks = trackRows(data.tracks, false);
        var html = '<div class="lm-page-title">' + escapeHtml(data.title) + '</div>' +
            '<div class="lm-card-detail">' + escapeHtml(data.artist.name) +
            (data.year ? " · " + escapeHtml(data.year) : "") + ' · ' + escapeHtml(data.trackCount) + ' titres</div>' +
            '<div class="lm-toolbar"><button type="button" data-action="play-all">Tout lire</button></div>' +
            tracks;
        content.innerHTML = html;
    }

    function renderArtist(data) {
        var html = imageHtml(data.imageLarge || data.image, data.name, "lm-artist-image") +
            '<div class="lm-page-title">' + escapeHtml(data.name) + '</div>' +
            '<div class="lm-card-detail">' + escapeHtml(data.albumCount) + ' albums · ' +
            escapeHtml(data.trackCount) + ' titres</div><div style="clear:both"></div>';
        html += section("Albums", renderCards(data.albums, "album"));
        html += section("Titres à découvrir", trackRows(data.topTracks, false));
        html += section("Apparaît sur", renderCards(data.appearsOn, "album"));
        content.innerHTML = html;
    }

    function renderFolder(data) {
        var html = '<div class="lm-page-title">' + escapeHtml(data.name) + '</div>';
        var i;
        if (data.parent !== null) {
            html += '<div class="lm-toolbar"><button type="button" data-action="folder" data-path="' +
                escapeHtml(data.parent) + '">Dossier parent</button></div>';
        }
        for (i = 0; i < data.folders.length; i++) {
            html += '<button type="button" class="lm-folder-row" data-action="folder" data-path="' +
                escapeHtml(data.folders[i].path) + '">' + escapeHtml(data.folders[i].name) +
                '<span class="lm-folder-count">' + escapeHtml(data.folders[i].trackCount) + ' titres</span></button>';
        }
        html += trackRows(data.tracks, true);
        content.innerHTML = html;
    }

    function renderPlaylist(data) {
        content.innerHTML = '<div class="lm-page-title">' + escapeHtml(data.name) + '</div>' +
            '<div class="lm-toolbar"><button type="button" data-action="play-all">Tout lire</button></div>' +
            trackRows(data.tracks, true);
    }

    function renderSearch(data) {
        var html = "";
        if (data.best) {
            html += '<div class="lm-section"><h2>Meilleur résultat</h2>';
            if (data.best.type === "artist") {
                html += artistCard(data.best.item);
            } else if (data.best.type === "album") {
                html += albumCard(data.best.item);
            } else {
                html += '<button type="button" class="lm-track" data-action="play-best">' +
                    '<span class="lm-track-name">' + escapeHtml(data.best.item.title) +
                    '</span><span class="lm-track-detail">' + escapeHtml(data.best.item.artist.name) +
                    '</span></button>';
            }
            html += "</div>";
        }
        html += section("Artistes", renderCards(data.artists, "artist"));
        html += section("Albums", renderCards(data.albums, "album"));
        html += section("Titres", trackRows(data.tracks, true));
        content.innerHTML = html || '<div class="lm-empty">Aucun résultat.</div>';
    }

    function renderPage() {
        var data;
        if (!page) {
            return;
        }

        data = page.data;
        if (page.type === "home") {
            renderHome(data);
        } else if (page.type === "albums") {
            content.innerHTML = '<div class="lm-page-title">Albums</div>' +
                '<div class="lm-toolbar"><button type="button" data-action="sort" data-sort="name">Nom</button>' +
                '<button type="button" data-action="sort" data-sort="added">Ajout récent</button>' +
                '<button type="button" data-action="sort" data-sort="year">Année</button>' +
                '<button type="button" data-action="sort" data-sort="artist">Artiste</button></div>' +
                renderCards(data.items, "album") + pagination(data, "albums-page");
        } else if (page.type === "artists") {
            content.innerHTML = '<div class="lm-page-title">Artistes</div>' +
                renderCards(data.items, "artist") + pagination(data, "artists-page");
        } else if (page.type === "album") {
            renderAlbum(data);
        } else if (page.type === "artist") {
            renderArtist(data);
        } else if (page.type === "folder") {
            renderFolder(data);
        } else if (page.type === "playlist") {
            renderPlaylist(data);
        } else if (page.type === "search") {
            renderSearch(data);
        }
        if (page.type !== "home") {
            content.insertAdjacentHTML("afterbegin",
                '<div class="lm-toolbar"><button type="button" data-action="back">Retour</button></div>');
        }
        if (content.scrollTo) {
            content.scrollTo(0, 0);
        } else {
            content.scrollTop = 0;
        }
    }

    function handleClick(event) {
        var target = event.target;
        var action;
        var id;
        var index;

        while (target && target !== root && !target.getAttribute("data-action")) {
            target = target.parentNode;
        }
        if (!target || target === root) {
            return;
        }

        if (searchTimer) {
            global.clearTimeout(searchTimer);
            searchTimer = null;
        }
        requestSerial++;

        action = target.getAttribute("data-action");
        id = target.getAttribute("data-id");
        if (action === "home") {
            history = [];
            showHome();
        } else if (action === "albums") {
            showAlbums(0, "name");
        } else if (action === "artists") {
            showArtists(0);
        } else if (action === "folders") {
            showFolder("");
        } else if (action === "album") {
            showAlbum(id);
        } else if (action === "artist") {
            showArtist(id);
        } else if (action === "folder") {
            showFolder(target.getAttribute("data-path"));
        } else if (action === "playlist") {
            showPlaylist(id);
        } else if (action === "sort") {
            showAlbums(0, target.getAttribute("data-sort"), false);
        } else if (action === "albums-page") {
            showAlbums(parseInt(target.getAttribute("data-offset"), 10), page.sort, false);
        } else if (action === "artists-page") {
            showArtists(parseInt(target.getAttribute("data-offset"), 10), false);
        } else if (action === "play-all") {
            global.LoftMusicPlayer.playQueue(currentTracks, 0);
        } else if (action === "play-track") {
            index = parseInt(target.getAttribute("data-index"), 10);
            global.LoftMusicPlayer.playQueue(currentTracks, index);
        } else if (action === "play-best" && page.data.best) {
            global.LoftMusicPlayer.playQueue([page.data.best.item], 0);
        } else if (action === "back" && history.length) {
            page = history.pop();
            renderPage();
        }
    }

    function init() {
        if (searchTimer) {
            global.clearTimeout(searchTimer);
            searchTimer = null;
        }
        requestSerial++;
        root = document.getElementById("lm-root");
        if (!root) {
            return;
        }

        content = document.getElementById("lm-content");
        message = document.getElementById("lm-message");
        searchInput = document.getElementById("lm-search-input");
        history = [];
        currentTracks = [];
        page = null;
        root.addEventListener("click", handleClick, false);
        searchInput.addEventListener("keyup", function () {
            var query = searchInput.value;
            if (searchTimer) {
                global.clearTimeout(searchTimer);
            }
            if (query.length < 2) {
                requestSerial++;
                return;
            }
            searchTimer = global.setTimeout(function () {
                showSearch(query, !page || page.type !== "search");
            }, 350);
        }, false);
        showHome();
    }

    if (!global.LoftModules) {
        global.LoftModules = {};
    }
    global.LoftModules.music = { init: init };
}(window, document));
