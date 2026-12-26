import type { ReactNode } from "react";
import { Link } from "wouter";

/** Liens [texte](/page) et **gras** ; tout le reste est affiché comme du texte (aucun HTML interprété). */
function inline(text: string): ReactNode[] {
  return text.split(/(\[[^\]]+\]\([^)\s]+\)|\*\*[^*]+\*\*)/g).map((part, i) => {
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      if (/^\/(?!\/)/.test(link[2])) return <Link key={i} href={link[2]} className="font-medium text-mbl-gold-dark underline underline-offset-2">{link[1]}</Link>;
      if (/^https:\/\//.test(link[2])) return <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer" className="font-medium text-mbl-gold-dark underline underline-offset-2">{link[1]}</a>;
      return link[1];
    }
    const bold = /^\*\*([^*]+)\*\*$/.exec(part);
    return bold ? <strong key={i}>{bold[1]}</strong> : part;
  });
}
/** Texte d'article : ## titre, ### sous-titre, listes « - » et paragraphes séparés par une ligne vide. */
export function ArticleText({ text }: { text: string }) {
  return <>{text.replace(/\r/g, "").split(/\n{2,}/).map(b => b.trim()).filter(Boolean).map((block, i) => {
    if (block.startsWith("### ")) return <h3 key={i} className="mt-8 font-serif text-xl text-mbl-ink">{inline(block.slice(4))}</h3>;
    if (block.startsWith("## ")) return <h2 key={i} className="mt-10 font-serif text-2xl text-mbl-ink sm:text-3xl">{inline(block.slice(3))}</h2>;
    const lines = block.split("\n");
    if (lines.every(l => l.startsWith("- "))) return <ul key={i} className="mt-4 list-disc space-y-2 pl-6 leading-relaxed">{lines.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul>;
    return <p key={i} className="mt-4 whitespace-pre-line leading-relaxed">{inline(block)}</p>;
  })}</>;
}
