// Pages de location par activité. Une page = un besoin distinct ; aucune déclinaison par commune.
// Les espaces présentés sont choisis d'après leurs usages et équipements publiés (base de données) : si un espace change
// d'usage dans l'administration, les pages suivent. Surfaces, équipements, photos et prix ne sont jamais recopiés ici.
import type { Space } from "./schema";

export interface LandingPage {
  path: string; label: string; title: string; description: string; h1: string; intro: string;
  /** Espaces adaptés : usage ou équipement publié. Absent = tous les espaces. */
  usage?: RegExp; equipment?: RegExp;
  sections: { heading: string; text: string[] }[];
  faq: { question: string; answer: string }[];
  /** Formations du catalogue en rapport (slugs) : passerelle entre les deux univers. */
  trainings: string[];
  related: string[];
}

const contract = "La mise à disposition est encadrée par un contrat et un règlement intérieur. L’équipe vous présente ces documents et leurs conditions, dont le dépôt de garantie, avant votre première réservation.";

export const landingPages: LandingPage[] = [
  {
    path: "/location-cabine-esthetique-lille", label: "Cabine esthétique",
    title: "Cabine esthétique à louer près de Lille | Maison Beaux Lieux",
    description: "Cabines équipées pour esthéticiennes indépendantes à Vendeville, près de Lille : soins du visage, beauté du regard. Tarifs à l’heure, demi-journée ou journée.",
    h1: "Location de cabine esthétique près de Lille",
    intro: "Vous êtes esthéticienne ou esthéticien indépendant et vous cherchez une cabine pour recevoir vos clientes ? Maison Beaux Lieux loue à Vendeville, au sud de Lille, des cabines pré-équipées pour les soins du visage et la beauté du regard.",
    usage: /visage|regard/i,
    sections: [
      { heading: "Choisir sa cabine selon ses prestations", text: [
        "Partez de la prestation que vous réalisez le plus souvent. Pour des soins du visage, vérifiez la présence d’un banc de massage, d’une lampe et d’un point d’eau. Pour le regard, regardez l’éclairage et le type d’assise. La liste des équipements publiée pour chaque espace fait foi.",
        "Si vous travaillez avec un appareil personnel, indiquez-le dans votre demande : l’équipe confirme que l’espace convient." ] },
      { heading: "Ce que vous gérez, ce que nous mettons à disposition", text: [
        "Vous gardez votre clientèle, vos tarifs et votre agenda. Le Wi-Fi, la kitchenette partagée et l’entretien des lieux sont compris dans la location. Les produits et consommables liés à vos soins restent à votre charge, sauf mention contraire sur la fiche de l’espace." ] },
    ],
    faq: [
      { question: "Puis-je visiter la cabine avant de réserver ?", answer: "Oui. Demandez une visite depuis cette page en précisant votre activité : l’équipe vous propose un rendez-vous à Vendeville." },
      { question: "Puis-je recevoir ma propre clientèle ?", answer: "Oui. La cabine est louée à des professionnels qui y reçoivent leurs clients et fixent leurs propres tarifs." },
    ],
    trainings: ["extensions-de-cils", "rehaussement-cils-browlift", "hydra-face-peeling-nano"],
    related: ["/location-cabine-esthetique-a-l-heure", "/location-cabine-de-soins-lille"],
  },
  {
    path: "/location-cabine-de-soins-lille", label: "Cabine de soins",
    title: "Cabine de soin à louer près de Lille | Maison Beaux Lieux",
    description: "Louez une cabine de soin équipée à Vendeville, près de Lille : visage, corps, point d’eau et Wi-Fi. Comparez les surfaces et les tarifs, puis demandez une visite.",
    h1: "Location de cabine de soins près de Lille",
    intro: "Une cabine de soins doit offrir de l’intimité, un point d’eau et assez de place pour circuler autour de votre cliente. Voici les espaces de Maison Beaux Lieux dont les usages publiés comprennent les soins du visage ou du corps.",
    usage: /visage|corps/i,
    sections: [
      { heading: "Soin du visage ou soin du corps : deux besoins différents", text: [
        "Pour un soin du visage, l’éclairage et la proximité du matériel comptent davantage que la surface. Pour un soin du corps, privilégiez un espace où vous pouvez tourner autour de la table et installer vos accessoires.",
        "Comparez les fiches ci-dessus : elles indiquent la surface exacte, les équipements présents et les usages prévus." ] },
      { heading: "Organiser une journée de soins", text: [
        "Prévoyez dans votre créneau le temps d’installation, l’accueil de chaque cliente et la remise en état de la cabine. À partir de plusieurs rendez-vous rapprochés, comparez le prix à l’heure avec celui de la demi-journée ou de la journée." ] },
    ],
    faq: [
      { question: "La cabine de soins est-elle destinée aux particuliers ?", answer: "Non. Les espaces sont loués à des professionnels de la beauté et du bien-être qui y reçoivent leurs clients. Maison Beaux Lieux ne propose pas de prise de rendez-vous de soin sur cette page." },
      { question: "Les cabines disposent-elles d’un point d’eau ?", answer: "La présence d’un point d’eau est indiquée dans les équipements de chaque espace. Vérifiez la fiche de la cabine choisie avant votre demande." },
    ],
    trainings: ["hydra-face-peeling-nano", "drainage-lymphatique", "maderotherapie-visage-corps"],
    related: ["/location-cabine-esthetique-lille", "/location-cabine-massage-lille"],
  },
  {
    path: "/location-cabine-massage-lille", label: "Cabine de massage",
    title: "Cabine de massage à louer près de Lille | Maison Beaux Lieux",
    description: "Praticiens du modelage bien-être : louez une cabine à Vendeville, près de Lille, à l’heure ou à la journée. Espaces adaptés, équipements, tarifs et visite.",
    h1: "Location de cabine de massage près de Lille",
    intro: "Vous proposez des massages ou modelages de bien-être, sans visée thérapeutique ? Ces espaces disposent d’un banc de massage ou sont prévus pour le modelage. Vous y recevez vos clients sans ouvrir votre propre local.",
    usage: /modelage/i, equipment: /bancs? de massage/i,
    sections: [
      { heading: "Vérifier l’essentiel avant de réserver", text: [
        "Le banc de massage n’est pas présent dans tous les espaces : consultez les équipements de chaque fiche. Si vous utilisez votre propre table, précisez ses dimensions dans votre demande.",
        "Prévoyez votre linge, vos huiles et vos consommables. Une option de location de serviettes figure sur la page Tarifs." ] },
      { heading: "Un cadre réservé au bien-être", text: [
        "Les prestations décrites ici sont des modelages esthétiques ou de confort. Les actes de soin et de rééducation relèvent des professionnels de santé. Assurez-vous de disposer des qualifications et de l’assurance professionnelle correspondant à votre activité." ] },
    ],
    faq: [
      { question: "Le banc de massage est-il fourni ?", answer: "Il est présent dans les espaces dont la fiche le mentionne parmi les équipements. Pour les autres, contactez l’équipe avant de réserver." },
      { question: "Puis-je réserver une seule heure ?", answer: "Oui, la location commence à une heure. Pensez à inclure l’installation et le rangement dans la durée demandée." },
    ],
    trainings: ["maderotherapie-visage-corps", "drainage-lymphatique", "pack-signature-corps"],
    related: ["/location-espace-bien-etre-lille", "/location-cabine-de-soins-lille"],
  },
  {
    path: "/location-espace-onglerie-lille", label: "Espace onglerie",
    title: "Location espace onglerie près de Lille | Maison Beaux Lieux",
    description: "Prothésistes ongulaires : louez un poste d’onglerie équipé à Vendeville, près de Lille. Tarif horaire par poste, équipements, forfaits d’heures et visite.",
    h1: "Location d’espace onglerie près de Lille",
    intro: "Maison Beaux Lieux dispose d’un espace consacré à l’onglerie, avec des postes de travail et un point d’eau. Une solution pour les prothésistes ongulaires qui débutent, travaillent à domicile ou veulent accueillir leur clientèle dans un cadre professionnel.",
    usage: /onglerie/i,
    sections: [
      { heading: "Un poste ou la salle entière", text: [
        "Le tarif horaire affiché correspond à un poste individuel, et la réservation à l’heure porte sur ce poste. D’autres professionnels peuvent donc travailler à côté de vous. Pour disposer de la salle entière, choisissez la demi-journée, la journée ou un pack d’heures." ] },
      { heading: "Préparer votre installation", text: [
        "Listez votre matériel avant de venir : lampe, ponceuse, aspiration, gels et consommables. Indiquez dans votre demande ce que vous apportez et ce que vous souhaitez trouver sur place. L’équipe vous répond avant de confirmer le créneau." ] },
    ],
    faq: [
      { question: "Le prix à l’heure couvre-t-il toute la salle ?", answer: "Non. Pour l’espace onglerie, le tarif horaire est celui d’un poste individuel. La demi-journée, la journée et les packs d’heures réservent la salle entière." },
      { question: "Puis-je apprendre l’onglerie puis louer un poste ?", answer: "Oui, ce sont deux démarches séparées. Vous pouvez suivre une formation du catalogue, puis demander un créneau de location lorsque votre activité est prête." },
    ],
    trainings: ["pose-gel-capsules"],
    related: ["/coworking-beaute-lille", "/location-espace-beaute-sans-engagement"],
  },
  {
    path: "/location-fauteuil-coiffure-lille", label: "Coiffure",
    title: "Location fauteuil coiffure près de Lille | Maison Beaux Lieux",
    description: "Coiffeurs indépendants : louez un poste de coiffure à l’heure, ou la salle entière à la demi-journée ou à la journée, à Vendeville, près de Lille.",
    h1: "Location de fauteuil et d’espace coiffure près de Lille",
    intro: "Louez un poste à l’heure dans un espace prévu pour la coiffure et les soins capillaires, ou réservez la salle entière à la demi-journée, à la journée ou avec un pack d’heures. Vous accueillez votre clientèle à votre rythme, à Vendeville, au sud de Lille.",
    usage: /coiffure/i,
    sections: [
      { heading: "Un poste ou la salle entière", text: [
        "À l’heure, vous réservez un poste : d’autres professionnels peuvent travailler à côté de vous, chacun avec sa clientèle. La demi-journée, la journée et les packs d’heures réservent la salle entière : vous y organisez l’accueil, l’ambiance et vos rendez-vous." ] },
      { heading: "Pour quelles prestations ?", text: [
        "Les usages publiés de l’espace sont affichés ci-dessus. Si vous prévoyez une technique avec des produits qui dégagent des vapeurs, comme certains lissages, signalez-le dans votre demande afin que l’équipe valide les conditions d’utilisation." ] },
    ],
    faq: [
      { question: "Puis-je louer un seul fauteuil ?", answer: "Oui. À l’heure, vous louez un poste et indiquez le nombre de postes souhaité dans votre demande. Pour disposer de toute la salle, choisissez la demi-journée, la journée ou un pack d’heures." },
      { question: "Faut-il s’engager sur plusieurs mois ?", answer: "Non. La location se fait à l’heure, à la demi-journée ou à la journée. Des forfaits d’heures existent pour un usage régulier." },
    ],
    trainings: ["lissage-bresilien-botox-capillaire", "head-spa"],
    related: ["/location-espace-head-spa-lille", "/location-espace-beaute-sans-engagement"],
  },
  {
    path: "/location-espace-head-spa-lille", label: "Head Spa",
    title: "Location espace Head Spa près de Lille | Maison Beaux Lieux",
    description: "Louez un espace équipé d’un Head Spa à Vendeville, près de Lille, pour vos soins du cuir chevelu. Surfaces, équipements, tarifs à l’heure et forfaits.",
    h1: "Location d’espace Head Spa près de Lille",
    intro: "Le Head Spa demande un équipement que peu de professionnels peuvent installer dès le départ. Ces espaces en disposent déjà : vous pouvez proposer le rituel à vos clients sans acheter le matériel ni aménager un local.",
    equipment: /head ?spa/i,
    sections: [
      { heading: "Tester votre prestation avant d’investir", text: [
        "Louer à l’heure permet de roder votre protocole, de mesurer la demande et de fixer vos tarifs avec des rendez-vous réels. Vous pourrez ensuite décider d’augmenter vos créneaux ou de vous équiper." ] },
      { heading: "Prévoir la bonne durée", text: [
        "Ajoutez à la durée du soin l’accueil, le diagnostic, le séchage éventuel et la remise en état. Lors de la visite, vérifiez l’installation, l’assise et les raccordements utiles à votre protocole." ] },
    ],
    faq: [
      { question: "Le matériel Head Spa est-il compris dans la location ?", answer: "Il figure parmi les équipements des espaces présentés sur cette page. Les produits et consommables de votre protocole sont à prévoir." },
      { question: "Proposez-vous une formation Head Spa ?", answer: "Oui, une formation Head Spa figure au catalogue. Sa fiche indique le programme, la durée, le tarif et les prochaines dates publiées." },
    ],
    trainings: ["head-spa"],
    related: ["/location-fauteuil-coiffure-lille", "/location-espace-bien-etre-lille"],
  },
  {
    path: "/coworking-beaute-lille", label: "Coworking beauté",
    title: "Coworking beauté et esthétique près de Lille | Maison Beaux Lieux",
    description: "Le coworking beauté près de Lille : des espaces professionnels partagés dans le temps, équipés et réservables à l’heure, à Vendeville. Fonctionnement et tarifs.",
    h1: "Coworking beauté près de Lille",
    intro: "Le coworking beauté applique aux métiers de l’esthétique le principe du bureau partagé : plusieurs indépendants utilisent un même lieu professionnel, chacun sur ses créneaux. À Vendeville, Maison Beaux Lieux réunit des espaces aux usages complémentaires.",
    sections: [
      { heading: "Comment ça fonctionne ?", text: [
        "Vous choisissez un espace, une date et une formule. Votre demande est transmise à l’équipe, qui vérifie la disponibilité puis confirme le créneau. Aucun paiement n’est demandé à l’envoi.",
        "L’application Maison Beaux Lieux utilise le même compte que le site : vous y suivez vos demandes, vos réservations et votre forfait d’heures." ] },
      { heading: "À qui s’adresse le lieu ?", text: [
        "Aux esthéticiennes, prothésistes ongulaires, coiffeurs, praticiens du bien-être et formateurs. Certains débutent, d’autres complètent une activité à domicile ou ont besoin d’un second point d’accueil dans la métropole lilloise." ] },
    ],
    faq: [
      { question: "Qu’est-ce qu’un coworking beauté ?", answer: "C’est un lieu professionnel dont les cabines et espaces équipés sont loués à des indépendants de la beauté et du bien-être, pour la durée dont ils ont besoin." },
      { question: "Faut-il un compte pour envoyer une demande ?", answer: "Vous pouvez envoyer une demande depuis le site. Un compte permet ensuite de suivre vos réservations et vos forfaits, sur le site comme dans l’application." },
    ],
    trainings: ["extensions-de-cils", "pose-gel-capsules", "head-spa"],
    related: ["/location-espace-beaute-sans-engagement", "/location-cabine-esthetique-a-l-heure"],
  },
  {
    path: "/location-espace-bien-etre-lille", label: "Espace bien-être",
    title: "Location espace bien-être près de Lille | Maison Beaux Lieux",
    description: "Praticiens du bien-être : louez un espace au calme à Vendeville, près de Lille, pour vos séances individuelles. Équipements, surfaces, tarifs et visite.",
    h1: "Location d’espace bien-être près de Lille",
    intro: "Soins du corps, modelage, madérothérapie : votre pratique a besoin d’un lieu calme et soigné. Ces espaces conviennent aux séances individuelles et se réservent selon votre rythme, sans local à l’année.",
    usage: /corps|modelage|madéro/i,
    sections: [
      { heading: "Un lieu qui rassure vos clients", text: [
        "Quitter le domicile, le vôtre ou celui de vos clients, clarifie votre cadre de travail : une adresse professionnelle, un accueil soigné et des horaires choisis. Regroupez vos rendez-vous sur une même demi-journée pour limiter vos déplacements." ] },
      { heading: "Votre activité est-elle acceptée ?", text: [
        "Les usages publiés sont affichés pour chaque espace. Si votre pratique n’y figure pas, décrivez-la avant de réserver : l’équipe vous confirme si elle est possible et dans quel espace." ] },
    ],
    faq: [
      { question: "Puis-je organiser un atelier collectif ?", answer: "Chaque fiche indique le nombre de personnes que l’espace peut accueillir. Précisez le nombre de participants dans votre demande : l’équipe confirme la faisabilité." },
      { question: "Le lieu est-il accessible le week-end ?", answer: "Les horaires d’ouverture sont affichés sur la page Contact. La location est proposée sans supplément le week-end." },
    ],
    trainings: ["maderotherapie-visage-corps", "drainage-lymphatique"],
    related: ["/location-cabine-massage-lille", "/location-espace-head-spa-lille"],
  },
  {
    path: "/location-cabine-esthetique-a-l-heure", label: "Cabine à l’heure",
    title: "Louer une cabine esthétique à l’heure | Maison Beaux Lieux",
    description: "Réservez une cabine esthétique à l’heure à Vendeville, près de Lille. Prix HT et TTC par espace, comparaison avec la demi-journée, la journée et les forfaits.",
    h1: "Location de cabine esthétique à l’heure",
    intro: "Un seul rendez-vous, une cliente à recevoir entre deux déplacements, une prestation à tester : la location à l’heure évite de payer une journée entière. Les tarifs sont affichés hors taxes, avec leur équivalent TTC.",
    sections: [
      { heading: "Heure, demi-journée ou forfait : comment comparer ?", text: [
        "Additionnez d’abord les heures dont vous avez besoin, installation et rangement compris. Multipliez-les par le tarif TTC de l’espace, puis comparez avec la demi-journée et la journée, déjà affichées TTC. Dès que le total horaire dépasse le prix de la demi-journée, la formule fixe devient plus intéressante.",
        "Si vous revenez chaque semaine, regardez les forfaits d’heures. Ils sont prépayés, valables dans l’espace choisi et pendant la durée indiquée au moment de l’achat." ] },
      { heading: "Calculer le coût de la cabine par prestation", text: [
        "Divisez le prix du créneau par le nombre de clientes reçues. Ajoutez vos produits, vos cotisations et votre déplacement : vous obtenez le prix minimum à partir duquel votre prestation est rentable." ] },
    ],
    faq: [
      { question: "Quelle est la durée minimale de location ?", answer: "La location à l’heure commence à une heure." },
      { question: "Le tarif horaire est-il HT ou TTC ?", answer: "Le régime applicable est indiqué à côté de chaque prix. Lorsque le tarif horaire est affiché HT, son équivalent TTC figure juste en dessous." },
    ],
    trainings: ["rehaussement-cils-browlift", "blanchiment-dentaire"],
    related: ["/location-cabine-esthetique-lille", "/location-espace-beaute-sans-engagement"],
  },
  {
    path: "/location-espace-beaute-sans-engagement", label: "Sans engagement",
    title: "Espace beauté sans engagement près de Lille | Maison Beaux Lieux",
    description: "Exercez sans bail commercial : espace professionnel beauté sans engagement mensuel à Vendeville, près de Lille. Comparaison avec un local et conditions.",
    h1: "Location d’espace professionnel beauté sans engagement",
    intro: "Ouvrir un institut suppose de trouver un local, de l’équiper et d’en assumer les charges chaque mois. Louer un espace à la demande permet d’exercer et de construire sa clientèle avant de prendre cette décision.",
    sections: [
      { heading: "Ce que « sans engagement » signifie ici", text: [
        "Vous ne souscrivez pas d’abonnement mensuel et ne payez pas de frais d’inscription. Vous réservez les créneaux dont vous avez besoin.", contract ] },
      { heading: "Quand un local devient-il préférable ?", text: [
        "Si vos rendez-vous remplissent la plupart de vos journées, comparez le total de vos locations avec le coût complet d’un local : loyer, charges, assurance, équipement et travaux. La location à la demande reste adaptée à une activité qui démarre, saisonnière ou à temps partiel." ] },
    ],
    faq: [
      { question: "Dois-je signer un bail commercial ?", answer: "Non. La location se fait par créneau, dans le cadre d’un contrat de mise à disposition et d’un règlement intérieur." },
      { question: "Y a-t-il un abonnement obligatoire ?", answer: "Non. Vous pouvez louer ponctuellement. Les forfaits d’heures sont facultatifs." },
    ],
    trainings: ["extensions-de-cils", "pose-gel-capsules", "lissage-bresilien-botox-capillaire"],
    related: ["/coworking-beaute-lille", "/location-cabine-esthetique-a-l-heure"],
  },
];

export const landingPage = (path: string) => landingPages.find(p => p.path === path);
export function landingSpaces<T extends Pick<Space, "usageTypes" | "equipment" | "isActive" | "surface">>(page: LandingPage, spaces: T[]): T[] {
  return spaces.filter(s => s.isActive && ((!page.usage && !page.equipment) || (page.usage && s.usageTypes.some(u => page.usage!.test(u))) || (page.equipment && s.equipment.some(e => page.equipment!.test(e)))))
    .sort((a, b) => a.surface - b.surface);
}
/** Page de location la plus utile après une formation donnée. */
export const landingForTraining = (slug: string) => ({
  "extensions-de-cils": "/location-cabine-esthetique-lille", "rehaussement-cils-browlift": "/location-cabine-esthetique-lille", "maquillage-permanent": "/location-cabine-esthetique-lille",
  "hydra-face-peeling-nano": "/location-cabine-de-soins-lille", "pose-gel-capsules": "/location-espace-onglerie-lille", "head-spa": "/location-espace-head-spa-lille",
  "lissage-bresilien-botox-capillaire": "/location-fauteuil-coiffure-lille", "maderotherapie-visage-corps": "/location-espace-bien-etre-lille",
  "drainage-lymphatique": "/location-cabine-massage-lille", "pack-signature-corps": "/location-espace-bien-etre-lille",
} as Record<string, string>)[slug] ?? "/coworking-beaute-lille";
