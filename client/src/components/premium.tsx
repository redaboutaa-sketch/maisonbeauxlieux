// Éléments de la charte premium 2027 : boutons, titres centrés à filet doré, bannière à photo fondue.
import type { ReactNode } from "react";
import { OptimizedImage } from "@/components/optimized-image";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mbl-gold-dark";
const button = `inline-flex min-h-12 items-center justify-center gap-2 rounded-md px-6 py-2 text-center font-serif text-[1.08rem] font-semibold leading-tight transition-colors ${focus}`;
export const primaryButton = `${button} bg-mbl-button text-white hover:bg-mbl-button-dark`;
export const secondaryButton = `${button} border border-mbl-ink bg-transparent text-mbl-ink hover:bg-white`;
export const lightButton = `${button} bg-mbl-ivory text-mbl-ink hover:bg-white`;
export const ghostLightButton = `${button} border border-mbl-beige/70 text-mbl-ivory hover:bg-white/10`;
export const sectionTitle = "font-serif text-[2rem] leading-tight text-mbl-ink sm:text-[2.6rem]";
export const paragraph = "text-[15px] leading-relaxed text-mbl-body sm:text-base";
export const panel = "rounded-xl border border-mbl-line bg-white/70";
export const container = "mx-auto w-full max-w-[84rem] px-5 sm:px-8";
export const eyebrow = "text-xs font-semibold uppercase tracking-[.18em] text-mbl-gold-dark";

export const GoldRule = ({ className = "" }: { className?: string }) => <span aria-hidden className={`block h-0.5 w-16 bg-mbl-gold ${className}`} />;
export function CenteredTitle({ id, children, lead }: { id?: string; children: ReactNode; lead?: ReactNode }) {
  return <div className="mx-auto max-w-3xl text-center"><h2 id={id} className={sectionTitle}>{children}</h2><GoldRule className="mx-auto mt-3" />{lead && <p className={`mt-5 ${paragraph}`}>{lead}</p>}</div>;
}

/** Bannière : texte sur crème à gauche, photo réelle fondue à droite ; photo sous le texte sur mobile. */
export function Banner({ image, alt, title, testId, titleTestId, above, children, large = false, position = "center" }: {
  image: string | null; alt: string; title: ReactNode; testId?: string; titleTestId?: string; above?: ReactNode; children?: ReactNode; large?: boolean; position?: string;
}) {
  return <section className="relative overflow-hidden bg-mbl-ivory pt-[4.75rem]" data-testid={testId}>
    <div className={`${container} relative z-10 flex flex-col justify-center ${large ? "py-10 lg:min-h-[clamp(27rem,40.5vw,40rem)]" : "py-9 lg:min-h-[clamp(20rem,28vw,27rem)]"}`}>
      <div className={`min-w-0 ${large ? "lg:max-w-[45%]" : "lg:max-w-[50%]"}`}>
        {above}
        <h1 className={`font-serif text-mbl-ink ${large ? "text-[clamp(2.6rem,5.35vw,5rem)] leading-[1.02]" : "text-[clamp(2.2rem,3.9vw,3.5rem)] leading-[1.06]"}`} data-testid={titleTestId}>{title}</h1>
        <GoldRule className="mt-6" />
        {children}
      </div>
    </div>
    {image && <div className={`relative -mt-6 h-[56vw] max-h-[26rem] w-full lg:absolute lg:inset-y-0 lg:right-0 lg:mt-0 lg:h-auto lg:max-h-none lg:pt-[4.75rem] ${large ? "lg:w-[57%]" : "lg:w-[48%]"}`}>
      <OptimizedImage src={image} alt={alt} fetchPriority="high" sizes={large ? "(min-width: 1024px) 57vw, 100vw" : "(min-width: 1024px) 48vw, 100vw"} className="photo-fade h-full w-full object-cover" style={{ objectPosition: position }} data-testid={large ? "img-home-hero" : undefined} />
    </div>}
  </section>;
}
