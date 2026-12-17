package fr.offline.manuelsurvie;

// Version distribuée par F-Droid : F-Droid compile l'app et livre lui-même les mises à jour. La recette F-Droid
// (metadata/fr.offline.yml de fdroiddata) passe FDROID à true avant de compiler ; Offline ne cherche
// alors plus de nouvelle version sur GitHub et ne télécharge aucun APK de lui-même.
final class Distribution {
    static final boolean FDROID = false;

    private Distribution() { }
}
