import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { MapPin, Phone, Mail, Clock, Send, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { useSiteContent } from "@/lib/site-content";
import { OptimizedImage } from "@/components/optimized-image";

const contactSchema = z.object({
  name: z.string().min(2, "Le nom doit contenir au moins 2 caractères"),
  email: z.string().email("Adresse e-mail invalide"),
  phone: z.string().min(6, "Numéro de téléphone requis"),
  subject: z.string().optional(),
  message: z.string().min(10, "Le message doit contenir au moins 10 caractères"),
});

type ContactForm = z.infer<typeof contactSchema>;

export default function Contact() {
  const { toast } = useToast();
  const { c } = useSiteContent();
  const [submitted, setSubmitted] = useState(false);

  const form = useForm<ContactForm>({
    resolver: zodResolver(contactSchema),
    defaultValues: { name: "", email: "", phone: "", subject: "", message: "" },
  });

  const mutation = useMutation({
    mutationFn: async (data: ContactForm) => {
      await apiRequest("POST", "/api/contact", data);
    },
    onSuccess: () => {
      setSubmitted(true);
      form.reset();
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible d'envoyer le message.", variant: "destructive" });
    },
  });

  return (
    <div>
      <section className="relative h-[60vh] min-h-[400px] overflow-hidden">
        <div className="absolute inset-0">
          <OptimizedImage
            src="/images/section-beauty-products.png"
            alt="Contacter Maison Beauxlieux — coworking beauté Vendeville, près de Lille"
            className="h-full w-full object-cover"
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-black/40" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-3xl px-6">
            <h1 className="font-serif text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl lg:text-6xl" data-testid="text-contact-title">
              Contactez-nous
            </h1>
            <p className="mt-6 text-lg text-white/80">
              Une question, un projet ? N'hésitez pas à nous écrire.
            </p>
          </div>
        </div>
      </section>

      <section className="py-24 bg-white">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid gap-16 lg:grid-cols-5">
            <div className="lg:col-span-3">
              {submitted ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="mb-6 inline-flex h-20 w-20 items-center justify-center rounded-full bg-[#f9f6f2]">
                    <CheckCircle2 className="h-10 w-10 text-primary" />
                  </div>
                  <h2 className="font-serif text-2xl font-bold text-[#2c2c2c]">Message envoyé</h2>
                  <p className="mt-3 text-[#888]">Nos équipes vous reviennent au plus vite !</p>
                  <Button
                    variant="outline"
                    className="mt-8 uppercase tracking-widest text-xs"
                    onClick={() => setSubmitted(false)}
                    data-testid="button-new-message"
                  >
                    Envoyer un autre message
                  </Button>
                </div>
              ) : (
                <div>
                  <h2 className="font-serif text-2xl font-bold text-[#2c2c2c] mb-8">Envoyez-nous un message</h2>
                  <Form {...form}>
                    <form onSubmit={form.handleSubmit((data) => mutation.mutate(data))} className="space-y-6">
                      <div className="grid gap-6 sm:grid-cols-2">
                        <FormField
                          control={form.control}
                          name="name"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-xs uppercase tracking-widest text-[#888]">Nom complet</FormLabel>
                              <FormControl>
                                <Input placeholder="Votre nom" className="border-[#ddd] bg-transparent" {...field} data-testid="input-contact-name" />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="email"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-xs uppercase tracking-widest text-[#888]">E-mail</FormLabel>
                              <FormControl>
                                <Input type="email" placeholder="votre@email.com" className="border-[#ddd] bg-transparent" {...field} data-testid="input-contact-email" />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                      <div className="grid gap-6 sm:grid-cols-2">
                        <FormField
                          control={form.control}
                          name="phone"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-xs uppercase tracking-widest text-[#888]">Téléphone</FormLabel>
                              <FormControl>
                                <Input placeholder="06 00 00 00 00" className="border-[#ddd] bg-transparent" {...field} data-testid="input-contact-phone" />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="subject"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="text-xs uppercase tracking-widest text-[#888]">Sujet (optionnel)</FormLabel>
                              <FormControl>
                                <Input placeholder="Objet de votre message" className="border-[#ddd] bg-transparent" {...field} data-testid="input-contact-subject" />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                      <FormField
                        control={form.control}
                        name="message"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs uppercase tracking-widest text-[#888]">Message</FormLabel>
                            <FormControl>
                              <Textarea rows={6} placeholder="Votre message..." className="border-[#ddd] bg-transparent" {...field} data-testid="input-contact-message" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <Button
                        type="submit"
                        disabled={mutation.isPending}
                        className="uppercase tracking-widest text-xs px-8"
                        data-testid="button-send-contact"
                      >
                        {mutation.isPending ? "Envoi..." : "Envoyer"}
                        <Send className="ml-2 h-3.5 w-3.5" />
                      </Button>
                    </form>
                  </Form>
                </div>
              )}
            </div>

            <div className="lg:col-span-2">
              <h2 className="font-serif text-2xl font-bold text-[#2c2c2c] mb-8">Informations</h2>
              <div className="space-y-6">
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f9f6f2]">
                    <MapPin className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#2c2c2c] uppercase tracking-wider">Adresse</p>
                    <p className="mt-1 text-sm text-[#888]" data-testid="text-contact-address">
                      {c("contact", "address", "21 Bis Rue de Faches, 59175 Vendeville")} (près de Lille)
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f9f6f2]">
                    <Phone className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#2c2c2c] uppercase tracking-wider">Téléphone</p>
                    <p className="mt-1 text-sm text-[#888]" data-testid="text-contact-phone">
                      {c("contact", "phone", "03.20.16.09.15")}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f9f6f2]">
                    <Mail className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#2c2c2c] uppercase tracking-wider">E-mail</p>
                    <p className="mt-1 text-sm text-[#888]" data-testid="text-contact-email">
                      {c("contact", "email", "maison.beauxlieux@gmail.com")}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f9f6f2]">
                    <Clock className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#2c2c2c] uppercase tracking-wider">Horaires</p>
                    <p className="mt-1 text-sm text-[#888]" data-testid="text-contact-hours-weekday">
                      {c("contact", "hours_weekday", "Lun - Sam : 9h - 20h")}
                    </p>
                    <p className="text-sm text-[#888]" data-testid="text-contact-hours-weekend">
                      {c("contact", "hours_weekend", "Dim : sur RDV")}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
