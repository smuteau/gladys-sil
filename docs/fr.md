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

1. **Compte.** Renseignez l'**email** et le **mot de passe** de votre compte
   lausanne.ch. L'intégration se connecte seule, et se reconnecte quand la
   session du portail expire. Si votre compte regroupe plusieurs contrats SiL,
   renseignez aussi la **référence du contrat** qui porte le compteur
   (visible dans le sélecteur de contrat en haut du portail) ; sinon
   laissez-la vide. Le mot de passe n'est envoyé qu'à `www.lausanne.ch`, n'est
   jamais journalisé, et reste uniquement dans la configuration Gladys.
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

## Problèmes de connexion

- **« Connexion refusée, vérifiez l'email et le mot de passe » :** le portail
  a refusé les identifiants. L'intégration arrête d'essayer jusqu'à ce que
  vous les modifiiez (la synchronisation horaire ne peut donc pas bloquer
  votre compte) ; **Tester la connexion SiL** réessaie à la demande.
- **« Unexpected login step » :** le portail vous demande sans doute
  d'accepter de nouvelles conditions d'utilisation. Connectez-vous une fois
  dans un navigateur, acceptez-les, puis testez à nouveau.

L'historique déjà importé est conservé ; la synchronisation reprend où elle
s'était arrêtée.

### Sans enregistrer votre mot de passe

Vous pouvez laisser l'email et le mot de passe vides et coller un **cookie de
session** à la place : connectez-vous au portail, ouvrez une période dans
« Ma consommation », ouvrez les outils de développement (F12) → **Réseau** →
une requête `diamond-smart-data` → clic droit → **Copier** → l'en-tête
`Cookie:` de la requête. Ce cookie expire après quelques jours et doit alors
être recollé. Il est ignoré si un email et un mot de passe sont renseignés.
