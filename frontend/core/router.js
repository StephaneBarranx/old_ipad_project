(function (global) {

    var validViews = {
        home: true,
        weather: true,
        photos: true,
        calendar: true,
        chat: true,
        camera: true,
        music: true
    };

    function setActiveButton(viewName) {
        var buttons = document.querySelectorAll("#navbar button");
        var i;

        for (i = 0; i < buttons.length; i++) {
            if (buttons[i].getAttribute("data-view") === viewName) {
                buttons[i].className = "active";
            } else {
                buttons[i].className = "";
            }
        }
    }

    function showLoading() {
        document.getElementById("content").innerHTML =
            '<div class="loading">Chargement…</div>';
    }

    function showError() {
        document.getElementById("content").innerHTML =
            '<div class="error-message">' +
            "<h1>Erreur</h1>" +
            "<p>Impossible de charger cette page.</p>" +
            "</div>";
    }

    function loadView(viewName) {
        var xhr;

        if (!validViews[viewName]) {
            viewName = "home";
        }

        showLoading();
        if (window.LoftMusicPlayer && window.LoftMusicPlayer.refresh) {
            window.LoftMusicPlayer.refresh();
        }
        setActiveButton(viewName);

        xhr = new XMLHttpRequest();

        xhr.onreadystatechange = function () {
            if (xhr.readyState === 4) {
                if (xhr.status === 200 || xhr.status === 0) {
                    document.getElementById("content").innerHTML =
                        xhr.responseText;
                    
                    if (
                        window.LoftModules &&
                        window.LoftModules[viewName] &&
                        window.LoftModules[viewName].init
                    ) {
                        window.LoftModules[viewName].init();
                    }
                    if (window.LoftMusicPlayer && window.LoftMusicPlayer.refresh) {
                        window.LoftMusicPlayer.refresh();
                    }
                } else {
                    showError();
                }
            }
        };

        xhr.open(
            "GET",
            "frontend/modules/" + viewName + "/view.html?v=20260905-3",
            true
        );

        xhr.send();
    }

    function getViewFromHash() {
        var hash = window.location.hash;
        var viewName;

        if (!hash || hash.length < 2) {
            return "home";
        }

        viewName = hash.substring(1);

        if (!validViews[viewName]) {
            return "home";
        }

        return viewName;
    }

    function navigateTo(viewName) {
        if (!validViews[viewName]) {
            viewName = "home";
        }

        if (window.location.hash === "#" + viewName) {
            loadView(viewName);
        } else {
            window.location.hash = viewName;
        }
    }

    function init() {
        var buttons = document.querySelectorAll("#navbar button");
        var i;

        for (i = 0; i < buttons.length; i++) {
            buttons[i].onclick = function () {
                navigateTo(this.getAttribute("data-view"));
            };
        }

        window.onhashchange = function () {
            loadView(getViewFromHash());
        };

        loadView(getViewFromHash());
    }

    global.LoftRouter = {
        init: init,
        navigateTo: navigateTo
    };

}(window));