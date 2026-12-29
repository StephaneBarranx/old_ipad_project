(function (global) {

    /*
     * =========================================================
     * ETAT GENERAL
     * =========================================================
     */

    var photos = [];
    var currentIndex = 0;

    var timer = null;
    var DISPLAY_DURATION = 15000;

    /*
     * Diaporama
     */

    var imageA = null;
    var imageB = null;

    var visibleImage = null;
    var hiddenImage = null;

    var loadingElement = null;
    var slideshowElement = null;

    /*
     * Explorateur
     */

    var browserElement = null;
    var browserImage = null;

    var browserPrev = null;
    var browserNext = null;
    var browserBack = null;

    var browserInfo = null;
    var browserLoading = null;

    var browserMode = false;

    var browserPhotos = [];
    var browserIndex = 0;

    var currentBrowserFolder = "";

    /*
     * Arborescence
     */

    var treeContent = null;
    var treeLoaded = false;


    /*
     * =========================================================
     * OUTILS
     * =========================================================
     */

    function getPhotoUrl(photo) {

        return (
            "backend/api/photo.php?id=" +
            encodeURIComponent(photo.id)
        );
    }


    function stopTimer() {

        if (timer) {

            clearTimeout(timer);

            timer = null;
        }
    }


    function showError(message) {

        if (!loadingElement) {
            return;
        }

        loadingElement.style.display = "block";
        loadingElement.innerHTML = message;
    }


    /*
     * =========================================================
     * DIAPORAMA
     * =========================================================
     */

    function scheduleNext() {

        stopTimer();

        if (browserMode) {
            return;
        }

        timer = setTimeout(
            showNextPhoto,
            DISPLAY_DURATION
        );
    }


    function prepareNextPhoto() {

        var nextIndex;

        nextIndex = currentIndex + 1;

        if (nextIndex >= photos.length) {
            return;
        }

        hiddenImage.onload = function () {
            /*
             * Photo suivante préchargée.
             */
        };

        hiddenImage.onerror = function () {

            hiddenImage.removeAttribute(
                "src"
            );
        };

        hiddenImage.src =
            getPhotoUrl(
                photos[nextIndex]
            );
    }


    function showFirstPhoto() {

        var photo;

        if (
            !photos ||
            photos.length === 0
        ) {
            return;
        }

        photo = photos[currentIndex];

        visibleImage.onload = function () {

            loadingElement.style.display =
                "none";

            visibleImage.className =
                "photos-image " +
                "photos-image-visible";

            prepareNextPhoto();

            scheduleNext();
        };

        visibleImage.onerror = function () {

            currentIndex =
                currentIndex + 1;

            if (
                currentIndex <
                photos.length
            ) {

                visibleImage.src =
                    getPhotoUrl(
                        photos[currentIndex]
                    );

            } else {

                loadPhotos();
            }
        };

        visibleImage.src =
            getPhotoUrl(photo);
    }


    function showNextPhoto() {

        var nextIndex;
        var oldVisible;

        nextIndex =
            currentIndex + 1;

        if (
            nextIndex >=
            photos.length
        ) {

            loadPhotos();

            return;
        }

        /*
         * Attendre que la photo suivante
         * soit réellement préchargée.
         */

        if (
            !hiddenImage.src ||
            !hiddenImage.complete
        ) {

            timer = setTimeout(
                showNextPhoto,
                500
            );

            return;
        }

        /*
         * Fondu.
         */

        hiddenImage.className =
            "photos-image " +
            "photos-image-visible";

        visibleImage.className =
            "photos-image";

        /*
         * Inversion des deux IMG.
         */

        oldVisible =
            visibleImage;

        visibleImage =
            hiddenImage;

        hiddenImage =
            oldVisible;

        currentIndex =
            nextIndex;

        prepareNextPhoto();

        scheduleNext();
    }


    function loadPhotos() {

        stopTimer();

        if (loadingElement) {

            loadingElement.style.display =
                "block";

            loadingElement.innerHTML =
                "Chargement des photos...";
        }

        LoftApi.get(
            "backend/api/photos-random.php?count=20",

            function (response) {

                if (
                    !response ||
                    !response.success ||
                    !response.data ||
                    !response.data.photos ||
                    response.data.photos.length === 0
                ) {

                    showError(
                        "Impossible de charger les photos."
                    );

                    return;
                }

                photos =
                    response.data.photos;

                currentIndex = 0;

                imageA.className =
                    "photos-image";

                imageB.className =
                    "photos-image";

                imageA.removeAttribute(
                    "src"
                );

                imageB.removeAttribute(
                    "src"
                );

                visibleImage =
                    imageA;

                hiddenImage =
                    imageB;

                showFirstPhoto();
            }
        );
    }


    /*
     * =========================================================
     * INDICATEUR DE CHARGEMENT EXPLORATEUR
     * =========================================================
     */

    function showBrowserLoading() {

        if (!browserLoading) {
            return;
        }

        browserLoading.style.display =
            "block";
    }


    function hideBrowserLoading() {

        if (!browserLoading) {
            return;
        }

        browserLoading.style.display =
            "none";
    }


    /*
     * =========================================================
     * AFFICHAGE D'UNE PHOTO DANS L'EXPLORATEUR
     * =========================================================
     */

    function showBrowserPhoto() {

        var photo;

        if (
            !browserPhotos ||
            browserPhotos.length === 0
        ) {
            return;
        }

        if (
            browserIndex < 0 ||
            browserIndex >=
                browserPhotos.length
        ) {
            return;
        }

        photo =
            browserPhotos[browserIndex];

        showBrowserLoading();

        browserImage.onload =
            function () {

                hideBrowserLoading();
            };

        browserImage.onerror =
            function () {

                hideBrowserLoading();

                if (browserInfo) {

                    browserInfo.innerHTML =
                        "Erreur de chargement " +
                        "de la photo.";
                }
            };

        browserImage.src =
            getPhotoUrl(photo);

        if (browserInfo) {

            browserInfo.innerHTML =
                (photo.folder || "") +
                "<br>" +
                (photo.name || "");
        }

        updateBrowserButtons();
    }


    function showPreviousBrowserPhoto() {

        if (browserIndex <= 0) {
            return;
        }

        browserIndex =
            browserIndex - 1;

        showBrowserPhoto();
    }


    function showNextBrowserPhoto() {

        if (
            browserIndex >=
            browserPhotos.length - 1
        ) {
            return;
        }

        browserIndex =
            browserIndex + 1;

        showBrowserPhoto();
    }


    function updateBrowserButtons() {

        if (browserPrev) {

            browserPrev.disabled =
                browserIndex <= 0;
        }

        if (browserNext) {

            browserNext.disabled =
                browserIndex >=
                browserPhotos.length - 1;
        }
    }


    /*
     * =========================================================
     * OUVERTURE DE L'EXPLORATEUR DEPUIS LE DIAPORAMA
     * =========================================================
     */

    function openBrowser() {

        var selectedPhoto;
        var url;

        if (
            !photos ||
            photos.length === 0
        ) {
            return;
        }

        selectedPhoto =
            photos[currentIndex];

        if (!selectedPhoto) {
            return;
        }

        browserMode = true;

        stopTimer();

        currentBrowserFolder =
            selectedPhoto.folder || "";

        slideshowElement.style.display =
            "none";

        browserElement.style.display =
            "block";

        /*
         * Afficher immédiatement la photo
         * déjà visible dans le diaporama.
         */

        browserPhotos = [
            selectedPhoto
        ];

        browserIndex = 0;

        showBrowserPhoto();

        /*
         * Charger l'arborescence.
         */

        loadTreeRoot();

        if (
            treeLoaded &&
            currentBrowserFolder
        ) {

            openTreePath(
                currentBrowserFolder
            );
        }

        /*
         * Charger ensuite une fenêtre
         * de photos autour de la photo
         * sélectionnée.
         */

        url =
            "backend/api/photos-around.php" +
            "?id=" +
            encodeURIComponent(
                selectedPhoto.id
            ) +
            "&radius=50";

        LoftApi.get(
            url,

            function (response) {

                if (
                    !response ||
                    !response.success ||
                    !response.data ||
                    !response.data.photos
                ) {
                    return;
                }

                browserPhotos =
                    response.data.photos;

                browserIndex =
                    response.data.selectedIndex;

                if (
                    browserIndex < 0 ||
                    browserIndex >=
                        browserPhotos.length
                ) {

                    browserPhotos = [
                        selectedPhoto
                    ];

                    browserIndex = 0;
                }

                showBrowserPhoto();
            }
        );
    }


    function closeBrowser() {

        browserMode = false;

        browserPhotos = [];
        browserIndex = 0;

        hideBrowserLoading();

        browserElement.style.display =
            "none";

        slideshowElement.style.display =
            "block";

        scheduleNext();
    }


    /*
     * =========================================================
     * CHARGEMENT DES PHOTOS D'UN DOSSIER CLIQUE
     * =========================================================
     */

    function loadBrowserFolder(
        folderPath
    ) {

        var url;

        if (!folderPath) {
            return;
        }

        showBrowserLoading();

        url =
            "backend/api/photos-folder.php" +
            "?folder=" +
            encodeURIComponent(
                folderPath
            ) +
            "&limit=200&offset=0";

        LoftApi.get(
            url,

            function (response) {

                if (
                    !response ||
                    !response.success ||
                    !response.data ||
                    !response.data.photos
                ) {

                    hideBrowserLoading();

                    if (browserInfo) {

                        browserInfo.innerHTML =
                            "Impossible de charger " +
                            "ce dossier.";
                    }

                    return;
                }

                browserPhotos =
                    response.data.photos;

                if (
                    !browserPhotos ||
                    browserPhotos.length === 0
                ) {

                    hideBrowserLoading();

                    if (browserInfo) {

                        browserInfo.innerHTML =
                            folderPath +
                            "<br>" +
                            "Aucune photo directement " +
                            "dans ce dossier.";
                    }

                    browserImage.removeAttribute(
                        "src"
                    );

                    browserIndex = 0;

                    updateBrowserButtons();

                    return;
                }

                browserIndex = 0;

                showBrowserPhoto();
            }
        );
    }


    /*
     * =========================================================
     * SELECTION VISUELLE D'UN DOSSIER
     * =========================================================
     */

    function highlightTreeFolder(
        folderPath
    ) {

        var rows;
        var i;
        var path;

        currentBrowserFolder =
            folderPath || "";

        rows =
            document.querySelectorAll(
                ".photos-tree-row"
            );

        for (
            i = 0;
            i < rows.length;
            i = i + 1
        ) {

            path =
                rows[i].getAttribute(
                    "data-folder-path"
                );

            if (
                path ===
                currentBrowserFolder
            ) {

                rows[i].className =
                    "photos-tree-row " +
                    "photos-tree-row-selected";

            } else {

                rows[i].className =
                    "photos-tree-row";
            }
        }
    }


    function selectTreeFolder(
        folderPath
    ) {

        highlightTreeFolder(
            folderPath
        );

        loadBrowserFolder(
            folderPath
        );
    }


    /*
     * =========================================================
     * CHARGEMENT RACINE DE L'ARBORESCENCE
     * =========================================================
     */

    function loadTreeRoot() {

        if (!treeContent) {
            return;
        }

        if (treeLoaded) {

            if (currentBrowserFolder) {

                openTreePath(
                    currentBrowserFolder
                );
            }

            return;
        }

        treeContent.innerHTML =
            "Chargement...";

        LoftApi.get(
            "backend/api/photo-folders.php",

            function (response) {

                var debugText;

                if (!response) {

                    treeContent.innerHTML =
                        "Erreur : aucune réponse";

                    return;
                }

                /*
                * Affichage temporaire du contenu
                * reçu pour diagnostic.
                */

                try {

                    debugText =
                        JSON.stringify(response);

                } catch (e) {

                    debugText =
                        "JSON.stringify impossible";
                }

                if (!response.success) {

                    treeContent.innerHTML =
                        "Erreur API : " +
                        debugText;

                    return;
                }

                if (!response.data) {

                    treeContent.innerHTML =
                        "Erreur : data absent<br>" +
                        debugText;

                    return;
                }

                if (!response.data.folders) {

                    treeContent.innerHTML =
                        "Erreur : folders absent<br>" +
                        debugText;

                    return;
                }

                treeContent.innerHTML =
                    "";

                renderTreeFolders(
                    response.data.folders,
                    treeContent,
                    0
                );

                treeLoaded = true;

                if (currentBrowserFolder) {

                    openTreePath(
                        currentBrowserFolder
                    );
                }
            }
        );
    }


    /*
     * =========================================================
     * CREATION DE L'ARBORESCENCE
     * =========================================================
     */

    function renderTreeFolders(
        folders,
        container,
        level
    ) {

        var i;

        for (
            i = 0;
            i < folders.length;
            i = i + 1
        ) {

            createTreeFolder(
                folders[i],
                container,
                level
            );
        }
    }


    function createTreeFolder(
        folder,
        container,
        level
    ) {

        var wrapper;
        var row;
        var toggle;
        var name;
        var children;

        wrapper =
            document.createElement(
                "div"
            );

        row =
            document.createElement(
                "div"
            );

        row.className =
            "photos-tree-row";

        row.style.paddingLeft =
            (level * 14) +
            "px";

        row.setAttribute(
            "data-folder-path",
            folder.path
        );


        toggle =
            document.createElement(
                "span"
            );

        toggle.className =
            "photos-tree-toggle";


        if (folder.hasChildren) {

            toggle.innerHTML =
                "▶";

        } else {

            toggle.innerHTML =
                "";
        }


        name =
            document.createElement(
                "span"
            );

        name.className =
            "photos-tree-name";

        name.appendChild(
            document.createTextNode(
                folder.name
            )
        );


        children =
            document.createElement(
                "div"
            );

        children.className =
            "photos-tree-children";


        /*
         * Références internes :
         * évitent les recherches DOM fragiles.
         */

        row._toggleElement =
            toggle;

        row._childrenElement =
            children;


        row.appendChild(
            toggle
        );

        row.appendChild(
            name
        );

        wrapper.appendChild(
            row
        );

        wrapper.appendChild(
            children
        );

        container.appendChild(
            wrapper
        );


        /*
         * Tap sur le triangle :
         * ouvrir / fermer uniquement.
         */

        if (folder.hasChildren) {

            toggle.onclick =
                function (event) {

                    if (event) {

                        event.cancelBubble =
                            true;
                    }

                    toggleTreeFolder(
                        folder,
                        toggle,
                        children,
                        level
                    );
                };
        }


        /*
         * Tap sur le nom :
         * sélectionner et afficher
         * les photos du dossier.
         */

        name.onclick =
            function (event) {

                if (event) {

                    event.cancelBubble =
                        true;
                }

                selectTreeFolder(
                    folder.path
                );
            };
    }


    /*
     * =========================================================
     * OUVRIR / FERMER MANUELLEMENT UNE BRANCHE
     * =========================================================
     */

    function toggleTreeFolder(
        folder,
        toggle,
        children,
        level
    ) {

        if (
            children.getAttribute(
                "data-loaded"
            ) === "1"
        ) {

            if (
                children.className ===
                "photos-tree-children " +
                "photos-tree-children-open"
            ) {

                children.className =
                    "photos-tree-children";

                toggle.innerHTML =
                    "▶";

            } else {

                children.className =
                    "photos-tree-children " +
                    "photos-tree-children-open";

                toggle.innerHTML =
                    "▼";
            }

            return;
        }


        toggle.innerHTML =
            "…";


        LoftApi.get(

            "backend/api/photo-folders.php" +
            "?parent=" +
            encodeURIComponent(
                folder.path
            ),

            function (response) {

                if (
                    !response ||
                    !response.success ||
                    !response.data ||
                    !response.data.folders
                ) {

                    toggle.innerHTML =
                        "▶";

                    return;
                }

                children.innerHTML =
                    "";

                renderTreeFolders(
                    response.data.folders,
                    children,
                    level + 1
                );

                children.setAttribute(
                    "data-loaded",
                    "1"
                );

                children.className =
                    "photos-tree-children " +
                    "photos-tree-children-open";

                toggle.innerHTML =
                    "▼";
            }
        );
    }


    /*
     * =========================================================
     * OUVERTURE AUTOMATIQUE DU DOSSIER COURANT
     * =========================================================
     */

    function openTreePath(
        folderPath
    ) {

        var parts;

        if (!folderPath) {
            return;
        }

        parts =
            folderPath.split("/");

        openTreePathLevel(
            parts,
            0,
            ""
        );
    }


    function openTreePathLevel(
        parts,
        index,
        parentPath
    ) {

        var targetPath;
        var rows;
        var row;
        var i;
        var toggle;
        var children;

        if (
            index >= parts.length
        ) {

            highlightTreeFolder(
                parentPath
            );

            return;
        }


        if (parentPath === "") {

            targetPath =
                parts[index];

        } else {

            targetPath =
                parentPath +
                "/" +
                parts[index];
        }


        rows =
            document.querySelectorAll(
                ".photos-tree-row"
            );

        row = null;


        for (
            i = 0;
            i < rows.length;
            i = i + 1
        ) {

            if (
                rows[i].getAttribute(
                    "data-folder-path"
                ) === targetPath
            ) {

                row = rows[i];

                break;
            }
        }


        if (!row) {
            return;
        }


        /*
         * Dernier niveau :
         * surbrillance seulement.
         *
         * Ne pas recharger les photos :
         * on veut conserver la photo
         * sélectionnée dans le diaporama.
         */

        if (
            index ===
            parts.length - 1
        ) {

            highlightTreeFolder(
                targetPath
            );

            ensureTreeRowVisible(
                row
            );

            return;
        }


        toggle =
            row._toggleElement;

        children =
            row._childrenElement;


        if (!children) {
            return;
        }


        /*
         * Niveau déjà chargé.
         */

        if (
            children.getAttribute(
                "data-loaded"
            ) === "1"
        ) {

            children.className =
                "photos-tree-children " +
                "photos-tree-children-open";

            if (toggle) {

                toggle.innerHTML =
                    "▼";
            }

            openTreePathLevel(
                parts,
                index + 1,
                targetPath
            );

            return;
        }


        /*
         * Charger le niveau suivant.
         */

        if (toggle) {

            toggle.innerHTML =
                "…";
        }


        LoftApi.get(

            "backend/api/photo-folders.php" +
            "?parent=" +
            encodeURIComponent(
                targetPath
            ),

            function (response) {

                if (
                    !response ||
                    !response.success ||
                    !response.data ||
                    !response.data.folders
                ) {

                    if (toggle) {

                        toggle.innerHTML =
                            "▶";
                    }

                    return;
                }

                children.innerHTML =
                    "";

                renderTreeFolders(
                    response.data.folders,
                    children,
                    index + 1
                );

                children.setAttribute(
                    "data-loaded",
                    "1"
                );

                children.className =
                    "photos-tree-children " +
                    "photos-tree-children-open";

                if (toggle) {

                    toggle.innerHTML =
                        "▼";
                }

                openTreePathLevel(
                    parts,
                    index + 1,
                    targetPath
                );
            }
        );
    }


    function ensureTreeRowVisible(
        row
    ) {

        if (
            !row ||
            !row.scrollIntoView
        ) {
            return;
        }

        try {

            row.scrollIntoView(
                false
            );

        } catch (e) {

            row.scrollIntoView();
        }
    }


    /*
     * =========================================================
     * EVENEMENTS
     * =========================================================
     */

    function bindEvents() {

        slideshowElement.onclick =
            openBrowser;

        browserBack.onclick =
            closeBrowser;

        browserPrev.onclick =
            showPreviousBrowserPhoto;

        browserNext.onclick =
            showNextBrowserPhoto;
    }


    /*
     * =========================================================
     * INITIALISATION
     * =========================================================
     */

    function init() {

        imageA =
            document.getElementById(
                "photos-image-a"
            );

        imageB =
            document.getElementById(
                "photos-image-b"
            );

        loadingElement =
            document.getElementById(
                "photos-loading"
            );

        slideshowElement =
            document.getElementById(
                "photos-slideshow"
            );

        browserElement =
            document.getElementById(
                "photos-browser"
            );

        browserImage =
            document.getElementById(
                "photos-browser-image"
            );

        browserPrev =
            document.getElementById(
                "photos-browser-prev"
            );

        browserNext =
            document.getElementById(
                "photos-browser-next"
            );

        browserBack =
            document.getElementById(
                "photos-browser-back"
            );

        browserInfo =
            document.getElementById(
                "photos-browser-info"
            );

        browserLoading =
            document.getElementById(
                "photos-browser-loading"
            );

        /*
         * C'était précisément la ligne
         * qui avait été oubliée précédemment.
         */

        treeContent =
            document.getElementById(
                "photos-tree-content"
            );


        if (
            !imageA ||
            !imageB ||
            !loadingElement ||
            !slideshowElement ||
            !browserElement ||
            !browserImage ||
            !browserPrev ||
            !browserNext ||
            !browserBack ||
            !treeContent
        ) {

            return;
        }


        /*
         * Etat propre à chaque init.
         */

        browserMode = false;

        browserPhotos = [];
        browserIndex = 0;

        currentBrowserFolder = "";

        treeLoaded = false;

        treeContent.innerHTML =
            "Chargement...";


        bindEvents();

        loadPhotos();
    }


    /*
     * =========================================================
     * EXPORT MODULE
     * =========================================================
     */

    if (!global.LoftModules) {

        global.LoftModules = {};
    }

    global.LoftModules.photos = {
        init: init
    };

}(window));