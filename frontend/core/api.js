(function (global) {

    function request(url, callback) {
        var xhr = new XMLHttpRequest();

        xhr.onreadystatechange = function () {
            var response;

            if (xhr.readyState !== 4) {
                return;
            }

            if (xhr.status !== 200 && xhr.status !== 0) {
                callback({
                    success: false,
                    error: {
                        code: "HTTP_ERROR",
                        message: "Erreur HTTP " + xhr.status
                    }
                });

                return;
            }

            try {
                response = JSON.parse(xhr.responseText);
                callback(response);
            } catch (e) {
                callback({
                    success: false,
                    error: {
                        code: "INVALID_JSON",
                        message: "Réponse serveur invalide."
                    }
                });
            }
        };

        xhr.onerror = function () {
            callback({
                success: false,
                error: {
                    code: "NETWORK_ERROR",
                    message: "Erreur réseau."
                }
            });
        };

        xhr.open("GET", url, true);
        xhr.send(null);
    }

    function post(url, data, callback) {
        var xhr = new XMLHttpRequest();
        var completed = false;

        function finish(response) {
            if (completed) {
                return;
            }
            completed = true;
            callback(response);
        }

        xhr.onreadystatechange = function () {
            var response;

            if (xhr.readyState !== 4) {
                return;
            }

            if (xhr.status !== 200 && xhr.status !== 0) {
                finish({
                    success: false,
                    error: {
                        code: "HTTP_ERROR",
                        message: "Erreur HTTP " + xhr.status
                    }
                });
                return;
            }

            try {
                response = JSON.parse(xhr.responseText);
                finish(response);
            } catch (e) {
                finish({
                    success: false,
                    error: {
                        code: "INVALID_JSON",
                        message: "Réponse serveur invalide."
                    }
                });
            }
        };

        xhr.onerror = function () {
            finish({
                success: false,
                error: {
                    code: "NETWORK_ERROR",
                    message: "Erreur réseau."
                }
            });
        };

        xhr.open("POST", url, true);
        xhr.setRequestHeader("Content-Type", "application/json; charset=utf-8");
        xhr.send(JSON.stringify(data));

        window.setTimeout(function () {
            finish({
                success: false,
                error: {
                    code: "TIMEOUT",
                    message: "Le serveur ne répond pas après 90 secondes."
                }
            });
            xhr.abort();
        }, 90000);
    }

    global.LoftApi = {
        get: request,
        post: post
    };

}(window));