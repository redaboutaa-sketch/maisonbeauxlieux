# Devenir modèle

Page publique `/devenir-modele`, lien personnel `/rendez-vous-modele`, administration : Formations › Modèles (direction et responsable planning).

- Tables additives `modeles_*` (`migrations/modeles/0000_modeles.sql`), à appliquer avant l'image. Retour arrière : image précédente, tables conservées.
- Réglages dans `site_content` (section `modeles`), jamais servis par `/api/content`. Page masquée tant qu'elle n'est pas publiée.
- Un rendez-vous est toujours rattaché à une session publiée et tient dans ses horaires ; au plus un modèle par stagiaire en même temps.
- Toute écriture verrouille le rendez-vous. Place libérée : proposée à la première personne en attente (24 h, moins si le rendez-vous est proche), puis à la suivante.
- E-mails : file `modeles_mails`, clé unique par événement, contenu relu à l'envoi, mêmes réglages SMTP que la messagerie. Cycle toutes les 45 secondes.
- Réponses au questionnaire : accord explicite, lecture direction et responsable planning, jamais dans les e-mails ni les journaux, effacées à l'annulation ou 30 jours après.
- Lien personnel : code signé placé après `#`, absent des journaux et de la mesure d'audience.
- Tests : `npm run modeles:check`.
