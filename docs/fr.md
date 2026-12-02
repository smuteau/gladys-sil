# SiL Lausanne

Suivez la consommation électrique de votre **compteur intelligent des Services
Industriels de Lausanne (SiL)** dans Gladys : consommation soutirée du réseau,
injection solaire (refoulement) et **coût cumulé** en CHF.

> Les données viennent du portail SiL « Ma consommation » et sont consolidées à
> **J+1** : ce n'est pas de la mesure temps réel. L'autoconsommation solaire
> n'est **pas** relevée par le compteur, donc seules l'énergie soutirée et
> l'énergie injectée sont connues.

## Prérequis

- Un compte SiL Lausanne avec un compteur intelligent (section « Ma
  consommation »).
- Gladys ≥ 5.1.0.

## Configuration

1. **Cookie de session.** Connectez-vous au portail, ouvrez une période dans
   « Ma consommation ». Ouvrez les outils de développement du navigateur
   (F12) → onglet **Réseau** → repérez une requête `diamond-smart-data` →
   clic droit → **Copier** → _Copier la valeur de l'en-tête Cookie_ (ou copiez
   l'en-tête `Cookie:` de la requête). Collez-le dans le champ **Cookie de
   session**.
2. **Tarifs.** Renseignez le prix tout compris du kWh en **heures pleines** et
   en **heures creuses** (depuis votre facture SiL : énergie + acheminement +
   taxes), et éventuellement le **prix de rachat** de l'injection.
3. L'`Identifiant du compteur` et les `Numéros de registres logiques` sont
   pré-remplis avec des valeurs d'exemple : remplacez-les par les vôtres
   (visibles dans la config NeoCharts de la page, ou dans la requête réseau).
4. Cliquez sur **Tester la connexion SiL** pour vérifier, puis sur **Importer
   tout l'historique** pour remplir le passé disponible.

## Appareil et features créés

Un appareil **Compteur SiL Lausanne** avec :

| Feature                     | Catégorie                  | Rôle                 |
| --------------------------- | -------------------------- | -------------------- |
| Consommation réseau (index) | grid-sensor / input-index  | conso cumulée HP+HC  |
| Injection réseau (index)    | grid-sensor / output-index | refoulement cumulé   |
| Index heures pleines (HP)   | energy-sensor / index      | détail HP            |
| Index heures creuses (HC)   | energy-sensor / index      | détail HC            |
| Coût cumulé                 | currency / decimal         | argent dépensé (CHF) |

Pour le **tableau de bord énergie** natif de Gladys, utilisez
**Consommation réseau (index)** comme source de consommation et **Injection
réseau (index)** comme production. N'ajoutez **pas** en plus HP et HC comme
sources de consommation, sinon le total serait compté deux fois.

Pour des graphiques **par heure / jour / semaine / mois**, ajoutez un widget
« graphique » sur la feature voulue avec la période souhaitée.

## Le cookie a expiré ?

Le cookie de session expire après quelques jours. Quand l'intégration affiche
« session invalide / expirée », recollez un cookie frais (étape 1). L'historique
déjà importé est conservé ; la synchronisation reprend où elle s'était arrêtée.
