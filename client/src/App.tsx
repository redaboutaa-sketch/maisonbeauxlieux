import { Switch, Route, useLocation, Router as LocationRouter } from "wouter";
import { lazy, Suspense } from "react";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { PageSeo } from "@/lib/page-seo";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/lib/auth";
import { Navbar } from "@/components/navbar";
import { MobileActions } from "@/components/mobile-actions";
import { Footer } from "@/components/footer";
import { AudiencePreferences } from "@/components/audience-preferences";
import Home from "@/pages/home";
import Espaces from "@/pages/espaces";
import SpaceDetail from "@/pages/space-detail";
import Formations from "@/pages/formations";
import TrainingDetail from "@/pages/training-detail";
import Tarifs from "@/pages/tarifs";
import APropos from "@/pages/a-propos";
import Contact from "@/pages/contact";
import Confidentialite from "@/pages/confidentialite";
import Calendrier from "@/pages/calendrier";
import Temoignages from "@/pages/temoignages";
import Landing from "@/pages/landing";
import Conseils, { Conseil } from "@/pages/conseils";
import { landingPage, landingPages } from "@shared/landing-pages";
const Connexion = lazy(() => import("@/pages/connexion"));
const InscriptionFormation = lazy(() => import("@/pages/inscription-formation"));
const ReservationEspace = lazy(() => import("@/pages/reservation-espace"));
const DonnerUnAvis = lazy(() => import("@/pages/donner-un-avis"));
const Reservation = lazy(() => import("@/pages/reservation"));
const MonCompte = lazy(() => import("@/pages/mon-compte"));
const Admin = lazy(() => import("@/pages/admin"));
const Paiement = lazy(() => import("@/pages/paiement"));
const PaiementSucces = lazy(() => import("@/pages/paiement-succes"));
const PaiementRetour = lazy(() => import("@/pages/paiement-retour"));
const ReinitialiserMotDePasse = lazy(() => import("@/pages/reinitialiser-mot-de-passe"));
import OffreLancement from "@/pages/offre-lancement";
import NotFound from "@/pages/not-found";
import OnlineBookingUnavailable from "@/pages/online-booking-unavailable";
import { ONLINE_PAYMENTS_ENABLED } from "@shared/payment-policy";

const pagesWithHero = ["/", "/espaces", "/formations", "/tarifs", "/a-propos", "/contact", "/offre-lancement", "/calendrier"];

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
    </div>
  );
}

function App({ client = queryClient, ssrPath }: { client?: QueryClient; ssrPath?: string } = {}) {
  return (
    <QueryClientProvider client={client}>
      <LocationRouter ssrPath={ssrPath}>
        <TooltipProvider>
          <AuthProvider>
            <AppContent />
            <Toaster />
          </AuthProvider>
        </TooltipProvider>
      </LocationRouter>
    </QueryClientProvider>
  );
}

export default App;
