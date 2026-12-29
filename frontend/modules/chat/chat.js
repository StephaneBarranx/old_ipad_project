(function (global) {

    var chatMessages = [];
    var chatFiles = [];
    var chatProviders = {};
    var defaultMailRecipient = "stephane.barranx@gmail.com";
    var generatingMessage = false;

    function setStatus(text, isError) {
        var element = document.getElementById("chat-status");
        if (element) {
            element.innerHTML = LoftUtils.escapeHtml(text);
            element.className = isError ? "chat-status error" : "chat-status";
        }
    }

    function getSelectedModel() {
        var select = document.getElementById("chat-model");
        var value = select ? select.value : "";
        var parts = value.split("|");
        return {
            provider: parts[0] || "gemini",
            model: parts[1] || ""
        };
    }

    function renderMessages() {
        var container = document.getElementById("chat-messages");
        var html = "";
        var i;
        var message;

        if (!container) {
            return;
        }

        if (chatMessages.length === 0) {
            container.innerHTML = '<div class="chat-empty">Posez votre première question.</div>';
            return;
        }

        for (i = 0; i < chatMessages.length; i++) {
            message = chatMessages[i];
            html += '<div class="chat-message ' + message.role + '">' +
                '<div class="chat-message-label">' + (message.role === "user" ? "Vous" : "Assistant") + '</div>' +
                '<div class="chat-message-content">' + formatMessage(message.content) + '</div>';

            if (message.files && message.files.length) {
                html += renderFiles(message.files);
            }

            html += '</div>';
        }

        if (generatingMessage) {
            html += '<div class="chat-message assistant chat-generating-message">' +
                '<div class="chat-message-label">Assistant</div>' +
                '<div class="chat-generating-dots"><span></span><span></span><span></span></div>' +
                '</div>';
        }

        container.innerHTML = html;
        bindFileActions();
        container.scrollTop = container.scrollHeight;
    }

    function formatMessage(text) {
        var safe = LoftUtils.escapeHtml(text || "");
        return safe.replace(/\n/g, "<br>");
    }

    function renderFiles(files) {
        var html = '<div class="chat-produced-files"><strong>Fichiers produits</strong>';
        var i;
        var file;
        var isPdf;

        for (i = 0; i < files.length; i++) {
            file = files[i];
            isPdf = file.preview || /\.pdf$/i.test(file.name || "");
            html += '<div class="chat-produced-file">' +
                '<span>' + LoftUtils.escapeHtml(file.name) + '</span>' +
                '<a href="' + LoftUtils.escapeHtml(file.url) + '" download> Télécharger</a>';
            if (isPdf) {
                html += '<button type="button" class="chat-pdf-open" data-file-url="' +
                    LoftUtils.escapeHtml(file.url) + '" data-file-name="' +
                    LoftUtils.escapeHtml(file.name) + '">Consulter</button>';
            }
            html += '<button type="button" class="chat-mail-file" data-file-token="' +
                LoftUtils.escapeHtml(file.token) + '" data-file-name="' +
                LoftUtils.escapeHtml(file.name) + '">Envoyer par mail</button></div>';
        }

        return html + '</div>';
    }

    function renderModelOptions() {
        var select = document.getElementById("chat-model");
        var providerId;
        var provider;
        var modelId;
        var firstValue = "";
        var html = "";

        if (!select) {
            return;
        }

        for (providerId in chatProviders) {
            if (!chatProviders.hasOwnProperty(providerId)) {
                continue;
            }
            provider = chatProviders[providerId];
            if (!provider.configured) {
                continue;
            }
            for (modelId in provider.models) {
                if (provider.models.hasOwnProperty(modelId)) {
                    if (!firstValue) {
                        firstValue = providerId + "|" + modelId;
                    }
                    html += '<option value="' + providerId + '|' + LoftUtils.escapeHtml(modelId) + '">' +
                        LoftUtils.escapeHtml(provider.label + " - " + provider.models[modelId]) + '</option>';
                }
            }
        }

        select.innerHTML = html || '<option value="">Aucun modèle configuré</option>';
        if (firstValue) {
            select.value = firstValue;
        }
    }

    function loadConfiguration() {
        LoftApi.get("backend/api/chat.php", function (response) {
            if (!response.success) {
                setStatus(response.error.message, true);
                return;
            }

            chatProviders = response.data.providers || {};
            defaultMailRecipient = response.data.defaultMailRecipient || defaultMailRecipient;
            document.getElementById("chat-mail-recipient").value = defaultMailRecipient;
            renderModelOptions();
            setStatus("Prêt");
        });
    }

    function sendMessage(event) {
        var input = document.getElementById("chat-input");
        var sendButton = document.getElementById("chat-send");
        var text = input ? input.value.replace(/^\s+|\s+$/g, "") : "";
        var selected;
        var outgoing;

        if (event) {
            event.preventDefault();
        }
        if (!text || !sendButton) {
            return;
        }

        selected = getSelectedModel();
        outgoing = chatMessages.slice(0);
        outgoing.push({ role: "user", content: text });
        chatMessages.push({ role: "user", content: text });
        renderMessages();
        input.value = "";
        sendButton.disabled = true;
        generatingMessage = true;
        setStatus("Réflexion en cours...");
        renderMessages();

        LoftApi.post("backend/api/chat.php", {
            provider: selected.provider,
            model: selected.model,
            messages: outgoing
        }, function (response) {
            var errorMessage;
            sendButton.disabled = false;
            generatingMessage = false;
            if (!response || !response.success) {
                response = response || {};
                errorMessage = response.error ? response.error.message : "Réponse serveur invalide.";
                chatMessages.push({ role: "assistant", content: "Erreur : " + errorMessage });
                setStatus(errorMessage, true);
                renderMessages();
                return;
            }

            chatMessages.push({
                role: "assistant",
                content: response.data.message,
                files: response.data.files || []
            });
            chatFiles = response.data.files || [];
            setStatus(response.data.provider + " / " + response.data.model);
            renderMessages();
        });
    }

    function showMailPanel(fileToken, fileName) {
        var panel = document.getElementById("chat-file-mail");
        var sendButton = document.getElementById("chat-mail-send");
        var status = document.getElementById("chat-mail-status");

        panel.className = "chat-file-mail";
        panel.setAttribute("data-file-token", fileToken);
        panel.setAttribute("data-file-name", fileName);
        sendButton.disabled = false;
        status.innerHTML = "Fichier sélectionné : " + LoftUtils.escapeHtml(fileName);
        panel.scrollIntoView(false);
    }

    function sendFileByMail() {
        var panel = document.getElementById("chat-file-mail");
        var recipient = document.getElementById("chat-mail-recipient").value;
        var status = document.getElementById("chat-mail-status");
        var sendButton = document.getElementById("chat-mail-send");

        sendButton.disabled = true;
        status.innerHTML = "Envoi...";
        LoftApi.post("backend/api/chat.php", {
            action: "email",
            token: panel.getAttribute("data-file-token"),
            fileName: panel.getAttribute("data-file-name"),
            recipient: recipient
        }, function (response) {
            sendButton.disabled = false;
            status.innerHTML = response.success
                ? "Fichier envoyé à " + LoftUtils.escapeHtml(response.data.sentTo)
                : LoftUtils.escapeHtml(response.error.message);
        });
    }

    function openPdf(url, name) {
        var modal = document.getElementById("chat-pdf-modal");
        var frame = document.getElementById("chat-pdf-frame");
        document.getElementById("chat-pdf-title").innerHTML = LoftUtils.escapeHtml(name);
        frame.src = url;
        modal.className = "chat-pdf-modal is-open";
        modal.setAttribute("aria-hidden", "false");
    }

    function closePdf() {
        var modal = document.getElementById("chat-pdf-modal");
        var frame = document.getElementById("chat-pdf-frame");
        modal.className = "chat-pdf-modal";
        modal.setAttribute("aria-hidden", "true");
        frame.src = "about:blank";
    }

    function bindFileActions() {
        var mailButtons = document.querySelectorAll(".chat-mail-file");
        var pdfButtons = document.querySelectorAll(".chat-pdf-open");
        var i;

        for (i = 0; i < mailButtons.length; i++) {
            mailButtons[i].onclick = function () {
                showMailPanel(this.getAttribute("data-file-token"), this.getAttribute("data-file-name"));
            };
        }
        for (i = 0; i < pdfButtons.length; i++) {
            pdfButtons[i].onclick = function () {
                openPdf(this.getAttribute("data-file-url"), this.getAttribute("data-file-name"));
            };
        }
    }

    function bindEvents() {
        document.getElementById("chat-form").onsubmit = sendMessage;
        document.getElementById("chat-input").onkeyup = updateClearButton;
        document.getElementById("chat-input").oninput = updateClearButton;
        document.getElementById("chat-clear").onclick = clearInput;
        document.getElementById("chat-new-conversation").onclick = startNewConversation;
        document.getElementById("chat-mail-send").onclick = sendFileByMail;
        document.getElementById("chat-pdf-close").onclick = closePdf;
        document.getElementsByClassName("chat-pdf-backdrop")[0].onclick = closePdf;
        document.onkeydown = function (event) {
            event = event || window.event;
            if (event.keyCode === 27) {
                closePdf();
            }
        };
    }

    function updateClearButton() {
        var input = document.getElementById("chat-input");
        var clearButton = document.getElementById("chat-clear");
        clearButton.className = input.value ? "chat-clear-button is-visible" : "chat-clear-button";
    }

    function clearInput() {
        var input = document.getElementById("chat-input");
        input.value = "";
        updateClearButton();
        input.focus();
    }

    function startNewConversation() {
        chatMessages = [];
        chatFiles = [];
        generatingMessage = false;
        document.getElementById("chat-file-mail").className = "chat-file-mail is-hidden";
        renderMessages();
        setStatus("Nouvelle discussion");
    }

    function init() {
        chatMessages = [];
        chatFiles = [];
        bindEvents();
        renderMessages();
        updateClearButton();
        loadConfiguration();
    }

    if (!global.LoftModules) {
        global.LoftModules = {};
    }

    global.LoftModules.chat = {
        init: init
    };

}(window));
