import { useEffect } from "react";
import { Redirect, Route, Router, Switch, useLocation } from "wouter";
import { Assistance, Account, Deletion, DeletionDone, Forgot, Login, Notifications, Profile, Register } from "./screens/account";
import { Claim } from "./screens/claim";
import { Forfaits } from "./screens/forfaits";
import { PaymentReturn } from "./screens/payment";
import { Home } from "./screens/home";
import { RequestScreen } from "./screens/request";
import { ReservationScreen, Reservations } from "./screens/reservations";
import { Results } from "./screens/search";
import { SpaceScreen } from "./screens/space";
import { Spaces } from "./screens/spaces";
import { WELCOME_KEY, Welcome } from "./screens/welcome";
import { basePath, useMe } from "./lib";
import { Notice, PageHead, Shell } from "./ui";

function FirstLaunch() {
  const me = useMe();
  let seen = true;
  try { seen = localStorage.getItem(WELCOME_KEY) === "1"; } catch { /* */ }
  // Écran de bienvenue : premier lancement uniquement, jamais imposé à un compte connecté ni avant chaque réservation.
  if (!seen && !me.isLoading && !me.data) return <Redirect to="/bienvenue" replace />;
  return <Home />;
}
function ScrollTop() {
  const [loc] = useLocation();
  useEffect(() => { window.scrollTo(0, 0); document.getElementById("contenu")?.focus({ preventScroll: true }); }, [loc]);
  return null;
}
function Titles() {
  const [loc] = useLocation();
  useEffect(() => {
    const name = loc === "/" ? "Accueil" : loc.startsWith("/espaces/") ? "Espace" : ({ "/espaces": "Espaces", "/reservations": "Réservations", "/forfaits": "Forfaits", "/compte": "Compte",
      "/recherche": "Disponibilités", "/demande": "Récapitulatif", "/connexion": "Connexion", "/paiement/retour": "Paiement", "/inscription": "Créer un compte", "/bienvenue": "Bienvenue" } as Record<string, string>)[loc] ?? "Maison Beaux Lieux";
    document.title = `${name} · Maison Beaux Lieux`;
  }, [loc]);
  return null;
}

export function App() {
  return <Router base={basePath}>
    <ScrollTop /><Titles />
    <Switch>
      <Route path="/" component={FirstLaunch} />
      <Route path="/bienvenue" component={Welcome} />
      <Route path="/recherche" component={Results} />
      <Route path="/espaces" component={Spaces} />
      <Route path="/espaces/:slug" component={SpaceScreen} />
      <Route path="/demande" component={RequestScreen} />
      <Route path="/reservations" component={Reservations} />
      <Route path="/reservations/:id" component={ReservationScreen} />
      <Route path="/forfaits" component={Forfaits} />
      <Route path="/paiement/retour" component={PaymentReturn} />
      <Route path="/compte" component={Account} />
      <Route path="/compte/profil" component={Profile} />
      <Route path="/compte/notifications" component={Notifications} />
      <Route path="/compte/assistance" component={Assistance} />
      <Route path="/compte/suppression" component={Deletion} />
      <Route path="/compte/supprime" component={DeletionDone} />
      <Route path="/compte/rattacher" component={Claim} />
      <Route path="/connexion" component={Login} />
      <Route path="/inscription" component={Register} />
      <Route path="/mot-de-passe-oublie" component={Forgot} />
      <Route><Shell><PageHead title="Page introuvable" back="/" /><Notice tone="neutral">Cette page n’existe pas.</Notice></Shell></Route>
    </Switch>
  </Router>;
}
