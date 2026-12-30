import { shortSpaceName } from "@shared/agenda";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Send } from "lucide-react";
import { Link, useSearch } from "wouter";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { contactRequest } from "@shared/contact-request";
import { sources } from "@shared/commercial";
import { categories, categoryKeys, type SupportCategory } from "@shared/support";
import { supportApi, supportError } from "@/lib/support-api";
import { emitAudience } from "@/lib/audience";

const schema = contactRequest.innerType().omit({ key: true, training: true, space: true });
type Fields = z.infer<typeof schema>;

type Defaults = { category?: SupportCategory; callback?: boolean; title?: string };
const moments = ["Dès que possible", "Le matin", "L’après-midi", "En fin de journée"];

function QuestionForm({ search, defaults }: { search: string; defaults: Defaults }) {
  const params = new URLSearchParams(search);
  const slug = (key: string) => {
    const value = params.get(key);
    return value && /^[a-z0-9-]{1,100}$/.test(value) ? value : undefined;
  };
  const training = slug("formation");
  const space = training ? undefined : slug("espace");
  const parameter = params.get("categorie") as SupportCategory | null;
  const category = parameter && categoryKeys.includes(parameter) ? parameter : training ? "formation" : space ? "location" : defaults.category ?? "";
  const contextPath = training ? `/api/trainings/${training}` : space ? `/api/spaces/${space}` : "";
  const context = useQuery<{ title?: string; name?: string }>({ queryKey: [contextPath], enabled: Boolean(contextPath) });
  const submission = useRef<{ key: string; fingerprint: string }>();
  const running = useRef(false);
  const receipt = useRef<HTMLHeadingElement>(null);
  const [callback, setCallback] = useState(defaults.callback ?? params.get("rappel") === "1");
  const [moment, setMoment] = useState(moments[0]);
  const [reference, setReference] = useState("");
  const [emailEnabled, setEmailEnabled] = useState(false);
  const form = useForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", phone: "", subject: "", message: "", website: "", ...(category ? { category } : {}) },
  });
  const mutation = useMutation({
    mutationFn: (data: Fields) => {
      // Demande de rappel : portée par l’objet, visible telle quelle dans la messagerie de l’équipe.
      const subject = callback ? [`Rappel demandé (${moment.toLowerCase()})`, data.subject?.trim()].filter(Boolean).join(" · ").slice(0, 160) : data.subject;
      const payload = { ...data, subject, training, space };
      const fingerprint = JSON.stringify(payload);
      if (submission.current?.fingerprint !== fingerprint) submission.current = { key: crypto.randomUUID(), fingerprint };
      return supportApi<{ reference: string; created: boolean; emailEnabled: boolean; audienceTicket?: string }>("/api/contact", "POST", { ...payload, key: submission.current.key });
    },
    onSuccess: data => {
      if (data.created && data.audienceTicket) emitAudience(training || space ? "send_first_message" : "submit_contact", {}, data.audienceTicket);
      setReference(data.reference); setEmailEnabled(data.emailEnabled); form.reset();
    },
    onSettled: () => { running.current = false; },
  });
  useEffect(() => { if (reference) receipt.current?.focus(); }, [reference]);

  if (reference) return (
    <section className="rounded-2xl bg-muted/60 p-6 text-center sm:p-10" aria-live="polite">
      <CheckCircle2 className="mx-auto mb-4 h-10 w-10 text-primary" aria-hidden />
      <h2 ref={receipt} tabIndex={-1} className="font-serif text-2xl font-bold">Demande enregistrée</h2>
      <p className="mt-2">Votre référence : <strong className="font-mono" data-testid="contact-reference">{reference}</strong></p>
      <p className="my-4 text-sm text-muted-foreground">
        Conservez cette référence. {emailEnabled
          ? "Un e-mail contenant votre code de suivi est en attente d’envoi. Pour rattacher la demande, connectez-vous avec l’adresse indiquée dans le formulaire."
          : "L’envoi du code de suivi par e-mail n’est pas disponible pour le moment. Votre demande reste enregistrée et consultable par l’équipe."}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button className="min-h-11" asChild><Link href="/mon-compte?vue=messages">Suivre ma demande</Link></Button>
        <Button className="min-h-11" variant="outline" data-testid="button-new-message" onClick={() => {
          submission.current = undefined;
          setReference("");
          mutation.reset();
        }}>Écrire un autre message</Button>
      </div>
    </section>
  );

  return (
    <>
      <h2 className="mb-3 font-serif text-2xl font-bold">{defaults.title ?? "Envoyez-nous un message"}</h2>
      <p className="mb-6 text-sm text-muted-foreground">Les champs marqués d’un astérisque sont obligatoires. L’équipe vous répond dans votre fil de suivi, sans chatbot.</p>
      {context.data && <p className="mb-4 rounded-lg border bg-muted/60 px-4 py-3 text-sm">Votre question concerne : <strong>{context.data.title ?? shortSpaceName(context.data.name ?? "")}</strong></p>}
      {context.isError && <p role="alert" className="mb-4 text-sm text-destructive">Ce contexte n’a pas pu être chargé. <Link className="underline" href="/contact">Écrire sans associer de fiche</Link></p>}
      <Form {...form}>
        <form noValidate onSubmit={form.handleSubmit(data => {
          if (running.current) return;
          if (callback && (data.phone ?? "").replace(/\D/g, "").length < 9) return form.setError("phone", { message: "Indiquez le numéro à rappeler." }, { shouldFocus: true });
          running.current = true;
          mutation.mutate(data);
        })} className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField control={form.control} name="name" render={({ field }) => <FormItem>
              <FormLabel>Nom complet *</FormLabel><FormControl><Input {...field} autoComplete="name" maxLength={120} data-testid="input-contact-name" /></FormControl><FormMessage />
            </FormItem>} />
            <FormField control={form.control} name="email" render={({ field }) => <FormItem>
              <FormLabel>E-mail *</FormLabel><FormControl><Input {...field} type="email" autoComplete="email" maxLength={254} data-testid="input-contact-email" /></FormControl><FormMessage />
            </FormItem>} />
            <FormField control={form.control} name="phone" render={({ field }) => <FormItem>
              <FormLabel>{callback ? "Téléphone *" : "Téléphone (facultatif)"}</FormLabel><FormControl><Input {...field} type="tel" autoComplete="tel" maxLength={35} data-testid="input-contact-phone" /></FormControl><FormMessage />
            </FormItem>} />
            <FormField control={form.control} name="category" render={({ field }) => <FormItem>
              <FormLabel>Catégorie *</FormLabel><FormControl>
                <select {...field} value={field.value ?? ""} className="flex h-10 w-full rounded-md border bg-background px-3 text-sm focus-visible:outline focus-visible:outline-primary">
                  <option value="" disabled>Choisir une catégorie</option>
                  {categoryKeys.map(key => <option key={key} value={key}>{categories[key]}</option>)}
                </select>
              </FormControl><FormMessage />
            </FormItem>} />
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <label className="flex min-h-11 items-center gap-3 text-sm font-medium"><input type="checkbox" className="h-5 w-5 accent-mbl-button" checked={callback} onChange={e => { setCallback(e.target.checked); form.clearErrors("phone"); }} data-testid="input-contact-callback" />Je souhaite être rappelé·e</label>
            {callback && <label className="flex items-center gap-2 text-sm">Moment préféré<select value={moment} onChange={e => setMoment(e.target.value)} className="h-11 rounded-md border bg-background px-3 text-sm" data-testid="input-contact-moment">{moments.map(m => <option key={m}>{m}</option>)}</select></label>}
          </div>
          <FormField control={form.control} name="subject" render={({ field }) => <FormItem>
            <FormLabel>Objet (facultatif)</FormLabel><FormControl><Input {...field} maxLength={160} data-testid="input-contact-subject" /></FormControl><FormMessage />
          </FormItem>} />
          <FormField control={form.control} name="message" render={({ field }) => <FormItem>
            <FormLabel>Message *</FormLabel><FormControl><Textarea {...field} rows={5} maxLength={4000} data-testid="input-contact-message" /></FormControl><FormMessage />
          </FormItem>} />
          <label className="block space-y-2 text-sm font-medium"><span>Comment nous avez-vous connus ? (facultatif)</span>
            <select {...form.register("source")} className="flex h-11 w-full rounded-md border bg-background px-3 text-sm font-normal focus-visible:outline focus-visible:outline-primary" data-testid="select-contact-source">
              <option value="">Choisir</option>{Object.entries(sources).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
          <input type="text" tabIndex={-1} aria-hidden hidden autoComplete="off" {...form.register("website")} />
          <p className="text-sm text-muted-foreground">Vos coordonnées servent à traiter cette demande. N’indiquez pas de mot de passe ni de donnée sensible. <Link href="/confidentialite" className="font-medium underline">Confidentialité</Link>.</p>
          {mutation.isError && <p role="alert" className="text-sm text-destructive">{supportError(mutation.error)}</p>}
          <Button className="min-h-11" type="submit" disabled={mutation.isPending} data-testid="button-send-contact">
            {mutation.isPending ? "Enregistrement…" : "Envoyer le message"} <Send className="ml-2 h-4 w-4" aria-hidden />
          </Button>
        </form>
      </Form>
    </>
  );
}

export function ContactRequestForm(defaults: Defaults) {
  const search = useSearch();
  const [clientSearch, setClientSearch] = useState("");
  useEffect(() => {
    setClientSearch(search);
    if (window.location.hash === "#message") document.getElementById("message")?.scrollIntoView();
  }, [search]);
  return <div id="message" className="scroll-mt-28"><QuestionForm key={clientSearch} search={clientSearch} defaults={defaults} /></div>;
}
