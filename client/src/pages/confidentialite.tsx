import { Link } from "wouter";
import { useSiteContent } from "@/lib/site-content";
import { openAudiencePreferences } from "@/components/audience-preferences";

export default function Confidentialite() {
  const { c } = useSiteContent();
  const email = c("contact", "email", "maison.beauxlieux@gmail.com");
  const address = c("contact", "address", "21 Bis Rue de Faches, 59175 Vendeville");
  return (
    <article className="mx-auto max-w-3xl space-y-8 px-6 pb-20 pt-12 text-foreground">
      <header className="space-y-3">
        <p className="text-sm font-semibold text-muted-foreground">Maison Beauxlieux</p>
        <h1 className="font-serif text-3xl font-bold sm:text-4xl">Confidentialité des demandes</h1>
        <p className="text-muted-foreground">Cette notice décrit l’usage de vos données lorsque vous écrivez à l’équipe depuis le site.</p>
      </header>
      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold">Pourquoi ces données sont-elles utilisées ?</h2>
        <p>Le nom, l’e-mail, le téléphone si fourni, le sujet, le message et la fiche associée servent à traiter votre demande, vous répondre et conserver son suivi. Les e-mails de service ne sont pas une inscription à des communications commerciales.</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold">Qui peut accéder au dossier ?</h2>
        <p>L’équipe Maison Beauxlieux traite les demandes. Les dossiers sont accessibles aux personnes habilitées et, après vérification de l’adresse e-mail par un code personnel, au titulaire du compte associé. L’hébergeur et le prestataire d’envoi interviennent pour fournir le service.</p>
        <p>Ne communiquez pas de mot de passe, de justificatif d’identité ni de donnée sensible dans le formulaire.</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-serif text-xl font-bold">Avis sur les expériences terminées</h2>
        <p>Après une formation ou une location réalisée, vous pouvez recevoir une invitation facultative à donner votre avis. Votre adresse sert à l’envoi de l’invitation ; elle n’est pas affichée avec le témoignage.</p>
        <p>Sans votre autorisation, la note et le commentaire restent internes. Avec votre autorisation, l’équipe peut publier votre avis, votre nom d’affichage, votre activité si vous l’avez renseignée, et le contexte de l’expérience. Vous pouvez retirer cette autorisation dans le dossier correspondant, dans Mon compte → Mes messages, ou nous contacter pour exercer vos droits.</p>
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
