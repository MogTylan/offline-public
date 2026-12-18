> Offline est créé par Technomade.

## Origine

Le contenu de l'encyclopédie Survie s'appuie sur le document FM 3-05.70 de l'armée américaine.

Offline :

* traduit l'ensemble des chapitres en français, convertit les mesures dans le système métrique et adapte le contenu au contexte français et européen, en s'appuyant sur des sources officielles ;
* n'accède à internet que pour vérifier ses mises à jour au démarrage, pour télécharger les prévisions météo et les taux de change (automatiquement la première fois, puis à votre demande), pour installer les applications externes pour télécharger les lieux utiles autour de vous (OpenStreetMap, à l'ouverture et à votre demande), pour rechercher une adresse à votre demande (Base Adresse Nationale) et pour corriger le dénivelé d'une trace avec le relief de l'IGN, à la fin de la rando. Le contenu reste entièrement hors ligne ;
* ajoute la recherche, les favoris, les listes à cocher et le mode nuit.

Les illustrations proviennent du manuel d'origine : certaines contiennent encore du texte en anglais.

## Météo

Les prévisions viennent d'[Open-Meteo](https://open-meteo.com/), sous licence CC BY 4.0. Pour les obtenir, Offline envoie votre position arrondie au kilomètre, ou celle des villes et des points du trajet demandés. La recherche de villes utilise les données de [GeoNames](https://www.geonames.org/) (CC BY 4.0). La tendance du baromètre suit les seuils du [glossaire marin du Met Office](https://weather.metoffice.gov.uk/guides/coast-and-sea/glossary) : variation de pression sur les trois dernières heures.

Les taux de change sont les taux de référence de la [Banque centrale européenne](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.fr.html).

Les photos de l'alphabet de la langue des signes française sont de Clairette, publiées sur [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:French_manual_alphabet) sous licence CC BY-SA. Le code morse suit la recommandation UIT-R M.1677-1.

## Lieux autour de moi

Les lieux utiles de la page Carte (eau, secours, abris, ravitaillement) proviennent d'[OpenStreetMap](https://www.openstreetmap.org/copyright) : © contributeurs OpenStreetMap, données sous licence ODbL. Ils sont obtenus par le service [Overpass](https://overpass-api.de/), en envoyant votre position pour délimiter un rayon de 15 km.

## Stock

Les noms et catégories des produits du stock proviennent d'[Open Food Facts](https://fr.openfoodfacts.org/), base de données libre sous licence [ODbL](https://opendatacommons.org/licenses/odbl/1-0/), © contributeurs Open Food Facts. Offline n'envoie que le code-barres, à votre demande et s'il y a du réseau. Les codes-barres sont lus avec [ZXing](https://github.com/zxing/zxing) (Apache 2.0).

## Autour de moi

- **Risques** : [Géorisques](https://www.georisques.gouv.fr/) (ministère de la Transition écologique, BRGM). Votre position, arrondie au kilomètre, est envoyée pour délimiter la recherche.
- **Ressources autour de moi** : [OpenStreetMap](https://www.openstreetmap.org/copyright), © contributeurs OpenStreetMap, ODbL, par le service Overpass, avec votre position arrondie au kilomètre ; ruptures de carburant : [prix-carburants.gouv.fr](https://www.prix-carburants.gouv.fr/) (ministère de l'Économie, licence ouverte).
- **Observatoire national** : RTE (éCO2mix et Ecowatt, par [ODRE](https://odre.opendatasoft.com/)), ministère de l'Économie (carburants, [RappelConso](https://rappel.conso.gouv.fr/)), [VigiEau](https://vigieau.gouv.fr/), [Vigicrues](https://www.vigicrues.gouv.fr/) et [Météo-France](https://vigilance.meteofrance.fr/) (vigilance, archive data.gouv.fr), sous licence ouverte. Seuls VigiEau et Géorisques (pour trouver votre commune) reçoivent votre position, arrondie au kilomètre ; VigiEau la reçoit aussi lors de la vérification horaire des alertes.
- **Carte des départements** (vigilance météo) : contours d'après [IGN Admin Express](https://geoservices.ign.fr/adminexpress), [Licence ouverte](https://www.etalab.gouv.fr/licence-ouverte-open-licence), simplifiés par [france-geojson](https://github.com/gregoiredavid/france-geojson).

## Applications externes

CoMaps, F-Droid, LocalSend et Meshtastic sont des applications libres indépendantes d'Offline. Offline les télécharge depuis le dépôt officiel de F-Droid. Premiers Secours, de la Fédération internationale des sociétés de la Croix-Rouge et du Croissant-Rouge (IFRC), bitchat (domaine public), Merlin Bird ID (Cornell Lab of Ornithology), Seek (iNaturalist) et SkyView Lite (Terminal Eleven) s'installent depuis Google Play.

La distance de la foudre suit [info.gouv.fr](https://www.info.gouv.fr/actualite/orages-comment-se-proteger) et l'[IRM](https://www.meteo.be/fr/infos/actualite/comment-se-proteger-de-la-foudre).

## Licence

Offline est un logiciel libre distribué sous licence GNU GPL version 3 : vous pouvez l'utiliser, l'étudier, la modifier et la redistribuer selon les termes de cette licence.

## Encyclopédies

Les articles de l'encyclopédie médicale et de l'encyclopédie de l'autonomie proviennent de Wikipédia en français. Ils sont distribués sous licence Creative Commons Attribution – Partage dans les mêmes conditions 4.0 (CC BY-SA 4.0). Leurs auteurs sont les contributeurs de Wikipédia, dont la liste figure dans l'historique de chaque article sur fr.wikipedia.org.

Chaque article indique en bas de page son titre sur Wikipédia et la version utilisée. Les tableaux, les images, les notes et les références ont été retirés. La mention « modifié » signale un article dont un passage a été corrigé.

## Cartes

Le plan, les courbes de niveau et les photos aériennes de l'outil Carte proviennent de l'IGN (Plan IGN, Courbes de niveau, BD ORTHO), sous Licence Ouverte Etalab. Les adresses recherchées viennent de la Base Adresse Nationale, sous Licence Ouverte Etalab. La carte est dessinée avec MapLibre GL JS, logiciel libre sous licence BSD. La traduction utilise le moteur de traduction de Firefox (Mozilla, projet Bergamot), logiciel libre sous licence MPL 2.0, et ses modèles de langue. La lecture de texte sur photo utilise Tesseract et Tesseract.js, logiciels libres sous licence Apache 2.0, et leurs données de langue.

## Ciel

Les étoiles, les tracés et les noms des constellations de l'outil Ciel viennent de [d3-celestial](https://github.com/ofrohn/d3-celestial), © 2015 Olaf Frohn, sous licence BSD (3 clauses) ; les étoiles proviennent du catalogue Hipparcos (XHIP, Anderson et Francis, 2012), les tracés et les noms des constellations de l'Union astronomique internationale. La position des planètes utilise les éléments orbitaux approchés publiés par le JPL (NASA), celle du soleil et de la lune des formules d'astronomie classiques (J. Meeus). Licence de d3-celestial :

> Copyright (c) 2015, Olaf Frohn. All rights reserved.
>
> Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:
>
> 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
> 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
> 3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.
>
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## Police

La police Atkinson Hyperlegible Next est © 2020-2024 The Atkinson Hyperlegible Next Project Authors (Braille Institute of America), distribuée sous licence SIL Open Font License 1.1 (texte joint dans l'application, `fonts/OFL.txt`).

## Icônes

Les icônes proviennent de [Remix Icon](https://remixicon.com/) 4.5.0, © Remix Design, sous licence Apache 2.0. Celles de la lampe torche, du niveau à bulle, du morse, du kit d'urgence et de la météo sont dessinées pour Offline dans le même style.

## Avertissement

Ce manuel est un document d'information. Il ne remplace ni une formation aux premiers secours, ni l'avis d'un médecin, ni les consignes des autorités. En cas d'urgence, appelez le **112**.

Version {{VERSION}}
