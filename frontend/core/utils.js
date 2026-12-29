(function (global) {

    function byId(id) {
        return document.getElementById(id);
    }

    function setHtml(id, html) {
        var element = byId(id);

        if (element) {
            element.innerHTML = html;
        }
    }

    function escapeHtml(text) {
        var div = document.createElement("div");
        div.appendChild(document.createTextNode(text));
        return div.innerHTML;
    }

    global.LoftUtils = {
        byId: byId,
        setHtml: setHtml,
        escapeHtml: escapeHtml
    };

}(window));