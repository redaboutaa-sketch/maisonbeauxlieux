import { Switch, Route, useLocation, Router as LocationRouter } from "wouter";
import { lazy, Suspense } from "react";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { PageSeo } from "@/lib/page-seo";
import { pageModule } from "@/lib/page-module";
import { Toaster } from "@/components/ui/toaster";
import { AuthProvider } from "@/lib/auth";
import { Navbar } from "@/components/navbar";
import { MobileActions } from "@/components/mobile-actions";
import { Footer } from "@/components/footer";
import { OfferPopup } from "@/components/offer";
import { AudiencePreferences } from "@/components/audience-preferences";
import { landingPage, landingPages } from "@shared/landing-pages";
const Connexion = lazy(() => import("@/pages/connexion"));
const InscriptionFormation = lazy(() => import("@/pages/inscription-formation"));
const ReservationEspace = lazy(() => import("@/pages/reservation-espace"));
const EspaceFormation = lazy(() => import("@/pages/espace-formation"));
const RendezVousModele = lazy(() => import("@/pages/rendez-vous-modele"));
const DonnerUnAvis = lazy(() => import("@/pages/donner-un-avis"));
const Reservation = lazy(() => import("@/pages/reservation"));
const MonCompte = lazy(() => import("@/pages/mon-compte"));
const Admin = lazy(() => import("@/pages/admin"));
const Paiement = lazy(() => import("@/pages/paiement"));
const PaiementSucces = lazy(() => import("@/pages/paiement-succes"));
const PaiementRetour = lazy(() => import("@/pages/paiement-retour"));
const ReinitialiserMotDePasse = lazy(() => import("@/pages/reinitialiser-mot-de-passe"));
import NotFound from "@/pages/not-found";
import OnlineBookingUnavailable from "@/pages/online-booking-unavailable";
import { ONLINE_PAYMENTS_ENABLED } from "@shared/payment-policy";

const at = (exact: string) => (path: string) => path === exact;
const under = (prefix: string) => (path: string) => path.startsWith(prefix);
const Home = pageModule(at("/"), () => import("@/pages/home"));
const Espaces = pageModule(at("/espaces"), () => import("@/pages/espaces"));
const SpaceDetail = pageModule(under("/espaces/"), () => import("@/pages/space-detail"));
const Formations = pageModule(at("/formations"), () => import("@/pages/formations"));
const TrainingDetail = pageModule(under("/formations/"), () => import("@/pages/training-detail"));
const Tarifs = pageModule(at("/tarifs"), () => import("@/pages/tarifs"));
const APropos = pageModule(at("/a-propos"), () => import("@/pages/a-propos"));
const Contact = pageModule(at("/contact"), () => import("@/pages/contact"));
const Confidentialite = pageModule(at("/confidentialite"), () => import("@/pages/confidentialite"));
const Calendrier = pageModule(at("/calendrier"), () => import("@/pages/calendrier"));
const Temoignages = pageModule(at("/temoignages"), () => import("@/pages/temoignages"));
const OffreLancement = pageModule(at("/offre-lancement"), () => import("@/pages/offre-lancement"));
const Landing = pageModule(path => !!landingPage(path), () => import("@/pages/landing"));
const Parcours = pageModule(at("/formation-prothesiste-ongulaire-lille"), () => import("@/pages/parcours-onglerie"));
const Reconversion = pageModule(at("/reconversion-esthetique-lille"), () => import("@/pages/reconversion"));
const LancerActivite = pageModule(at("/lancez-votre-activite-beaute"), () => import("@/pages/lancer-activite"));
const DevenirModele = pageModule(at("/devenir-modele"), () => import("@/pages/devenir-modele"));
const Conseils = pageModule(at("/conseils"), () => import("@/pages/conseils"));
const Conseil = pageModule(under("/conseils/"), () => import("@/pages/conseils").then(m => ({ default: m.Conseil })));

const pagesWithHero = ["/", "/devenir-modele", "/espaces", "/formations", "/tarifs", "/a-propos", "/contact", "/offre-lancement", "/calendrier", "/lancez-votre-activite-beaute", "/formation-prothesiste-ongulaire-lille", "/reconversion-esthetique-lille"];

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/espaces" component={Espaces} />
      <Route path="/espaces/:slug" component={SpaceDetail} />
      <Route path="/formations" component={Formations} />
      <Route path="/formations/:slug" component={TrainingDetail} />
      <Route path="/tarifs" component={Tarifs} />
      <Route path="/a-propos" component={APropos} />
      <Route path="/contact" component={Contact} />
      <Route path="/confidentialite" component={Confidentialite} />
      <Route path="/calendrier" component={Calendrier} />
      <Route path="/lancez-votre-activite-beaute" component={LancerActivite} />
      <Route path="/formation-prothesiste-ongulaire-lille" component={Parcours} />
      <Route path="/reconversion-esthetique-lille" component={Reconversion} />
      <Route path="/devenir-modele" component={DevenirModele} />
      <Route path="/rendez-vous-modele" component={RendezVousModele} />
      <Route path="/temoignages" component={Temoignages} />
      <Route path="/conseils" component={Conseils} />
      <Route path="/conseils/:slug" component={Conseil} />
      {landingPages.map(p => <Route key={p.path} path={p.path} component={Landing} />)}
      <Route path="/donner-un-avis" component={DonnerUnAvis} />
      <Route path="/inscription-formation" component={InscriptionFormation} />
      <Route path="/reservation-espace" component={ReservationEspace} />
      <Route path="/connexion" component={Connexion} />
      <Route path="/reservation" component={ONLINE_PAYMENTS_ENABLED ? Reservation : OnlineBookingUnavailable} />
      <Route path="/paiement/retour" component={PaiementRetour} />
      <Route path="/paiement" component={ONLINE_PAYMENTS_ENABLED ? Paiement : OnlineBookingUnavailable} />
      <Route path="/paiement-succes" component={ONLINE_PAYMENTS_ENABLED ? PaiementSucces : OnlineBookingUnavailable} />
      <Route path="/reinitialiser-mot-de-passe" component={ReinitialiserMotDePasse} />
      <Route path="/mon-espace-formation" component={EspaceFormation} />
      <Route path="/mon-compte" component={MonCompte} />
      <Route path="/admin" component={Admin} />
      <Route path="/offre-lancement" component={OffreLancement} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AppContent() {
  const [location] = useLocation();
  const hasHero = pagesWithHero.includes(location) || !!landingPage(location) || location.startsWith("/espaces/") || location.startsWith("/formations/");

  return (
    <div className="flex min-h-screen flex-col">
      <PageSeo />
      <a href="#contenu-principal" className="sr-only z-[80] rounded bg-card p-3 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Aller au contenu principal</a>
      <Navbar />
      <main id="contenu-principal" tabIndex={-1} className={`flex-1 ${hasHero ? "" : "pt-20"}`}>
        <Suspense fallback={<div role="status" className="py-24 text-center text-mbl-body">Chargement…</div>}>
          <Router />
        </Suspense>
      </main>
      <Footer />
      <MobileActions />
      <AudiencePreferences />
      <OfferPopup />
    </div>
  );
}

function App({ client = queryClient, ssrPath }: { client?: QueryClient; ssrPath?: string } = {}) {
  return (
    <QueryClientProvider client={client}>
      <LocationRouter ssrPath={ssrPath}>
          <AuthProvider>
            <AppContent />
            <Toaster />
          </AuthProvider>
      </LocationRouter>
    </QueryClientProvider>
  );
}

export default App;
