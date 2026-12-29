(function (global) {

    var currentWeekMonday = null; // Date object representing the Monday of the currently viewed week
    var eventsData = [];          // Full list of events returned by the API
    var calendarsConfig = {};     // Map of calendarId -> config details from response
    var activeFilters = {};       // Map of calendarId -> boolean (is visible?)

    var monthNamesLong = [
        "janvier", "février", "mars", "avril", "mai", "juin",
        "juillet", "août", "septembre", "octobre", "novembre", "décembre"
    ];

    var dayNamesLong = [
        "Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"
    ];

    var dayNamesShort = [
        "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"
    ];

    /**
     * Get the Monday of the week for a given Date object
     */
    function getMonday(d) {
        var date = new Date(d.getTime());
        var day = date.getDay();
        // Adjust Sunday (0) to be 7, so Monday is 1, etc.
        var diff = date.getDate() - day + (day === 0 ? -6 : 1);
        var monday = new Date(date.setDate(diff));
        monday.setHours(0, 0, 0, 0);
        return monday;
    }

    /**
     * Format Date object as YYYY-MM-DD
     */
    function formatDateYYYYMMDD(date) {
        var y = date.getFullYear();
        var m = date.getMonth() + 1;
        var d = date.getDate();
        if (m < 10) m = "0" + m;
        if (d < 10) d = "0" + d;
        return y + "-" + m + "-" + d;
    }

    /**
     * Format Date as "d mmmm yyyy"
     */
    function formatDateHuman(date) {
        return date.getDate() + " " + monthNamesLong[date.getMonth()] + " " + date.getFullYear();
    }

    /**
     * Parse ISO date string (YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS...)
     */
    function parseDateString(dateStr) {
        if (!dateStr) return null;
        var parts = dateStr.split("T")[0].split("-");
        return new Date(
            parseInt(parts[0], 10),
            parseInt(parts[1], 10) - 1,
            parseInt(parts[2], 10)
        );
    }

    /**
     * Check if event overlaps with a given date string YYYY-MM-DD
     */
    function isEventOnDay(event, dayStr) {
        if (event.start.date) {
            // All-day event
            var start = event.start.date;
            var end = event.end.date;
            return (dayStr >= start && dayStr < end);
        } else if (event.start.dateTime) {
            // Timed event
            var startDateTime = event.start.dateTime;
            var eventDateStr = startDateTime.substring(0, 10);
            
            if (eventDateStr === dayStr) {
                return true;
            }
            
            // Handle multi-day timed events
            var startMs = new Date(startDateTime).getTime();
            var endMs = new Date(event.end.dateTime).getTime();
            var dayStartMs = new Date(dayStr + "T00:00:00").getTime();
            var dayEndMs = new Date(dayStr + "T23:59:59").getTime();
            
            return (startMs <= dayEndMs && endMs >= dayStartMs);
        }
        return false;
    }

    /**
     * Extract hour and minute from ISO dateTime
     */
    function formatEventTime(event) {
        if (event.start.date) {
            return "Journée";
        }
        if (event.start.dateTime) {
            var start = event.start.dateTime;
            var end = event.end.dateTime;
            
            var sHour = start.substring(11, 16);
            var eHour = end ? end.substring(11, 16) : "";
            
            return eHour ? sHour + " - " + eHour : sHour;
        }
        return "";
    }

    function formatEventDateTime(value, allDay) {
        var date;
        var days;
        var hours;
        var minutes;

        if (!value) {
            return "";
        }

        if (allDay) {
            date = parseDateString(value);
            return date ? formatDateHuman(date) : value;
        }

        date = new Date(value);
        if (isNaN(date.getTime())) {
            return value;
        }

        days = dayNamesLong[date.getDay()];
        hours = date.getHours();
        minutes = date.getMinutes();

        if (hours < 10) {
            hours = "0" + hours;
        }
        if (minutes < 10) {
            minutes = "0" + minutes;
        }

        return days + " " + date.getDate() + " " + monthNamesLong[date.getMonth()] +
            " " + date.getFullYear() + " à " + hours + ":" + minutes;
    }

    function getEventDateText(event) {
        var allDay = !!event.start.date;
        var start = allDay ? event.start.date : event.start.dateTime;
        var end = allDay ? event.end.date : event.end.dateTime;
        var endDate;

        if (allDay) {
            endDate = parseDateString(end);
            if (endDate) {
                endDate.setDate(endDate.getDate() - 1);
            }

            if (endDate && formatDateYYYYMMDD(endDate) !== start) {
                return "Du " + formatEventDateTime(start, true) + " au " +
                    formatEventDateTime(formatDateYYYYMMDD(endDate), true);
            }

            return "Toute la journée, le " + formatEventDateTime(start, true);
        }

        return "Du " + formatEventDateTime(start, false) + " au " +
            formatEventDateTime(end, false);
    }

    function getEventDescription(event) {
        return event.description ? event.description.replace(/\n/g, "<br>") : "";
    }

    function openEventModal(event) {
        var html = "";
        var modal = document.getElementById("calendar-event-modal");
        var content = document.getElementById("calendar-event-modal-content");
        var calendarName = event.calendarName || event.calendarId || "Agenda";

        if (!modal || !content) {
            return;
        }

        html += '<div class="event-modal-calendar" style="border-left-color: ' +
            LoftUtils.escapeHtml(event.calendarColor || "#3182ce") + ';">' +
            LoftUtils.escapeHtml(calendarName) + '</div>';
        html += '<h2 id="calendar-event-modal-title">' +
            LoftUtils.escapeHtml(event.summary || "(Sans titre)") + '</h2>';
        html += '<div class="event-modal-row"><strong>Quand</strong><span>' +
            LoftUtils.escapeHtml(getEventDateText(event)) + '</span></div>';

        if (event.location) {
            html += '<div class="event-modal-row"><strong>Lieu</strong><span>' +
                LoftUtils.escapeHtml(event.location) + '</span></div>';
        }

        if (event.description) {
            html += '<div class="event-modal-row event-modal-description"><strong>Description</strong><span>' +
                getEventDescription(LoftUtils.escapeHtml(event.description)) + '</span></div>';
        }

        if (event.organizer && event.organizer.email) {
            html += '<div class="event-modal-row"><strong>Organisateur</strong><span>' +
                LoftUtils.escapeHtml(event.organizer.displayName || event.organizer.email) + '</span></div>';
        }

        if (event.attendees && event.attendees.length) {
            html += '<div class="event-modal-row event-modal-attendees"><strong>Invités</strong><span>';
            var i;
            for (i = 0; i < event.attendees.length; i++) {
                html += LoftUtils.escapeHtml(event.attendees[i].displayName || event.attendees[i].email || "") + '<br>';
            }
            html += '</span></div>';
        }

        content.innerHTML = html;
        modal.className = "calendar-event-modal is-open";
        modal.setAttribute("aria-hidden", "false");
    }

    function closeEventModal() {
        var modal = document.getElementById("calendar-event-modal");

        if (modal) {
            modal.className = "calendar-event-modal";
            modal.setAttribute("aria-hidden", "true");
        }
    }

    function bindEventModal() {
        var modal = document.getElementById("calendar-event-modal");
        var closeButton = document.getElementById("calendar-event-modal-close");
        var backdrop;

        if (!modal) {
            return;
        }

        backdrop = modal.getElementsByClassName("calendar-event-modal-backdrop")[0];

        if (closeButton) {
            closeButton.onclick = closeEventModal;
        }
        if (backdrop) {
            backdrop.onclick = closeEventModal;
        }
        document.onkeydown = function (event) {
            event = event || window.event;
            if (event.keyCode === 27) {
                closeEventModal();
            }
        };
    }

    function bindEventItems() {
        var items = document.querySelectorAll(".calendar-event-item");
        var i;

        for (i = 0; i < items.length; i++) {
            items[i].onclick = function () {
                var eventIndex = parseInt(this.getAttribute("data-event-index"), 10);
                if (!isNaN(eventIndex) && eventsData[eventIndex]) {
                    openEventModal(eventsData[eventIndex]);
                }
            };
            items[i].onkeydown = function (event) {
                event = event || window.event;
                if (event.keyCode === 13 || event.keyCode === 32) {
                    this.onclick();
                }
            };
        }
    }

    /**
     * Render the sidebar list of filters
     */
    function renderFilters() {
        var html = "";
        var calendarId;
        var cal;
        var isChecked;

        for (calendarId in calendarsConfig) {
            if (calendarsConfig.hasOwnProperty(calendarId)) {
                cal = calendarsConfig[calendarId];
                isChecked = activeFilters[calendarId] !== false;
                
                html += '<div class="filter-item">' +
                    '<label style="border-left: 5px solid ' + cal.color + '; padding-left: 8px;">' +
                    '<input type="checkbox" data-cal-id="' + LoftUtils.escapeHtml(calendarId) + '" ' + (isChecked ? 'checked' : '') + '> ' +
                    LoftUtils.escapeHtml(cal.name) +
                    '</label>' +
                    '</div>';
            }
        }

        LoftUtils.setHtml("calendar-filter-list", html || '<div class="no-calendars">Aucun agenda configuré</div>');
        bindFilterEvents();
    }

    /**
     * Bind checkbox change events for calendar filtering
     */
    function bindFilterEvents() {
        var checkboxes = document.querySelectorAll("#calendar-filter-list input[type='checkbox']");
        var i;

        for (i = 0; i < checkboxes.length; i++) {
            checkboxes[i].onchange = function () {
                var calId = this.getAttribute("data-cal-id");
                activeFilters[calId] = this.checked;
                renderWeekGrid();
            };
        }
    }

    /**
     * Render the main week grid (7 days)
     */
    function renderWeekGrid() {
        var html = "";
        var i;
        var dayDate;
        var dayStr;
        var isToday;
        var dayEvents;
        var j;
        var evt;
        var timeLabel;
        var todayStr = formatDateYYYYMMDD(new Date());

        // Display current week range in header
        var sundayDate = new Date(currentWeekMonday.getTime());
        sundayDate.setDate(sundayDate.getDate() + 6);
        
        var rangeText = "Semaine du " + formatDateHuman(currentWeekMonday) + " au " + formatDateHuman(sundayDate);
        LoftUtils.setHtml("calendar-week-range", rangeText);

        // Generate columns for Monday to Sunday (7 days)
        for (i = 0; i < 7; i++) {
            dayDate = new Date(currentWeekMonday.getTime());
            dayDate.setDate(dayDate.getDate() + i);
            dayStr = formatDateYYYYMMDD(dayDate);
            
            // Check if this column represents today
            isToday = (dayStr === todayStr);
            
            // Filter and gather active events for this day
            dayEvents = [];
            for (j = 0; j < eventsData.length; j++) {
                evt = eventsData[j];
                
                // Skip if this calendar is unchecked in filters
                if (activeFilters[evt.calendarId] === false) {
                    continue;
                }
                
                if (isEventOnDay(evt, dayStr)) {
                    dayEvents.push(evt);
                }
            }

            // Start day column container
            html += '<div class="calendar-day-column' + (isToday ? ' today' : '') + '">' +
                '<div class="calendar-day-header">' +
                '<span class="day-num">' + dayDate.getDate() + '</span>' +
                '<span class="day-name">' + dayNamesShort[i] + '</span>' +
                '</div>' +
                '<div class="calendar-day-events">';

            if (dayEvents.length === 0) {
                html += '<div class="no-events">Aucun événement</div>';
            } else {
                for (j = 0; j < dayEvents.length; j++) {
                    evt = dayEvents[j];
                    timeLabel = formatEventTime(evt);

                    html += '<div class="calendar-event-item" role="button" tabindex="0" data-event-index="' + eventsData.indexOf(evt) + '" style="border-left: 4px solid ' + (evt.calendarColor || '#cbd5e0') + ';">' +
                        '<div class="event-time">' + LoftUtils.escapeHtml(timeLabel) + '</div>' +
                        '<div class="event-summary">' + LoftUtils.escapeHtml(evt.summary || '(Sans titre)') + '</div>';

                    if (evt.location) {
                        html += '<div class="event-location" title="' + LoftUtils.escapeHtml(evt.location) + '">📍 ' + LoftUtils.escapeHtml(evt.location) + '</div>';
                    }

                    html += '</div>';
                }
            }

            html += '</div></div>'; // end of calendar-day-events and calendar-day-column
        }

        LoftUtils.setHtml("calendar-week-grid", html);
        bindEventItems();
    }

    /**
     * Fetch calendar events from the PHP API for the current week range
     */
    function fetchEvents() {
        LoftUtils.setHtml("calendar-week-grid", '<div class="loading-grid">Chargement des événements de la semaine...</div>');

        var startStr = formatDateYYYYMMDD(currentWeekMonday);
        var sundayDate = new Date(currentWeekMonday.getTime());
        sundayDate.setDate(sundayDate.getDate() + 6);
        var endStr = formatDateYYYYMMDD(sundayDate);

        var url = "backend/api/calendar.php?start=" + startStr + "&end=" + endStr;

        LoftApi.get(url, function (response) {
            if (!response.success) {
                var errMsg = response.error ? response.error.message : "Erreur inconnue";
                var warningHtml = "";
                var warningIndex;

                if (response.data && response.data.warnings) {
                    warningHtml = "<ul>";
                    for (warningIndex = 0; warningIndex < response.data.warnings.length; warningIndex++) {
                        warningHtml += "<li>" +
                            LoftUtils.escapeHtml(response.data.warnings[warningIndex].calendarId) +
                            ": " +
                            LoftUtils.escapeHtml(response.data.warnings[warningIndex].message) +
                            "</li>";
                    }
                    warningHtml += "</ul>";
                }

                LoftUtils.setHtml("calendar-week-grid", 
                    '<div class="error-grid">' +
                    '<h3>Impossible de charger l\'agenda</h3>' +
                    '<p>' + LoftUtils.escapeHtml(errMsg) + '</p>' +
                    warningHtml +
                    '<button id="calendar-retry-btn" class="calendar-nav-btn">Réessayer</button>' +
                    '</div>'
                );
                
                var retryBtn = document.getElementById("calendar-retry-btn");
                if (retryBtn) {
                    retryBtn.onclick = function () {
                        fetchEvents();
                    };
                }
                return;
            }

            eventsData = response.data.events || [];
            calendarsConfig = response.data.calendars || {};

            if (response.data.warnings && response.data.warnings.length > 0) {
                renderCalendarWarnings(response.data.warnings);
            }

            // Initialize active filters mapping if not already initialized
            var calId;
            for (calId in calendarsConfig) {
                if (calendarsConfig.hasOwnProperty(calId)) {
                    if (activeFilters[calId] === undefined) {
                        activeFilters[calId] = true;
                    }
                }
            }

            renderFilters();
            renderWeekGrid();
        });
    }

    function renderCalendarWarnings(warnings) {
        var html = '<div class="calendar-warnings"><strong>Agenda partiellement chargé</strong><br>';
        var i;

        for (i = 0; i < warnings.length; i++) {
            html += LoftUtils.escapeHtml(warnings[i].calendarId) + ': ' +
                LoftUtils.escapeHtml(warnings[i].message) + '<br>';
        }

        html += '</div>';
        var container = document.getElementById("calendar-week-range");
        if (container) {
            container.innerHTML = container.innerHTML + html;
        }
    }

    /**
     * Bind the top navigation buttons (Prev, Today, Next)
     */
    function bindNavigation() {
        var prevBtn = document.getElementById("calendar-prev-week");
        var nextBtn = document.getElementById("calendar-next-week");
        var todayBtn = document.getElementById("calendar-today");

        if (prevBtn) {
            prevBtn.onclick = function () {
                currentWeekMonday.setDate(currentWeekMonday.getDate() - 7);
                fetchEvents();
            };
        }

        if (nextBtn) {
            nextBtn.onclick = function () {
                currentWeekMonday.setDate(currentWeekMonday.getDate() + 7);
                fetchEvents();
            };
        }

        if (todayBtn) {
            todayBtn.onclick = function () {
                currentWeekMonday = getMonday(new Date());
                fetchEvents();
            };
        }
    }

    /**
     * Module Entry Point
     */
    function init() {
        // Compute the Monday of the current week on start
        currentWeekMonday = getMonday(new Date());

        // Bind UI events
        bindNavigation();
        bindEventModal();

        // Fetch and show the current week
        fetchEvents();
    }

    if (!global.LoftModules) {
        global.LoftModules = {};
    }

    global.LoftModules.calendar = {
        init: init
    };

}(window));
