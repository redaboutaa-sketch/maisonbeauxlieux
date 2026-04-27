import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/lib/auth";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import Home from "@/pages/home";
import Espaces from "@/pages/espaces";
import SpaceDetail from "@/pages/space-detail";
import Formations from "@/pages/formations";
import TrainingDetail from "@/pages/training-detail";
import Tarifs from "@/pages/tarifs";
import APropos from "@/pages/a-propos";
import Contact from "@/pages/contact";
import Connexion from "@/pages/connexion";
import Reservation from "@/pages/reservation";
import MonCompte from "@/pages/mon-compte";
import Admin from "@/pages/admin";
import Paiement from "@/pages/paiement";
import PaiementSucces from "@/pages/paiement-succes";
import ReinitialiserMotDePasse from "@/pages/reinitialiser-mot-de-passe";
import OffreLancement from "@/pages/offre-lancement";
import NotFound from "@/pages/not-found";

const pagesWithHero = ["/", "/espaces", "/formations", "/tarifs", "/a-propos", "/contact", "/offre-lancement"];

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
      <Route path="/connexion" component={Connexion} />
      <Route path="/reservation" component={Reservation} />
      <Route path="/paiement" component={Paiement} />
      <Route path="/paiement-succes" component={PaiementSucces} />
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
  const hasHero = pagesWithHero.includes(location) || location.startsWith("/espaces/") || location.startsWith("/formations/");

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className={`flex-1 ${hasHero ? "" : "pt-20"}`}>
        <Router />
      </main>
      <Footer />
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <AppContent />
          <Toaster />
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
