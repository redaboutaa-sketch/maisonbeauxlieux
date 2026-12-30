// Formulaire chargé à l'approche de l'écran : les pages qui le portent en bas ne ralentissent pas à l'ouverture.
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import type { SupportCategory } from "@shared/support";

const Form = lazy(() => import("@/components/contact-request-form").then(m => ({ default: m.ContactRequestForm })));
export function LazyContactForm(props: { category?: SupportCategory; callback?: boolean; title?: string }) {
  const box = useRef<HTMLDivElement>(null), [near, setNear] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setNear(true); observer.disconnect(); } }, { rootMargin: "600px" });
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const waiting = <p className="min-h-[34rem]"><Link className="underline" href="/contact#message">Ouvrir le formulaire de contact</Link></p>;
  return <div ref={box}>{near ? <Suspense fallback={waiting}><Form {...props} /></Suspense> : waiting}</div>;
}
