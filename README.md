# Offline

Application Android : survie, santé, cartes, météo et outils pratiques qui fonctionnent sans réseau.

Ce dépôt contient le code de chaque version publiée (licence GNU GPL 3.0, fichier LICENSE) et les versions installables (Releases). L'application lit `version.json` et `annonces.json` pour proposer ses mises à jour et ses annonces.

Compilation : `node tools/build-content.mjs`, puis `gradle assembleRelease` (Gradle 8.9, JDK 17).
