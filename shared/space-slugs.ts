// Slugs des espaces (correction du 16/12/2026) : les anciens slugs étaient croisés avec les noms
// (Essentiel ↔ Équilibre, Prestige ↔ Signature). Chaque espace reçoit un slug égal à son nom ; l'ancien slug
// redirige (301) vers le MÊME espace (identifiant inchangé), de sorte que les liens existants ne changent pas de cible.
// La redirection ne s'applique que si l'ancien slug n'existe plus en base (après le script de correction).
export const legacySpaceSlugs: Record<string, string> = {
  "espace-equilibre": "essentiel", // id 10, Essentiel
  "espace-essentiel": "equilibre", // id 11, Équilibre
  "espace-eclat": "eclat", // id 12
  "espace-signature": "prestige", // id 13, Prestige
  "espace-elegance": "elegance", // id 14
  "espace-prestige": "signature", // id 15, Signature
};
