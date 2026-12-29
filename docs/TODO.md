# Loft Station - Roadmap

## Phase 1 - Fondations

- [x] Serveur Web Station opérationnel
- [x] Affichage sur iPad
- [x] Mode plein écran
- [x] Navigation de base
- [x] Correction compatibilité Safari iOS 9
- [X] Architecture modulaire
- [x] Routeur
- [x] Gestionnaire API
- [?] Gestion globale des erreurs
- [?] Cache busting / versions

## Phase 2 - Accueil

- [x] Design du tableau de bord
- [x] Horloge
- [ ] Date dédiée
- [x] Résumé météo
- [x] Prochains événements
- [x] Photo du jour

## Phase 3 - Météo

- [x] Connexion Open-Meteo
- [x] Cache serveur
- [x] Météo actuelle
- [x] Prévisions 6h-22h
- [x] Prévisions 7 jours
- [x] Icônes météo locales
- [x] Qualité de l'air et vent dans les conditions actuelles
- [x] Histogramme des précipitations à 15 minutes sur 24 heures
- [ ] Gestion hors connexion Internet
- [x] Gestion des précipitations pour les 24 prochaines heures en histogramme 15 minutes avec AROME France

## Phase 4 - Photos

- [x] Scanner le partage photo
- [x] Index SQLite
- [x] Génération miniatures
- [x] Diaporama aléatoire
- [x] Visionneuse
- [x] Navigation précédent / suivant
- [x] Arborescence des dossiers
- [x] Réindexation automatique

## Phase 5 - Google Calendar

- [x] Projet Google Cloud (Configuration Compte de Service ou Clé API)
- [x] OAuth (Jeton d'accès via signature JWT RS256 côté serveur)
- [x] Liste des agendas (Configuration multi-agendas dynamique)
- [x] Vue semaine (Affichage 7 jours optimisé iPad mini 1)
- [x] Filtres agendas (Filtrage interactif à la volée sur la vue)
- [x] Semaine précédente / suivante (Navigation dynamique)
- [x] Cache (Système de cache JSON ultra rapide)

## Phase 6 - Assistant IA

- [x] Interface de chat
- [x] Backend sécurisé
- [ ] OpenAI
- [x] Historique de conversation
- [x] Gemini
- [ ] Claude
- [x] Sélection du modèle
- [ ] Limites de consommation
- [x] Fichiers téléchargeables et envoi par mail
- [x] Aperçu PDF intégré

## Phase 7 - Caméra

- [x] Onglet Caméra
- [x] Flux live D-Link via proxy PHP
- [x] Liste des archives MP4 sur 7 jours
- [x] Navigation par date et période AM/PM
- [x] Lecture des archives sur l'iPad
- [ ] Configurer les identifiants live de la caméra

## Phase 8 - Domotique

- [ ] Étudier Home Assistant
- [ ] Intégration Roborock
- [ ] État du robot
- [ ] Batterie
- [ ] Démarrer / pause / retour base
- [ ] Nettoyage par pièce

## Phase 9 - Finitions

- [ ] Paramètres
- [ ] Mode écran de veille photo
- [ ] Gestion réveil après veille
- [ ] Journal d'erreurs
- [ ] Sauvegarde configuration
- [x] Documentation des modules livrés