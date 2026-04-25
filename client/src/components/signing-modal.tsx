import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { CheckCircle2, PenLine, ScrollText, FileText, ArrowRight, ArrowLeft, ShieldCheck } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

const STATUTS = [
  "Auto-entrepreneur / Micro-entrepreneur",
  "EURL",
  "SARL",
  "SAS / SASU",
  "SA",
  "Société civile",
  "Libéral",
  "Autre",
];

const proSchema = z.object({
  denomination: z.string().min(2, "Requis"),
  statutJuridique: z.string().min(1, "Requis"),
  siret: z.string().min(9, "SIRET invalide (14 chiffres)").max(17),
  adressePro: z.string().min(5, "Adresse requise"),
});

const signatureSchema = z.object({
  signatoryName: z.string().min(3, "Veuillez saisir votre nom complet"),
});

type ProData = z.infer<typeof proSchema>;

function ContractText({ data }: { data: ProData }) {
  const today = format(new Date(), "d MMMM yyyy", { locale: fr });
  return (
    <div className="text-xs text-foreground/80 leading-relaxed space-y-3">
      <p className="text-center font-bold uppercase text-sm">CONTRAT DE MISE À DISPOSITION D'ESPACE<br />COWORKING ESTHÉTIQUE &amp; BIEN-ÊTRE<br />ENTRE LES SOUSSIGNÉS</p>
      <p>Le Centre <strong>"Maison Beaux Lieux" by TFN (SAS)</strong><br />21bis Rue de Faches 59175 VENDEVILLE — SIRET : 93018273800011<br />Représenté par Monsieur CHMAATI Nasraddin, Dirigeant, ci-après désigné <strong>« le Centre »</strong>,</p>
      <p><strong>Le(la) Professionnel(le)</strong><br />{data.denomination || "[Nom / Dénomination]"}<br />{data.statutJuridique || "[Statut juridique]"}<br />{data.siret || "[SIRET]"}<br />{data.adressePro || "[Adresse]"}<br />Ci-après désigné <strong>« le(la) Professionnel(le) »</strong>,</p>
      <p className="font-semibold">Il a été convenu et arrêté ce qui suit :</p>
      <p><strong>ARTICLE 1 – OBJET</strong><br />Le présent contrat a pour objet de définir les conditions dans lesquelles le Centre met à disposition du Professionnel un espace de travail équipé au sein de son établissement en vue de l'exercice d'une activité esthétique et/ou de bien-être. Cette mise à disposition constitue une prestation de services et ne saurait être assimilée à un bail commercial ou professionnel.</p>
      <p><strong>ARTICLE 2 – INDÉPENDANCE DES PARTIES</strong><br />Le Professionnel exerce son activité en toute indépendance et sans lien de subordination juridique à l'égard du Centre. Le présent contrat ne constitue ni un contrat de travail, ni une association, ni une société de fait.</p>
      <p><strong>ARTICLE 3 – CONDITIONS FINANCIÈRES</strong><br />En contrepartie de la mise à disposition de l'espace, le Professionnel s'engage à verser au Centre une redevance dont les modalités sont définies par la formule choisie. Le montant est payé lors de la réservation sur son espace intranet. Tout retard de paiement entraîne, de plein droit, des pénalités de retard.</p>
      <p><strong>ARTICLE 4 – DÉPÔT DE GARANTIE</strong><br />À titre de garantie de l'exécution de ses obligations, le Professionnel verse à la signature un dépôt de garantie de 400€. Ce dépôt pourra être conservé en cas de manquement.</p>
      <p><strong>ARTICLE 5 – DURÉE ET RÉSILIATION</strong><br />Le contrat est conclu pour une durée indéterminée. Chaque partie peut y mettre fin sous réserve d'un préavis de 30 jours notifié par recommandé avec accusé de réception. Le Centre peut résilier sans préavis ni indemnité en cas de manquement grave.</p>
      <p><strong>ARTICLE 6 – RESPONSABILITÉ PROFESSIONNELLE</strong><br />Le Professionnel assume seul l'entière responsabilité de son activité, des prestations réalisées, des produits utilisés et des conseils dispensés. Il s'engage à garantir le Centre contre toute réclamation résultant de son activité.</p>
      <p><strong>ARTICLE 7 – ASSURANCE</strong><br />Le Professionnel s'engage à souscrire et maintenir en vigueur une assurance Responsabilité Civile Professionnelle couvrant l'ensemble des risques liés à son activité, et à en justifier auprès du Centre.</p>
      <p><strong>ARTICLE 8 – CONFORMITÉ RÉGLEMENTAIRE</strong><br />Le Professionnel déclare être en parfaite conformité avec l'ensemble des obligations légales, administratives, fiscales et sociales. Il certifie être titulaire des diplômes et autorisations nécessaires.</p>
      <p><strong>ARTICLE 9 – UTILISATION DES LOCAUX</strong><br />Le Professionnel s'engage à utiliser les locaux conformément à leur destination, dans le respect des règles de sécurité et d'hygiène. Il veillera à maintenir les lieux en parfait état de propreté.</p>
      <p><strong>ARTICLE 10 – MATÉRIEL ET PRODUITS</strong><br />Le Professionnel utilise son propre matériel et ses propres produits, sous sa seule responsabilité, et garantit leur conformité à la réglementation.</p>
      <p><strong>ARTICLE 11 – CLIENTÈLE</strong><br />Le Professionnel conserve l'entière propriété de sa clientèle et assure de manière totalement autonome la gestion de ses rendez-vous et encaissements.</p>
      <p><strong>ARTICLE 12 – NON-CONCURRENCE</strong><br />Pendant la durée du contrat et 1 mois après sa cessation, le Professionnel s'engage à ne pas exercer une activité concurrente dans un établissement similaire situé dans un rayon de 20 km.</p>
      <p><strong>ARTICLE 13 – CONFIDENTIALITÉ</strong><br />Le Professionnel s'engage à conserver strictement confidentielles toutes les informations relatives au Centre, à son organisation, à sa clientèle et à son fonctionnement, sans limitation de durée.</p>
      <p><strong>ARTICLE 14 – IMAGE ET COMPORTEMENT</strong><br />Le Professionnel s'engage à adopter un comportement conforme aux exigences de la profession et à préserver l'image et la réputation du Centre.</p>
      <p><strong>ARTICLE 15 – LIMITATION DE RESPONSABILITÉ DU CENTRE</strong><br />Le Centre ne saurait être tenu responsable des pertes d'exploitation, du manque à gagner ou de tout dommage indirect subi par le Professionnel.</p>
      <p><strong>ARTICLE 16 – DONNÉES PERSONNELLES</strong><br />Chaque partie est responsable du respect de la réglementation RGPD applicable à ses données. Le Professionnel est seul responsable des données de sa clientèle.</p>
      <p><strong>ARTICLE 17 – CARACTÈRE PERSONNEL DU CONTRAT</strong><br />Le présent contrat est conclu intuitu personae. Il ne pourra être cédé, transféré ou sous-loué sans accord préalable et écrit du Centre.</p>
      <p><strong>ARTICLE 18 – RÈGLEMENT INTÉRIEUR</strong><br />Le Professionnel reconnaît avoir pris connaissance du règlement intérieur annexé et s'engage à s'y conformer strictement.</p>
      <p><strong>ARTICLE 19 – VIDÉOSURVEILLANCE</strong><br />Le Centre informe le Professionnel de la mise en place d'un dispositif de vidéosurveillance limité aux zones d'entrée, d'accueil et aux issues de secours. Les espaces de soins et zones privatives ne sont pas couverts.</p>
      <p><strong>ARTICLE 20 – FORCE MAJEURE</strong><br />Aucune partie ne pourra être tenue responsable en cas d'inexécution résultant d'un événement de force majeure tel que défini par la jurisprudence française.</p>
      <p><strong>ARTICLE 21 – DROIT APPLICABLE ET LITIGES</strong><br />Le présent contrat est soumis au droit français. Tout litige relèvera des tribunaux du ressort du siège du Centre.</p>
      <p className="pt-2 text-center">Fait à Vendeville, le {today} — En deux exemplaires originaux.</p>
    </div>
  );
}

function RulesText() {
  return (
    <div className="text-xs text-foreground/80 leading-relaxed space-y-3">
      <p className="text-center font-bold uppercase text-sm">RÈGLEMENT INTÉRIEUR PRESTATAIRES<br />COWORKING ESTHÉTIQUE &amp; BIEN-ÊTRE</p>
      <p className="italic">Le présent règlement s'impose à l'ensemble des professionnels exerçant dans les locaux ainsi qu'à toute personne qu'ils y introduisent.</p>
      <p><strong>ARTICLE 1 – ACCÈS ET CONDITIONS D'UTILISATION</strong><br />L'accès au Centre est strictement réservé aux professionnels autorisés et à leur clientèle, exclusivement dans le cadre de rendez-vous. Le Centre peut refuser l'accès à toute personne perturbatrice.</p>
      <p><strong>ARTICLE 2 – ORGANISATION ET HORAIRES</strong><br />Le Professionnel conserve sa liberté d'organisation mais s'engage à respecter les horaires d'ouverture du Centre. Toute présence hors horaires requiert une autorisation préalable.</p>
      <p><strong>ARTICLE 3 – UTILISATION DES LOCAUX</strong><br />Les espaces doivent être utilisés conformément à leur destination. Le Professionnel s'engage à restituer les lieux dans un état de propreté irréprochable après chaque utilisation. Toute modification est interdite sans accord écrit.</p>
      <p><strong>ARTICLE 4 – HYGIÈNE ET SALUBRITÉ</strong><br />Le Professionnel est tenu de respecter scrupuleusement les règles d'hygiène applicables à son activité : nettoyage et désinfection de l'espace après chaque client, utilisation de matériel propre et conforme. Tout manquement peut justifier une exclusion immédiate.</p>
      <p><strong>ARTICLE 5 – MATÉRIEL ET PRODUITS</strong><br />Le Professionnel utilise exclusivement du matériel et des produits conformes à la réglementation applicable. L'utilisation de produits périmés ou présentant un risque est strictement prohibée.</p>
      <p><strong>ARTICLE 6 – SÉCURITÉ</strong><br />Le Professionnel respecte l'ensemble des consignes de sécurité : ne pas entraver les issues de secours, ne pas introduire de matériel dangereux, signaler sans délai tout incident ou situation dangereuse.</p>
      <p><strong>ARTICLE 7 – COMPORTEMENT ET IMAGE</strong><br />Le Professionnel s'engage à adopter un comportement professionnel et respectueux en toutes circonstances, à maintenir une présentation et une tenue professionnelle adaptées à l'activité.</p>
      <p><strong>ARTICLE 8 – NUISANCES ET TRANQUILLITÉ</strong><br />Le Professionnel s'interdit de générer des nuisances sonores, olfactives ou environnementales susceptibles d'incommoder les autres utilisateurs.</p>
      <p><strong>ARTICLE 9 – GESTION DE LA CLIENTÈLE</strong><br />Le Professionnel assure de manière autonome la gestion de sa clientèle : ponctualité, organisation des rendez-vous, gestion des retards et annulations avec professionnalisme.</p>
      <p><strong>ARTICLE 10 – INTERDICTIONS GÉNÉRALES</strong><br />Il est strictement interdit de fumer ou vapoter, de consommer de l'alcool ou substances illicites, d'exercer une activité non déclarée, ou de sous-louer tout ou partie de l'espace.</p>
      <p><strong>ARTICLE 11 – VIDÉOSURVEILLANCE</strong><br />Un dispositif de vidéosurveillance est présent aux zones d'entrée, d'accueil et aux issues de secours à des fins de sécurité. Les espaces de soins et zones privatives ne sont pas couverts.</p>
      <p><strong>ARTICLE 12 – EFFETS PERSONNELS</strong><br />Le Professionnel demeure seul responsable de ses effets personnels, de son matériel et de ses produits. Le Centre décline toute responsabilité en cas de perte, vol ou détérioration, sauf faute grave.</p>
      <p><strong>ARTICLE 13 – SANCTIONS</strong><br />Tout manquement au présent règlement pourra donner lieu à des mesures proportionnées allant de l'avertissement à la résiliation immédiate du contrat.</p>
      <p><strong>ARTICLE 14 – MODIFICATION DU RÈGLEMENT</strong><br />Le Centre se réserve le droit de modifier le présent règlement à tout moment afin de l'adapter aux nécessités de fonctionnement ou aux évolutions réglementaires.</p>
      <p><strong>ARTICLE 15 – ACCEPTATION</strong><br />Le Professionnel reconnaît avoir pris connaissance du présent règlement intérieur, en accepter les termes sans réserve et s'engage à s'y conformer strictement.</p>
    </div>
  );
}

type Step = "pro" | "contract" | "rules" | "sign";
const STEPS: Step[] = ["pro", "contract", "rules", "sign"];
const STEP_LABELS: Record<Step, string> = {
  pro: "Informations",
  contract: "Contrat",
  rules: "Règlement",
  sign: "Signature",
};
const STEP_ICONS: Record<Step, typeof FileText> = {
  pro: FileText,
  contract: ScrollText,
  rules: ScrollText,
  sign: PenLine,
};

interface SigningModalProps {
  open: boolean;
  onSigned: () => void;
  onClose: () => void;
  user: { firstName: string; lastName: string };
}

export function SigningModal({ open, onSigned, onClose, user }: SigningModalProps) {
  const { toast } = useToast();
  const [step, setStep] = useState<Step>("pro");
  const [proData, setProData] = useState<ProData>({ denomination: "", statutJuridique: "", siret: "", adressePro: "" });
  const [contractAccepted, setContractAccepted] = useState(false);
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [signing, setSigning] = useState(false);

  const proForm = useForm<ProData>({
    resolver: zodResolver(proSchema),
    defaultValues: proData,
  });

  const signForm = useForm<z.infer<typeof signatureSchema>>({
    resolver: zodResolver(signatureSchema),
    defaultValues: { signatoryName: `${user.firstName} ${user.lastName}` },
  });

  const stepIndex = STEPS.indexOf(step);

  function handleProNext(data: ProData) {
    setProData(data);
    setStep("contract");
  }

  async function handleSign(data: z.infer<typeof signatureSchema>) {
    setSigning(true);
    try {
      const res = await apiRequest("POST", "/api/signatures", {
        ...proData,
        signatoryName: data.signatoryName,
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message);
      }
      await queryClient.invalidateQueries({ queryKey: ["/api/signatures/my"] });
      toast({ title: "Documents signés", description: "Votre signature électronique a été enregistrée." });
      onSigned();
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    } finally {
      setSigning(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
          <DialogTitle className="flex items-center gap-2 font-serif">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Signature des documents contractuels
          </DialogTitle>
          <div className="flex items-center gap-1 mt-3">
            {STEPS.map((s, i) => {
              const Icon = STEP_ICONS[s];
              const active = step === s;
              const done = STEPS.indexOf(step) > i;
              return (
                <div key={s} className="flex items-center gap-1">
                  <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                    done ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                    active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                  }`}>
                    {done ? <CheckCircle2 className="h-3 w-3" /> : <Icon className="h-3 w-3" />}
                    {STEP_LABELS[s]}
                  </div>
                  {i < STEPS.length - 1 && <div className={`h-px w-4 ${done ? "bg-green-400" : "bg-border"}`} />}
                </div>
              );
            })}
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {/* STEP 1: Informations professionnelles */}
          {step === "pro" && (
            <Form {...proForm}>
              <form onSubmit={proForm.handleSubmit(handleProNext)} className="space-y-4" id="pro-form">
                <p className="text-sm text-muted-foreground">
                  Ces informations figureront dans votre contrat de mise à disposition d'espace.
                </p>
                <FormField control={proForm.control} name="denomination" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nom / Dénomination <span className="text-destructive">*</span></FormLabel>
                    <FormControl><Input placeholder="Ex : Marie Dupont ou Studio Beauté SARL" {...field} data-testid="input-denomination" /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={proForm.control} name="statutJuridique" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Statut juridique <span className="text-destructive">*</span></FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger data-testid="select-statut-juridique"><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      </FormControl>
                      <SelectContent>{STATUTS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={proForm.control} name="siret" render={({ field }) => (
                  <FormItem>
                    <FormLabel>SIRET <span className="text-destructive">*</span></FormLabel>
                    <FormControl><Input placeholder="00000000000000" maxLength={17} {...field} data-testid="input-siret" /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={proForm.control} name="adressePro" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Adresse professionnelle <span className="text-destructive">*</span></FormLabel>
                    <FormControl><Input placeholder="Ex : 12 rue de la Paix, 75001 Paris" {...field} data-testid="input-adresse-pro" /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </form>
            </Form>
          )}

          {/* STEP 2: Contrat */}
          {step === "contract" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Lisez attentivement le contrat ci-dessous. Vos informations professionnelles ont été pré-remplies.</p>
              <div className="overflow-y-auto max-h-80 rounded-lg border bg-muted/20 p-4" data-testid="contract-text">
                <ContractText data={proData} />
              </div>
              <div className="flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4" data-testid="checkbox-contract">
                <Checkbox
                  id="contract-accept"
                  checked={contractAccepted}
                  onCheckedChange={(v) => setContractAccepted(!!v)}
                />
                <label htmlFor="contract-accept" className="text-sm font-medium cursor-pointer leading-snug">
                  J'ai lu et j'accepte les termes du <strong>Contrat de mise à disposition d'espace coworking esthétique &amp; bien-être</strong> dans son intégralité.
                </label>
              </div>
            </div>
          )}

          {/* STEP 3: Règlement intérieur */}
          {step === "rules" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Lisez attentivement le règlement intérieur prestataires ci-dessous.</p>
              <div className="overflow-y-auto max-h-80 rounded-lg border bg-muted/20 p-4" data-testid="rules-text">
                <RulesText />
              </div>
              <div className="flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4" data-testid="checkbox-rules">
                <Checkbox
                  id="rules-accept"
                  checked={rulesAccepted}
                  onCheckedChange={(v) => setRulesAccepted(!!v)}
                />
                <label htmlFor="rules-accept" className="text-sm font-medium cursor-pointer leading-snug">
                  J'ai lu et j'accepte sans réserve le <strong>Règlement intérieur Prestataires</strong> du Centre Maison Beaux Lieux.
                </label>
              </div>
            </div>
          )}

          {/* STEP 4: Signature électronique */}
          {step === "sign" && (
            <Form {...signForm}>
              <form onSubmit={signForm.handleSubmit(handleSign)} className="space-y-5" id="sign-form">
                <div className="rounded-lg border border-green-200 bg-green-50 dark:bg-green-950/20 dark:border-green-800 p-4 space-y-1">
                  <div className="flex items-center gap-2 text-green-700 dark:text-green-400 font-medium text-sm">
                    <CheckCircle2 className="h-4 w-4" /> Contrat accepté
                  </div>
                  <div className="flex items-center gap-2 text-green-700 dark:text-green-400 font-medium text-sm">
                    <CheckCircle2 className="h-4 w-4" /> Règlement intérieur accepté
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">
                  En saisissant votre nom complet ci-dessous, vous apposez votre <strong>signature électronique</strong> et confirmez avoir lu, compris et accepté l'ensemble des documents contractuels.
                </p>
                <FormField control={signForm.control} name="signatoryName" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nom complet (signature) <span className="text-destructive">*</span></FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Votre prénom et nom"
                        className="font-serif italic text-lg tracking-wide"
                        {...field}
                        data-testid="input-signatory-name"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <p className="text-xs text-muted-foreground">
                  Signé électroniquement le {format(new Date(), "d MMMM yyyy à HH:mm", { locale: fr })} — Pour {proData.denomination}
                </p>
              </form>
            </Form>
          )}
        </div>

        {/* Footer navigation */}
        <div className="shrink-0 border-t px-6 py-4 flex items-center justify-between gap-2 bg-background">
          {stepIndex > 0 ? (
            <Button variant="outline" onClick={() => setStep(STEPS[stepIndex - 1])} data-testid="button-sign-back">
              <ArrowLeft className="h-4 w-4 mr-1.5" /> Retour
            </Button>
          ) : (
            <Button variant="ghost" onClick={onClose} data-testid="button-sign-cancel">Annuler</Button>
          )}

          {step === "pro" && (
            <Button form="pro-form" type="submit" data-testid="button-sign-next-pro">
              Suivant <ArrowRight className="h-4 w-4 ml-1.5" />
            </Button>
          )}
          {step === "contract" && (
            <Button onClick={() => setStep("rules")} disabled={!contractAccepted} data-testid="button-sign-next-contract">
              Suivant <ArrowRight className="h-4 w-4 ml-1.5" />
            </Button>
          )}
          {step === "rules" && (
            <Button onClick={() => setStep("sign")} disabled={!rulesAccepted} data-testid="button-sign-next-rules">
              Suivant <ArrowRight className="h-4 w-4 ml-1.5" />
            </Button>
          )}
          {step === "sign" && (
            <Button form="sign-form" type="submit" disabled={signing} className="min-w-36" data-testid="button-sign-submit">
              {signing ? "Signature en cours…" : (
                <><PenLine className="h-4 w-4 mr-1.5" /> Signer les documents</>
              )}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
