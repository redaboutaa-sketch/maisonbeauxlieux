import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ANSWERS_DAYS } from "@shared/modeles";
import { useSiteContent } from "@/lib/site-content";
import { openAudiencePreferences } from "@/components/audience-preferences";

export default function Confidentialite() {
  const { c } = useSiteContent();
  const { data: menu } = useQuery<{ models?: boolean }>({ queryKey: ["/api/navigation"], staleTime: 5 * 60 * 1000 });
  const email = c("contact", "email", "maison.beauxlieux@gmail.com");
  const address = c("contact", "address", "21 Bis Rue de Faches, 59175 Vendeville");
  return (
    <article className="mx-auto max-w-3xl space-y-8 px-6 pb-20 pt-12 text-foreground">
      <header className="space-y-3">
        <p className="text-sm font-semibold text-muted-foreground">Maison Beaux Lieux</p>
        <h1 className="font-serif text-3xl font-bold sm:text-4xl">Confidentialité des demandes</h1>
        <p className="text-muted-foreground">Cette notice décrit l’usage de vos données lorsque vous écrivez à l’équipe depuis le site.</p>
      </header>
      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold">Pourquoi ces données sont-elles utilisées ?</h2>
        <p>Le nom, l’e-mail, le téléphone si fourni, le sujet, le message et la fiche associée servent à traiter votre demande, vous répondre et conserver son suivi. Les e-mails de service ne sont pas une inscription à des communications commerciales.</p>
        <p>La question « Comment nous avez-vous connus ? » est facultative : votre réponse nous aide à savoir comment on découvre notre établissement. L’équipe note aussi les échanges liés à votre demande pour ne pas oublier de vous répondre.</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold">Qui peut accéder au dossier ?</h2>
        <p>L’équipe Maison Beaux Lieux traite les demandes. Les dossiers sont accessibles aux personnes habilitées et, après vérification de l’adresse e-mail par un code personnel, au titulaire du compte associé. L’hébergeur et le prestataire d’envoi interviennent pour fournir le service.</p>
        <p>Ne communiquez pas de mot de passe, de justificatif d’identité ni de donnée sensible dans le formulaire.</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold">Avis sur les expériences terminées</h2>
        <p>Après une formation ou une location réalisée, vous pouvez recevoir une invitation facultative à donner votre avis. Votre adresse sert à l’envoi de l’invitation ; elle n’est pas affichée avec le témoignage.</p>
        <p>Sans votre autorisation, la note et le commentaire restent internes. Avec votre autorisation, l’équipe peut publier votre avis, votre nom d’affichage, votre activité si vous l’avez renseignée, et le contexte de l’expérience. Vous pouvez retirer cette autorisation dans le dossier correspondant, dans Mon compte → Mes messages, ou nous contacter pour exercer vos droits.</p>
        {menu?.models && <>
          <h2 className="scroll-mt-24 font-serif text-xl font-bold" id="modeles">Rendez-vous de modèles</h2>
          <p>Votre nom, votre e-mail et votre téléphone servent à organiser le rendez-vous et à vous envoyer la confirmation, le rappel et les changements éventuels.</p>
          <p>Le questionnaire peut contenir des informations sur votre santé. Elles sont recueillies avec votre accord, uniquement pour vérifier que la prestation vous convient. Seuls la direction, le responsable du planning et, par leur intermédiaire, la formatrice y ont accès. Vos réponses sont effacées {ANSWERS_DAYS} jours après le rendez-vous, ou dès son annulation. Vous pouvez retirer votre accord à tout moment en annulant le rendez-vous ou en nous contactant.</p>
        </>}
        <h2 className="font-serif text-xl font-bold" id="application">Application de réservation d’espaces</h2>
        <p>L’application (app.maisonbeauxlieux.com, et ses versions iPhone et Android) utilise le même compte que le site. Elle traite : vos nom, prénom, e-mail et téléphone ; votre mot de passe, enregistré sous forme chiffrée irréversible ; vos demandes de location (espace, date, horaire, format, nombre de personnes, activité prévue, besoins indiqués, souhait de régler avec un forfait), les échanges avec l’équipe et le suivi de vos réservations ; vos forfaits d’heures (solde, échéance, utilisations) ; les espaces que vous ajoutez en favoris.</p>
        <p>Paiement en ligne (réservations confirmées, packs d’heures) : il se fait sur la page sécurisée de Stripe, ouverte dans le navigateur de votre appareil. Vos données de carte sont saisies chez Stripe et ne sont jamais reçues ni conservées par Maison Beaux Lieux ; nous conservons la référence, le montant, la date et le statut du paiement et des éventuels remboursements, pour le suivi de votre réservation et nos obligations comptables.</p>
        <p>Ces données servent uniquement à traiter vos demandes, gérer vos réservations et vos forfaits, et vous informer de leur suivi. L’application ne contient ni publicité, ni outil de mesure d’audience, ni traceur publicitaire. Elle ne demande accès ni à votre position, ni à vos contacts, ni à votre appareil photo.</p>
        <p>Sur votre appareil, l’application conserve votre session de connexion, vos préférences de recherche et, sans compte, vos favoris. Une copie de l’interface peut être conservée pour s’afficher hors connexion ; elle ne contient aucune donnée personnelle. La déconnexion efface la session.</p>
        <p id="suppression">Vous pouvez supprimer votre compte vous-même depuis l’application (Compte → Supprimer mon compte), après confirmation de votre mot de passe, ou en écrivant à l’équipe. La suppression est immédiate : nom, prénom, e-mail, téléphone, messages et accès sont effacés, et toutes vos sessions sont fermées. Les heures restantes sur vos packs sont perdues. Une réservation confirmée à venir doit d’abord être annulée avec l’équipe. Les informations que la loi impose de conserver (réservations réglées, paiements, remboursements, packs achetés) sont gardées sans votre nom ni vos coordonnées pendant la durée légale, puis supprimées.</p>
        <h2 className="font-serif text-xl font-bold" id="avis-google">Avis Google</h2>
        <p>Les avis Google affichés viennent de la fiche Google Maps de l’établissement. Le site les demande lui-même à Google : votre navigateur ne contacte Google que si vous ouvrez un lien vers la fiche ou le formulaire d’avis.</p>
        <p>Après une formation, une location ou un rendez-vous terminé, l’équipe peut vous envoyer un seul e-mail pour vous proposer de laisser un avis. C’est facultatif, et chaque e-mail contient un lien pour ne plus en recevoir. Le site conserve alors une empreinte de votre adresse, pas l’adresse elle-même, afin de respecter ce choix.</p>
        <h2 className="font-serif text-xl font-bold">Conservation et exercice de vos droits</h2>
        <p>Les échanges sont conservés pour le suivi de la demande et les obligations applicables. Vous pouvez contacter l’équipe pour connaître les conditions de conservation et demander, selon votre situation, l’accès, la rectification, l’effacement ou la limitation du traitement. Vous pouvez aussi adresser une réclamation à la CNIL.</p>
        <p className="break-words">Contact : <a href={`mailto:${email}`} className="font-medium underline">{email}</a> · {address}</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold">Mesure d’audience facultative</h2>
        <p>Si elle est configurée, la mesure n’est envoyée à Google Analytics qu’après votre accord. Elle porte sur les pages et actions publiques, avec un identifiant aléatoire. Aucun nom, moyen de contact, texte saisi ou lien privé n’est envoyé. La personnalisation publicitaire n’est pas utilisée.</p>
        <p>Le site mémorise votre choix pendant 180 jours. Vous pouvez le modifier ou retirer votre accord à tout moment. Le retrait arrête les transmissions futures ; il ne supprime pas les événements déjà reçus.</p>
        <button type="button" className="font-medium underline" onClick={openAudiencePreferences}>Gérer mes préférences de mesure</button>
      </section>
      <Link href="/contact" className="inline-block font-medium underline">Retour à la page Contact</Link>
    </article>
  );
}
