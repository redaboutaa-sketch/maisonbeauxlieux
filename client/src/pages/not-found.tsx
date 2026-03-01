import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-16">
      <div className="text-center">
        <p className="text-7xl font-bold text-primary/20 font-serif" data-testid="text-404">404</p>
        <h1 className="mt-4 font-serif text-2xl font-bold text-foreground" data-testid="text-not-found-title">
          Page introuvable
        </h1>
        <p className="mt-2 text-muted-foreground">
          La page que vous recherchez n'existe pas ou a été déplacée.
        </p>
        <Link href="/">
          <Button variant="outline" className="mt-6" data-testid="button-back-home">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Retour à l'accueil
          </Button>
        </Link>
      </div>
    </div>
  );
}
