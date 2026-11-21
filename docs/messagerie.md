# Suivi des demandes Maison Beauxlieux

## Ce qui est réutilisé

Le site garde React/Vite et son rendu initial, le catalogue et les contenus Drizzle/PostgreSQL, les comptes et sessions existants et l’administration. Avant cette étape, `POST /api/contact` écrivait un message sans envoyer de notification ni proposer de suivi client. Les lignes de `contact_messages` restent consultables dans **Anciens messages** ; elles ne sont ni recopiées ni reliées automatiquement à un compte par adresse e-mail. Aucune ligne métier ni aucun tarif n’est créé, réinitialisé ou supprimé au démarrage. La mesure d’audience n’a pas été modifiée : son audit complet relève de l’étape de référencement et de mesure. Les paiements restent désactivés.

## Parcours

1. **Client** : ouvrir Contact ou « Une question ? » depuis une fiche, choisir une catégorie et envoyer. La référence `MB-…` confirme l’enregistrement, pas la livraison de l’e-mail. Quand le transport a envoyé l’accusé, il contient le code personnel correspondant. Dans **Mon compte → Mes messages → Rattacher une demande existante**, renseigner la référence et le code avec le compte qui utilise cette adresse. Un compte peut être créé après l’envoi. Le code n’est valable que 24 h, n’apparaît pas dans les URL et devient inutilisable après rattachement ou renouvellement. Le bouton « Demander un nouveau code » ne confirme pas l’existence d’un dossier.
2. **Administrateur** : se connecter avec un compte administrateur existant, puis **Administration → Messagerie**. Rechercher par nom, adresse, sujet ou référence et filtrer par catégorie, statut et responsable. Ouvrir le dossier, répondre, choisir son statut ou écrire une note interne. La réponse est visible dans le fil après enregistrement. La note ne figure ni dans l’espace client ni dans les e-mails.
3. **Équipe** : un administrateur vérifie directement l’identité et le contrôle du compte, puis attribue l’accès limité dans **Messagerie → Accès à la messagerie d’équipe**. Il attribue ensuite les dossiers. Le membre les trouve dans **Mon compte → Équipe**. Retirer l’accès ne supprime ni les dossiers ni l’historique ; réattribuer les dossiers concernés au besoin. Les notifications non lues sont propres à chaque destinataire de l’équipe ou au client rattaché.
4. **Envoi** : le détail du dossier affiche « Suivi des e-mails ». L’administration peut consulter les tentatives et relancer un échec confirmé. Si l’état est incertain (délai dépassé ou processus interrompu en cours d’envoi), vérifier côté fournisseur avant toute action ; pas de nouvelle remise automatique. Une réponse à un e-mail de service n’alimente pas le fil : répondre sur le site.

## Configuration sans secrets dans le code

```dotenv
# Secrets déjà prévus dans le projet (configurer séparément selon l’environnement)
SESSION_SECRET=
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASS=
SMTP_FROM=

# À renseigner uniquement quand la mise en service e-mail est autorisée
PUBLIC_APP_ORIGIN=
SUPPORT_TEAM_EMAIL=
SUPPORT_MAIL_MODE=disabled
# Délai indicatif de revue des dossiers archivés, en jours (facultatif)
SUPPORT_ARCHIVE_REVIEW_DAYS=
```

- PostgreSQL utilise `DATABASE_URL` géré par l’environnement. Ne pas copier de valeur réelle dans le dépôt. Conserver `SESSION_SECRET` entre les redémarrages ; sa rotation termine les sessions et invalide les codes non distribués générés avec l’ancienne clé.
- Valider l’expéditeur `SMTP_FROM`, le transport TLS et la réception avec des boîtes contrôlées. `PUBLIC_APP_ORIGIN` doit être l’origine HTTPS officielle de l’environnement, pas une URL issue du navigateur. Le domaine de prévisualisation géré est utilisé pour construire les liens en développement si cette variable n’est pas définie. `SUPPORT_TEAM_EMAIL` reçoit les alertes d’équipe ; ne pas en déduire un droit d’expédition.
- `SUPPORT_MAIL_MODE=smtp` active le transport de la messagerie. Sans activation ou configuration, les dossiers, notifications internes et la file restent persistants, **mais les codes et notifications par e-mail ne sont pas envoyés**. Laisser le mode désactivé sur l’aperçu partagé ; utiliser une base et un transport isolés pour les tests. Les liens de réinitialisation de mot de passe utilisent leur circuit SMTP existant, distinct de la file de messagerie.
- Un traitement reprend les tâches arrivées à échéance lorsque le serveur est actif. Les refus temporaires confirmés sont réessayés jusqu’à quatre tentatives, avec un délai progressif. Les workers concurrents verrouillent la ligne avant envoi. L’acceptation SMTP ne confirme pas la réception dans la boîte de destination. Un transport SMTP ne permet pas d’assurer à la fois une remise exactement une fois et une relance certaine après une coupure pendant l’envoi ; les cas ambigus sont donc signalés. Les envois en attente reprennent au réveil du service : aucun délai garanti.

## Accès administrateur et conservation

- Aucun identifiant par défaut. Pour les comptes existants, vérifier le contrôle de la boîte d’administration et demander au titulaire de définir un mot de passe unique via « Mot de passe oublié » si son accès provient de l’ancien amorçage ou si le mot de passe est partagé. Les nouveaux liens de réinitialisation sont à usage unique et stockés sous forme d’empreinte ; les anciens liens doivent être redemandés. Une réinitialisation réussie révoque les sessions déjà ouvertes pour ce compte.
- Sur une base neuve, faire créer par la personne habilitée un compte nominatif avec une adresse professionnelle qu’elle contrôle, vérifier son identité et son contrôle de la boîte hors du site, puis faire attribuer le premier rôle `admin` par l’opérateur habilité de la base dans le cadre de la mise en service. Il n’existe pas de route publique pour créer ou promouvoir un administrateur. Ne jamais restaurer les anciens comptes d’exemple ni réutiliser leurs mots de passe.
- Confirmer les mentions légales et l’identité juridique du responsable avec le propriétaire avant publication. La notice de confidentialité identifie le site, ses coordonnées publiques, les finalités, destinataires et droits sans inventer de statut ou de durée légale. L’archivage d’un dossier coupe les réponses sans effacer l’historique. Fixer par politique interne les durées par type de dossier, le rythme de revue et les exceptions. `SUPPORT_ARCHIVE_REVIEW_DAYS` (entier de 1 à 3650) signale à l’administrateur les dossiers archivés non modifiés depuis ce délai ; elle n’entraîne ni suppression ni anonymisation. Toute purge future doit être approuvée après inventaire des obligations et liens vers d’autres dossiers.

## Schéma, intégration et vérification

- La mise à jour est additive, versionnée dans `migrations/support/`. `npm run db:support` ou le script post-fusion l’applique uniquement en développement. Il crée les tables du module sous transaction ou vérifie que le schéma est déjà présent, et s’arrête si le schéma est partiel. Pour une base de test locale vide, `npm run db:push` initialise l’ensemble du schéma. Ne pas exécuter `drizzle-kit push` avec la configuration de génération partielle.
- Pour une mise en production ultérieure et séparément autorisée, vérifier le diff de schéma dans la publication gérée, sans recopier les données du développement ni lancer de DDL au démarrage. Pour un retour arrière, désactiver le transport et revenir à un code compatible qui ne relance pas l’ancien réensemencement ; laisser les nouvelles tables et leurs données en place. Le plan n’autorise aucune restauration destructive.
- `npm run support:check` lance un PostgreSQL local temporaire et teste avec des comptes synthétiques et un transport simulé. Aucun envoi réel ni changement de la base de l’application. `npm run check`, `npm run build` et les contrôles SEO existants complètent la vérification.

### Contrat destiné aux prochaines étapes

Les futurs formulaires valident leur domaine côté serveur et appellent `createSupportThread(tx, input)` dans **la même transaction** que la ligne métier. `input.key` est un UUID de soumission, l’empreinte couvre l’ensemble du payload normalisé, et `kind` distingue question, inscription, intérêt pour des dates et location. Si `created` est faux, renvoyer le résultat d’origine sans créer de nouveau dossier ni événement. Les relations formation, session et espace utilisent leurs identifiants ; le libellé est un instantané validé en serveur. Garder les transitions métier de réservation/places distinctes des statuts de conversation. Les notifications et le suivi sont des effets de l’écriture réussie, jamais du clic.
