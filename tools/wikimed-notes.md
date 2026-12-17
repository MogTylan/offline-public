## Sections retirées à la récupération

Notes, références, bibliographie, « Voir aussi », liens externes, annexes, galeries et sections culturelles (cinéma, littérature, culture populaire). Les tableaux, images et encadrés ne sont pas fournis par l'API TextExtracts de Wikipédia.

## Articles écartés de la sélection

| Article | Raison |
|---|---|
| Premiers secours, Réanimation cardiopulmonaire, Défibrillateur automatisé externe, Position latérale de sécurité, Manœuvre de Heimlich, Garrot, Pansement, Suture | Gestes déjà décrits et sourcés dans « Premiers soins » : risque de doublon ou de contradiction |
| Coup de chaleur d'exercice | Redirige vers « Hyperthermie », déjà dans la sélection |
| Trouble de stress aigu | Pas d'article en français |

## À rechercher

- Noyade : l'article indique 2 insufflations initiales (conforme à l'AHA 2024). Vérifier la recommandation européenne (ERC 2021, chapitre « circonstances particulières »), souvent citée à 5 insufflations, et la conduite du sauveteur seul.
- Méduse : rinçage au vinaigre présenté comme préférable ; à vérifier pour les espèces de Méditerranée et d'Atlantique (lien avec le « à confirmer » du chapitre Mer).

## Version 1.65 : Encyclopédie de l'autonomie, médicaments courants, médecines douces

- 120 articles ajoutés, choisis avec Jim (6 novembre 2026) sur le principe « les fondamentaux d'abord » : 16 médicaments courants, 15 médecines douces et remèdes traditionnels (encyclopédie médicale) ; 89 articles pour la nouvelle Encyclopédie de l'autonomie (`tools/autonomie-articles.json`, catégories marquées `auto` dans `content/med/index.json`).
- Médecines douces (phytothérapie, homéopathie, aromathérapie, plantes) : présentées comme remèdes traditionnels, à la demande de Jim ; leur effet n'est pas établi comme celui d'un médicament.
- Mode d'emploi : millepertuis et pilule ([EMA, Hyperici herba](https://www.ema.europa.eu/en/medicines/herbal/hyperici-herba) : interactions avec les contraceptifs hormonaux et de nombreux traitements) ; arnica en usage cutané seulement ([EMA, Arnicae flos](https://www.ema.europa.eu/en/medicines/herbal/arnicae-flos)).
- Champignons : règles de cueillette de l'[ANSES](https://www.anses.fr/fr/content/cueillette-des-champignons-vigilance-face-aux-risques-dintoxications) (cuisson 20 minutes, jamais aux jeunes enfants, applications de reconnaissance insuffisantes, contrôle par un pharmacien ou une association de mycologie).
- Contrôle du vital avant intégration : posologies des médicaments relues (cétirizine, metformine conformes) ; passages présentant comme mangeables l'amanite tue-mouches et le fruit de l'if corrigés (voir Modifications).
- Liens du manuel vers les nouveaux articles relus avec `node tools/wikimed-links.mjs` : faux positifs retirés (noix de coco, bananier plantain, « se noyer », eau de pluie, chêne châtaignier, salive anticoagulante).
