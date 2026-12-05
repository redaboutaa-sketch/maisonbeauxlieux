import { Link, useLocation } from "wouter";
import { CalendarDays, Flower2, Users } from "lucide-react";
import { asset } from "../api";
import { LOGO } from "../ui";

export const WELCOME_KEY = "mbl-welcome-seen";
export function Welcome() {
  const [, navigate] = useLocation();
  const start = () => { try { localStorage.setItem(WELCOME_KEY, "1"); } catch { /* */ } navigate("/", { replace: true }); };
  return <main className="welcome" id="contenu">
    <div className="photo">
      <img src={asset("/images/section-cabin.webp")} alt="Cabine de soin lumineuse de la Maison Beauxlieux" />
      <div className="logo-wrap"><img src={asset(LOGO)} alt="Maison Beauxlieux" /></div>
    </div>
    <div className="content">
      <h1 className="tagline">Réservez votre espace beauté, quand vous en avez besoin.</h1>
      <ul className="benefits">
        <li><CalendarDays size={30} strokeWidth={1.3} aria-hidden />Réservation flexible</li>
        <li><Flower2 size={30} strokeWidth={1.3} aria-hidden />Espaces équipés</li>
        <li><Users size={30} strokeWidth={1.3} aria-hidden />Communauté professionnelle</li>
      </ul>
      <button type="button" className="btn btn-primary btn-block" onClick={start}>Commencer</button>
      <p style={{ marginTop: 16 }}>Déjà un compte ? <Link href="/connexion?retour=/" onClick={() => { try { localStorage.setItem(WELCOME_KEY, "1"); } catch { /* */ } }} style={{ fontWeight: 700 }}>Se connecter</Link></p>
    </div>
  </main>;
}
