(function (global) {

    var dayNames = [
        "Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"
    ];

    var monthNames = [
        "janvier", "février", "mars", "avril", "mai", "juin",
        "juillet", "août", "septembre", "octobre", "novembre", "décembre"
    ];

    function getWeatherLabel(code) {
        if (code === 0) return "Ciel dégagé";
        if (code === 1 || code === 2) return "Partiellement nuageux";
        if (code === 3) return "Couvert";
        if (code === 45 || code === 48) return "Brouillard";
        if (code >= 51 && code <= 57) return "Bruine";
        if (code >= 61 && code <= 67) return "Pluie";
        if (code >= 71 && code <= 77) return "Neige";
        if (code >= 80 && code <= 82) return "Averses";
        if (code >= 95) return "Orage";
        return "";
    }

    function getWeatherIcon(code) {
        if (code === 0) return "assets/icons/weather/clear.png";
        if (code === 1 || code === 2) return "assets/icons/weather/partly-cloudy.png";
        if (code === 3) return "assets/icons/weather/cloudy.png";
        if (code === 45 || code === 48) return "assets/icons/weather/fog.png";
        if (code >= 51 && code <= 57) return "assets/icons/weather/drizzle.png";
        if (code >= 61 && code <= 67) return "assets/icons/weather/rain.png";
        if (code >= 71 && code <= 77) return "assets/icons/weather/snow.png";
        if (code >= 80 && code <= 82) return "assets/icons/weather/showers.png";
        if (code >= 95) return "assets/icons/weather/thunderstorm.png";
        return "assets/icons/weather/cloudy.png";
    }

    function getAirQualityLabel(aqi) {
        if (aqi === null || aqi === undefined) return "Indisponible";
        if (aqi <= 20) return "Très bonne";
        if (aqi <= 40) return "Bonne";
        if (aqi <= 60) return "Moyenne";
        if (aqi <= 80) return "Dégradée";
        if (aqi <= 100) return "Mauvaise";
        return "Très mauvaise";
    }

    function formatDate(date) {
        return date.getFullYear() + "-" +
            (date.getMonth() + 1 < 10 ? "0" : "") + (date.getMonth() + 1) + "-" +
            (date.getDate() < 10 ? "0" : "") + date.getDate();
    }

    function addDays(date, amount) {
        var result = new Date(date.getTime());
        result.setDate(result.getDate() + amount);
        return result;
    }

    function formatTime(value) {
        return value && value.length >= 16 ? value.substring(11, 16) : "Journée";
    }

    function renderHomeWeather(data) {
        var current = data.current;
        var today = data.daily && data.daily[0] ? data.daily[0] : {};
        var air = data.airQuality || {};
        var airText = air.europeanAqi !== null && air.europeanAqi !== undefined
            ? getAirQualityLabel(air.europeanAqi) + " (" + Math.round(air.europeanAqi) + ")"
            : "Indisponible";
        var windText = current.windSpeed !== null && current.windSpeed !== undefined
            ? Math.round(current.windSpeed) + " km/h"
            : "Indisponible";
        var html = '<div class="home-weather-main">' +
            '<img class="home-weather-icon" src="' + getWeatherIcon(current.weatherCode) + '" alt="">' +
            '<div class="home-weather-temperatures">' +
            '<span class="home-weather-temperature current-temperature-value">' + Math.round(current.temperature) + '°</span>' +
            '<span class="home-weather-temperature home-temperature-min">' + Math.round(today.temperatureMin) + '°</span>' +
            '<span class="home-weather-temperature home-temperature-max">' + Math.round(today.temperatureMax) + '°</span>' +
            '</div>' +
            '<div class="home-weather-description">' + LoftUtils.escapeHtml(getWeatherLabel(current.weatherCode)) + '</div>' +
            '<div class="home-weather-details">' +
            '<span>😷 Qualité de l’air ' + LoftUtils.escapeHtml(airText) + '</span>' +
            '<span>🚩 Vent ' + LoftUtils.escapeHtml(windText) + '</span>' +
            '</div>' +
            '</div>';

        LoftUtils.setHtml("home-weather-content", html);
    }

    function renderHomeAgenda(response) {
        var events = response.data && response.data.events ? response.data.events : [];
        var html = "";
        var i;
        var event;
        var eventTime;
        var dayDate;
        var dayKey;
        var dayEvents;
        var dayLabel;
        var today = new Date();

        for (i = 0; i < 3; i++) {
            dayDate = addDays(today, i);
            dayKey = formatDate(dayDate);
            dayEvents = [];

            for (var eventIndex = 0; eventIndex < events.length; eventIndex++) {
                event = events[eventIndex];
                if (event.start.date && event.start.date === dayKey) {
                    dayEvents.push(event);
                } else if (event.start.dateTime && event.start.dateTime.substring(0, 10) === dayKey) {
                    dayEvents.push(event);
                }
            }

            dayLabel = i === 0 ? "AUJOURD’HUI" : (i === 1 ? "DEMAIN" : "APRÈS-DEMAIN");
            html += '<div class="home-agenda-day">' +
                '<h3>' + dayLabel + '</h3>';

            if (!dayEvents.length) {
                html += '<div class="home-agenda-no-event">Aucun événement</div>';
            }

            for (var dayEventIndex = 0; dayEventIndex < dayEvents.length; dayEventIndex++) {
                event = dayEvents[dayEventIndex];
                eventTime = event.start.date ? "Toute la journée" : formatTime(event.start.dateTime);
                html += '<div class="home-agenda-event" style="border-left-color:' +
                    LoftUtils.escapeHtml(event.calendarColor || "#4299e1") + ';">' +
                    '<div class="home-agenda-time">' + LoftUtils.escapeHtml(eventTime) + '</div>' +
                    '<div class="home-agenda-summary">' + LoftUtils.escapeHtml(event.summary || "(Sans titre)") + '</div>';
                if (event.location) {
                    html += '<div class="home-agenda-location">' + LoftUtils.escapeHtml(event.location) + '</div>';
                }
                html += '</div>';
            }

            html += '</div>';
        }

        LoftUtils.setHtml("home-agenda", html);
    }

    function renderHomePhoto(response) {
        var photo;
        if (!response.success || !response.data.photos || !response.data.photos.length) {
            LoftUtils.setHtml("home-photo", '<div class="home-empty">Photo indisponible.</div>');
            return;
        }

        photo = response.data.photos[0];
        LoftUtils.setHtml("home-photo", '<img src="backend/api/photo.php?id=' +
            encodeURIComponent(photo.id) + '" alt="Photo du jour">');
    }

    function loadSongOfTheDay() {
        var today = formatDate(new Date());
        var stored;

        try {
            stored = global.localStorage.getItem("loftMusicSongOfTheDay");
            if (stored) {
                stored = JSON.parse(stored);
                if (stored.date === today && stored.track && stored.track.id) {
                    global.LoftMusicPlayer.setDailyTrack(stored.track);
                    return;
                }
            }
        } catch (e) {
            stored = null;
        }

        LoftApi.get("backend/api/music-random-track.php", function (response) {
            if (!response || !response.success || !response.data || !response.data.track) {
                global.LoftMusicPlayer.showMessage(
                    "Aucun fichier MP3 disponible pour la chanson du jour."
                );
                return;
            }

            try {
                global.localStorage.setItem("loftMusicSongOfTheDay", JSON.stringify({
                    date: today,
                    track: response.data.track
                }));
            } catch (e) {
                global.LoftMusicPlayer.showMessage(
                    "Chanson du jour disponible, mais impossible de la mémoriser."
                );
            }

            global.LoftMusicPlayer.setDailyTrack(response.data.track);
        });
    }


    // --- Reconnaissance des visages Synology Photos ---

    var FACES_URL = "backend/api/faces.php";
    var facesTimer = null;
    var facesState = null;
    var facesBusy = false;

    var facesLabels = {
        running: { text: "Visages : en cours", action: "Arrêter" },
        idle: { text: "Visages : actifs", action: "Arrêter" },
        stopped: { text: "Visages : arrêtés", action: "Relancer" },
        restarting: { text: "Redémarrage de Photos…", action: "" },
        missing: { text: "Visages : introuvable", action: "" },
        error: { text: "Visages : indisponible", action: "" }
    };

    function renderFaces(state, message) {
        var button = document.getElementById("home-faces");
        var label = facesLabels[state] || facesLabels.error;
        var html;

        if (!button) {
            return;
        }

        facesState = state;
        html = '<span class="home-faces-dot"></span>' + LoftUtils.escapeHtml(label.text);
        if (label.action && !facesBusy) {
            html += " · " + LoftUtils.escapeHtml(label.action);
        }
        if (message) {
            html += " (" + LoftUtils.escapeHtml(message) + ")";
        }

        button.className = "home-faces is-" + (facesLabels[state] ? state : "error");
        button.innerHTML = html;
        button.disabled = facesBusy || state === "restarting";
    }

    function scheduleFaces(delay) {
        if (facesTimer) {
            global.clearTimeout(facesTimer);
        }
        facesTimer = global.setTimeout(function () {
            facesTimer = null;
            if (document.getElementById("home-faces")) {
                loadFacesStatus();
            }
        }, delay);
    }

    function handleFacesResponse(response) {
        var data = response && response.data ? response.data : null;
        var state = data && data.state ? data.state : "error";
        var failed = !response || !response.success || (data && data.lastError);

        if (failed && global.console && console.log) {
            console.log("Visages :", response && response.error ? response.error.message : (data ? data.lastError : ""));
        }

        renderFaces(state, failed && state !== "error" ? "erreur" : null);
        scheduleFaces(state === "restarting" ? 5000 : 30000);
    }

    function loadFacesStatus() {
        LoftApi.get(FACES_URL + "?_=" + new Date().getTime(), handleFacesResponse);
    }

    function toggleFaces() {
        var action;

        if (facesBusy) {
            return;
        }

        if (facesState === "running" || facesState === "idle") {
            action = "stop";
        } else if (facesState === "stopped") {
            action = "start";
        } else {
            loadFacesStatus();
            return;
        }

        facesBusy = true;
        renderFaces(facesState);
        LoftApi.post(FACES_URL + "?action=" + action, {}, function (response) {
            facesBusy = false;
            handleFacesResponse(response);
        });
    }

    function initFaces() {
        var button = document.getElementById("home-faces");

        if (!button) {
            return;
        }

        facesBusy = false;
        button.onclick = toggleFaces;
        loadFacesStatus();
    }

    function init() {
        var today = new Date();
        var date = formatDate(today);
        var dayAfterTomorrow = formatDate(addDays(today, 2));

        loadSongOfTheDay();
        initFaces();

        LoftApi.get("backend/api/weather.php", function (response) {
            if (response.success) {
                renderHomeWeather(response.data);
            } else {
                LoftUtils.setHtml("home-weather-content", "Météo indisponible");
            }
        });

        LoftApi.get("backend/api/calendar.php?start=" + date + "&end=" + dayAfterTomorrow, function (response) {
            if (response.success) {
                renderHomeAgenda(response);
            } else {
                LoftUtils.setHtml("home-agenda", "Agenda indisponible");
            }
        });

        LoftApi.get("backend/api/photos-random.php?count=1", function (response) {
            renderHomePhoto(response);
        });
    }

    if (!global.LoftModules) {
        global.LoftModules = {};
    }

    global.LoftModules.home = {
        init: init
    };

}(window));