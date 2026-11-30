import { shortSpaceName } from "@shared/agenda";
import { useState, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form, FormField, FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { CalendarDays, Clock, CheckCircle2 } from "lucide-react";
import { format, addMinutes, parse } from "date-fns";
import { fr } from "date-fns/locale";
import type { Space } from "@shared/schema";
import { FORFAIT_HOURS, isForfait } from "@shared/schema";

type Forfait = {
  id: number;
  bookingType: string;
  spaceId: number | null;
  space?: Space;
  usedHours: number;
  remainingHours: number;
  paymentStatus: string;
  slots: { id: number; date: string; startTime: string; endTime: string; hours: number; status: string }[];
};

const formSchema = z.object({
  date: z.date({ required_error: "Veuillez choisir une date" }),
  startTime: z.string().min(1, "Requis"),
  duration: z.string().min(1, "Requis"),
  notes: z.string().optional(),
});

const TIME_OPTIONS: string[] = [];
for (let h = 8; h < 20; h++) {
  TIME_OPTIONS.push(`${String(h).padStart(2, "0")}:00`);
  if (h < 19) TIME_OPTIONS.push(`${String(h).padStart(2, "0")}:30`);
}

function addHours(time: string, hours: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + hours * 60;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

interface ForfaitSlotModalProps {
  open: boolean;
  forfait: Forfait;
  onClose: () => void;
  onSlotCreated: () => void;
}

export function ForfaitSlotModal({ open, forfait, onClose, onSlotCreated }: ForfaitSlotModalProps) {
  const { toast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const totalHours = isForfait(forfait.bookingType) ? FORFAIT_HOURS[forfait.bookingType as keyof typeof FORFAIT_HOURS] : 0;

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { startTime: "", duration: "", notes: "" },
  });

  const watchStart = form.watch("startTime");
  const watchDur = form.watch("duration");

  const maxDuration = Math.min(forfait.remainingHours, 10);
  const durationOptions = Array.from({ length: maxDuration }, (_, i) => ({
    value: String(i + 1),
    label: `${i + 1}h`,
  }));

  const endTime = useMemo(() => {
    if (!watchStart || !watchDur) return null;
    return addHours(watchStart, Number(watchDur));
  }, [watchStart, watchDur]);

  async function onSubmit(data: z.infer<typeof formSchema>) {
    if (!forfait.spaceId) return;
    if (!endTime) return;
    setSubmitting(true);
    try {
      const dateStr = format(data.date, "yyyy-MM-dd");
      const res = await apiRequest("POST", "/api/forfait-slots", {
        bookingId: forfait.id,
        spaceId: forfait.spaceId,
        date: dateStr,
        startTime: data.startTime,
        endTime,
        hours: Number(data.duration),
        notes: data.notes || null,
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message);
      }
      await queryClient.invalidateQueries({ queryKey: ["/api/forfaits"] });
      toast({ title: "Créneau réservé", description: `${data.duration}h le ${format(data.date, "d MMMM yyyy", { locale: fr })} de ${data.startTime} à ${endTime}` });
      onSlotCreated();
      form.reset();
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 border-b shrink-0">
          <DialogTitle className="flex items-center gap-2 font-serif">
            <CalendarDays className="h-5 w-5 text-primary" />
            Réserver un créneau
          </DialogTitle>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <Badge variant="outline">{forfait.space ? shortSpaceName(forfait.space.name) : "Espace"}</Badge>
            <Badge variant="secondary">{isForfait(forfait.bookingType) ? FORFAIT_HOURS[forfait.bookingType as keyof typeof FORFAIT_HOURS] : 0}h total</Badge>
            <Badge className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 border-0">
              {forfait.remainingHours}h restantes
            </Badge>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5" id="slot-form">
              <FormField control={form.control} name="date" render={({ field }) => (
                <FormItem>
                  <FormLabel>Date du créneau <span className="text-destructive">*</span></FormLabel>
                  <FormControl>
                    <Calendar
                      mode="single"
                      selected={field.value}
                      onSelect={field.onChange}
                      disabled={(d) => d < new Date() || d.getDay() === 0}
                      className="rounded-lg border w-fit"
                      data-testid="calendar-slot-date"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField control={form.control} name="startTime" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Heure de début <span className="text-destructive">*</span></FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger data-testid="select-slot-start-time">
                          <SelectValue placeholder="Choisir" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {TIME_OPTIONS.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />

                <FormField control={form.control} name="duration" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Durée <span className="text-destructive">*</span></FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger data-testid="select-slot-duration">
                          <SelectValue placeholder="Choisir" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {durationOptions.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>

              {endTime && form.watch("date") && (
                <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 flex items-center gap-3">
                  <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                  <div className="text-sm">
                    <span className="font-medium">Récapitulatif : </span>
                    <span>{format(form.watch("date")!, "EEEE d MMMM yyyy", { locale: fr })}</span>
                    <span className="mx-1">·</span>
                    <span>{watchStart} → {endTime}</span>
                    <span className="mx-1">·</span>
                    <span>{watchDur}h décomptées</span>
                  </div>
                </div>
              )}

              <FormField control={form.control} name="notes" render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes (optionnel)</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Informations complémentaires..." rows={2} {...field} data-testid="input-slot-notes" />
                  </FormControl>
                </FormItem>
              )} />
            </form>
          </Form>
        </div>

        <div className="shrink-0 border-t px-6 py-4 flex items-center justify-between gap-2 bg-background">
          <Button variant="outline" onClick={onClose} data-testid="button-slot-cancel">Annuler</Button>
          <Button form="slot-form" type="submit" disabled={submitting} data-testid="button-slot-submit">
            {submitting ? "Réservation…" : (
              <><Clock className="h-4 w-4 mr-1.5" /> Confirmer le créneau</>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
