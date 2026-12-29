(function () {

    function updateClock() {
        var d = new Date();
        var h = d.getHours();
        var m = d.getMinutes();

        if (h < 10) {
            h = "0" + h;
        }

        if (m < 10) {
            m = "0" + m;
        }

        document.getElementById("clock").innerHTML = h + ":" + m;
    }

    function init() {
        updateClock();

        setInterval(updateClock, 1000);

        LoftRouter.init();
    }

    init();

}());