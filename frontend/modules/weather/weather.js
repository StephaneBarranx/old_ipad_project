(function (global) {

    var weatherData = null;
    var selectedDayIndex = 0;

    function getWeatherLabel(code) {

        if (code === 0) {
            return "Ciel dégagé";
        }

        if (code === 1 || code === 2) {
            return "Partiellement nuageux";
        }

        if (code === 3) {
            return "Couvert";
        }

        if (code === 45 || code === 48) {
            return "Brouillard";
        }

        if (code >= 51 && code <= 57) {
            return "Bruine";
        }

        if (code >= 61 && code <= 67) {
            return "Pluie";
        }

        if (code >= 71 && code <= 77) {
            return "Neige";
        }

        if (code >= 80 && code <= 82) {
            return "Averses";
        }

        if (code >= 95) {
            return "Orage";
        }

        return "";
    }


    function getWeatherIcon(code) {

        if (code === 0) {
            return "assets/icons/weather/clear.png";
        }

        if (code === 1 || code === 2) {
            return "assets/icons/weather/partly-cloudy.png";
        }

        if (code === 3) {
            return "assets/icons/weather/cloudy.png";
        }

        if (code === 45 || code === 48) {
            return "assets/icons/weather/fog.png";
        }

        if (code >= 51 && code <= 57) {
            return "assets/icons/weather/drizzle.png";
        }

        if (code >= 61 && code <= 67) {
            return "assets/icons/weather/rain.png";
        }

        if (code >= 71 && code <= 77) {
            return "assets/icons/weather/snow.png";
        }

        if (code >= 80 && code <= 82) {
            return "assets/icons/weather/showers.png";
        }

        if (code >= 95) {
            return "assets/icons/weather/thunderstorm.png";
        }

        return "assets/icons/weather/cloudy.png";
    }


    function getDateObject(dateString) {

        var parts = dateString.split("-");

        return new Date(
            parseInt(parts[0], 10),
            parseInt(parts[1], 10) - 1,
            parseInt(parts[2], 10)
        );
    }


    function getDayShortName(dateString) {

        var days = [
            "Dim",
            "Lun",
            "Mar",
            "Mer",
            "Jeu",
            "Ven",
            "Sam"
        ];

        return days[
            getDateObject(dateString).getDay()
        ];
    }


    function getDayLongName(dateString) {

        var days = [
            "Dimanche",
            "Lundi",
            "Mardi",
            "Mercredi",
            "Jeudi",
            "Vendredi",
            "Samedi"
        ];

        var months = [
            "janvier",
            "février",
            "mars",
            "avril",
            "mai",
            "juin",
            "juillet",
            "août",
            "septembre",
            "octobre",
            "novembre",
            "décembre"
        ];

        var date = getDateObject(dateString);

        return (
            days[date.getDay()] +
            " " +
            date.getDate() +
            " " +
            months[date.getMonth()]
        );
    }

    function getAirQualityLabel(aqi) {
        if (aqi === null || aqi === undefined) {
            return "Indisponible";
        }
        if (aqi <= 20) {
            return "Très bonne";
        }
        if (aqi <= 40) {
            return "Bonne";
        }
        if (aqi <= 60) {
            return "Moyenne";
        }
        if (aqi <= 80) {
            return "Dégradée";
        }
        if (aqi <= 100) {
            return "Mauvaise";
        }
        return "Très mauvaise";
    }

    function formatPrecipitationTime(value) {
        var parts = value.split("T");
        return parts.length > 1 ? parts[1].substring(0, 5) : value;
    }


    function renderCurrent(current) {

        var air = weatherData.airQuality || {};
        var airText = air.europeanAqi !== null && air.europeanAqi !== undefined
            ? "Qualité air " + getAirQualityLabel(air.europeanAqi) + " (" + Math.round(air.europeanAqi) + ")"
            : "Qualité air indisponible";
        var windText = current.windSpeed !== null && current.windSpeed !== undefined
            ? "Vent " + Math.round(current.windSpeed) + " km/h"
            : "Vent indisponible";

        var html =
            '<div class="current-icon">' +
            '<img src="' +
            getWeatherIcon(current.weatherCode) +
            '" alt="">' +
            '</div>' +

            '<div class="weather-current-temperatures">' +
            '<span class="current-temperature weather-current-temperature-now">' +
            Math.round(current.temperature) + '°</span>' +
            '<span class="current-temperature weather-temperature-min">' +
            Math.round(weatherData.daily[0].temperatureMin) + '°</span>' +
            '<span class="current-temperature weather-temperature-max">' +
            Math.round(weatherData.daily[0].temperatureMax) + '°</span>' +
            '</div>' +

            '<div class="current-label">' +
            LoftUtils.escapeHtml(
                getWeatherLabel(
                    current.weatherCode
                )
            ) +
            '</div>' +
            '<div class="current-details">' +
            '<span class="current-detail current-air-quality">' +
            '<span class="current-detail-icon" aria-hidden="true">😷</span>' +
            LoftUtils.escapeHtml(airText) + '</span>' +
            '<span class="current-detail current-wind">' +
            '<span class="current-detail-icon" aria-hidden="true">🚩</span>' +
            LoftUtils.escapeHtml(windText) + '</span>' +
            '</div>' +
            '</div>';

        LoftUtils.setHtml(
            "weather-current",
            html
        );
    }

    function renderPrecipitation() {
        var values = weatherData.precipitation15 || [];
        var html = "";
        var i;
        var item;
        var amount;
        var probability;
        var height;
        var label;
        var axisHtml = "";

        if (!values.length) {
            LoftUtils.setHtml("weather-precipitation", "Données de précipitations indisponibles.");
            return;
        }

        for (i = 0; i < values.length; i += 12) {
            axisHtml += '<span class="precipitation-hour">' +
                LoftUtils.escapeHtml(formatPrecipitationTime(values[i].time)) +
                '</span>';
        }

        html = '<div class="precipitation-chart">' +
            '<div class="precipitation-y-axis" aria-hidden="true">' +
            '<span>Élevé</span><span>Moyenne</span><span>Faible</span></div>' +
            '<div class="precipitation-plot">';

        for (i = 0; i < values.length; i++) {
            item = values[i];
            amount = parseFloat(item.precipitation) || 0;
            probability = parseFloat(item.probability) || 0;
            height = Math.max(4, Math.min(100, Math.round(Math.max(probability, amount * 100))));
            label = formatPrecipitationTime(item.time) + " · " + amount.toFixed(1) + " mm · " + Math.round(probability) + "%";

            html += '<div class="precipitation-bar-wrap" title="' + LoftUtils.escapeHtml(label) + '">' +
                '<div class="precipitation-bar" style="height:' + height + '%;"></div>' +
                '</div>';
        }

        html += '<div class="precipitation-guide precipitation-guide-high"></div>' +
            '<div class="precipitation-guide precipitation-guide-low"></div>' +
            '</div><div class="precipitation-x-axis">' + axisHtml + '</div></div>';

        LoftUtils.setHtml("weather-precipitation", html);
    }


    function renderSelectedDay() {

        var day;
        var hourly;
        var html = "";
        var i;
        var rain;

        if (!weatherData) {
            return;
        }

        day =
            weatherData.daily[selectedDayIndex];

        hourly = day.hourly;

        LoftUtils.setHtml(
            "weather-selected-day",
            selectedDayIndex === 0
                ? "Aujourd'hui"
                : getDayLongName(day.date)
        );

        for (i = 0; i < hourly.length; i++) {

            rain =
                hourly[i]
                    .precipitationProbability;

            html +=
                '<div class="hour-item">' +

                '<div class="hour-time">' +
                hourly[i].hour +
                'h</div>' +

                '<div class="hour-icon">' +
                '<img src="' +
                getWeatherIcon(
                    hourly[i].weatherCode
                ) +
                '" alt="">' +
                '</div>' +

                '<div class="hour-temp">' +
                Math.round(
                    hourly[i].temperature
                ) +
                '°</div>';

            if (rain >= 10) {

                html +=
                    '<div class="hour-rain">' +
                    rain +
                    '%</div>';

            } else {

                html +=
                    '<div class="hour-rain">' +
                    '&nbsp;' +
                    '</div>';
            }

            html += '</div>';
        }

        LoftUtils.setHtml(
            "weather-hourly",
            html
        );

        updateNavigationButtons();
    }


    function renderDaily() {

        var html = "";
        var i;
        var day;

        for (
            i = 0;
            i < weatherData.daily.length;
            i++
        ) {

            day = weatherData.daily[i];

            html +=
                '<div class="day-item" ' +
                'data-day-index="' +
                i +
                '">' +

                '<div class="day-name">' +
                getDayShortName(day.date) +
                '</div>' +

                '<div class="day-icon">' +
                '<img src="' +
                getWeatherIcon(
                    day.weatherCode
                ) +
                '" alt="">' +
                '</div>' +

                '<div class="day-temp">' +

                '<span class="temp-min">' +
                Math.round(
                    day.temperatureMin
                ) +
                '°</span>' +

                ' ' +

                '<span class="temp-max">' +
                Math.round(
                    day.temperatureMax
                ) +
                '°</span>' +

                '</div>';

            if (
                day.precipitationProbabilityMax >= 10
            ) {

                html +=
                    '<div class="day-rain">' +
                    day.precipitationProbabilityMax +
                    '%</div>';

            } else {

                html +=
                    '<div class="day-rain">' +
                    '&nbsp;' +
                    '</div>';
            }

            html += '</div>';
        }

        LoftUtils.setHtml(
            "weather-daily",
            html
        );

        bindDailyEvents();
    }


    function updateNavigationButtons() {

        var prev =
            document.getElementById(
                "weather-prev-day"
            );

        var next =
            document.getElementById(
                "weather-next-day"
            );

        if (prev) {
            prev.disabled =
                selectedDayIndex === 0;
        }

        if (next) {
            next.disabled =
                selectedDayIndex ===
                weatherData.daily.length - 1;
        }
    }


    function bindDailyEvents() {

        var items =
            document.querySelectorAll(
                ".day-item"
            );

        var i;

        for (i = 0; i < items.length; i++) {

            items[i].onclick =
                function () {

                    selectedDayIndex =
                        parseInt(
                            this.getAttribute(
                                "data-day-index"
                            ),
                            10
                        );

                    renderSelectedDay();
                };
        }
    }


    function bindNavigation() {

        var prev =
            document.getElementById(
                "weather-prev-day"
            );

        var next =
            document.getElementById(
                "weather-next-day"
            );

        if (prev) {

            prev.onclick = function () {

                if (selectedDayIndex > 0) {

                    selectedDayIndex--;

                    renderSelectedDay();
                }
            };
        }

        if (next) {

            next.onclick = function () {

                if (
                    selectedDayIndex <
                    weatherData.daily.length - 1
                ) {

                    selectedDayIndex++;

                    renderSelectedDay();
                }
            };
        }
    }

    function init() {

        selectedDayIndex = 0;

        LoftApi.get(
            "backend/api/weather.php",
            function (response) {

                if (!response.success) {

                    LoftUtils.setHtml(
                        "weather-current",
                        "Météo indisponible"
                    );

                    return;
                }

                weatherData = response.data;

                renderCurrent(
                    weatherData.current
                );

                renderPrecipitation();

                renderDaily();

                bindNavigation();

                renderSelectedDay();
            }
        );
    }


    if (!global.LoftModules) {
        global.LoftModules = {};
    }

    global.LoftModules.weather = {
        init: init
    };

}(window));