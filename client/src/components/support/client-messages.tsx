import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supportApi, supportError } from "@/lib/support-api";
import { Conversation, PageButtons, StateText, ThreadRows, type Thread, type ThreadList } from "./conversation";

const base = "/api/support/threads";
const listKey = ["support-client"] as const;

function ClaimForm({ onClaim }: { onClaim: (id: string) => void }) {
  const [reference, setReference] = useState("");
  const [code, setCode] = useState("");
  const claim = useMutation({
    mutationFn: () => supportApi<{ id: string }>("/api/support/claim", "POST", { reference, code }),
    onSuccess: item => { setCode(""); setReference(""); onClaim(item.id); },
  });
  const resend = useMutation({
    mutationFn: () => supportApi("/api/support/reissue", "POST", { reference }),
  });
  const validReference = /^MB-[A-F0-9]{16}$/i.test(reference.trim());
  return (
    <details className="space-y-3 rounded-lg border bg-card p-4" data-testid="claim-thread">
      <summary className="cursor-pointer font-medium">Rattacher une demande existante</summary>
      <p className="text-sm text-muted-foreground">Saisissez votre référence et le code personnel reçu par e-mail. Le code expire après 24 heures. Utilisez le compte associé à l’adresse indiquée lors de la demande.</p>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); if (!claim.isPending) claim.mutate(); }}>
        <div className="space-y-1.5"><Label htmlFor="support-reference">Référence de la demande</Label>
          <Input id="support-reference" value={reference} onChange={e => setReference(e.target.value)} placeholder="MB-…" required maxLength={19} autoComplete="off" />
        </div>
        <div className="space-y-1.5"><Label htmlFor="support-code">Code personnel</Label>
          <Input id="support-code" type="password" value={code} onChange={e => setCode(e.target.value)} required maxLength={45} autoComplete="off" />
        </div>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit" disabled={claim.isPending || resend.isPending || !validReference || !code.trim()}>
            {claim.isPending ? "Vérification…" : "Rattacher la demande"}
          </Button>
          <Button type="button" variant="outline" disabled={!validReference || resend.isPending || claim.isPending} onClick={() => resend.mutate()}>
            {resend.isPending ? "Enregistrement…" : "Demander un nouveau code"}
          </Button>
        </div>
        {claim.isError && <p role="alert" className="text-sm text-destructive sm:col-span-2">{supportError(claim.error)}</p>}
        {resend.isError && <p role="alert" className="text-sm text-destructive sm:col-span-2">{supportError(resend.error)}</p>}
        {resend.isSuccess && <p role="status" className="text-sm text-muted-foreground sm:col-span-2">Si une demande correspond à votre référence et à votre compte, un nouveau code pourra vous être adressé. Vérifiez votre boîte de réception.</p>}
      </form>
    </details>
  );
}

export function ClientMessages({ userId, initialThread = null }: { userId: number; initialThread?: string | null }) {
  const [page, setPage] = useState(0);
  // Lien d'un e-mail (« Payer ma réservation ») : la demande est ouverte directement ; le serveur vérifie qu'elle appartient au compte.
  const [selected, setSelected] = useState<string | null>(initialThread);
  const cache = useQueryClient();
  const list = useQuery({
    queryKey: [...listKey, userId, page],
    queryFn: () => supportApi<ThreadList>(`${base}?page=${page}`),
    staleTime: 0,
    refetchInterval: 30_000,
  });
  const detail = useQuery({
    queryKey: [base, selected, userId], queryFn: () => supportApi<Thread>(`${base}/${selected}`),
    enabled: Boolean(selected), staleTime: 0, refetchInterval: 30_000,
  });
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-serif text-xl font-bold">Mes messages</h2>
      <span className="text-sm text-muted-foreground" aria-live="polite">{list.data ? `${list.data.unread} non lu(s)` : ""}</span>
    </div>
    <ClaimForm onClaim={id => { setSelected(id); setPage(0); cache.invalidateQueries({ queryKey: listKey }); }} />
    <div className="grid gap-6 lg:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)]">
      <div className="min-w-0 space-y-3">
        <StateText loading={list.isPending} error={list.error} onRetry={() => list.refetch()} />
        {list.data && (list.data.rows.length
          ? <ThreadRows rows={list.data.rows} selected={selected} onSelect={setSelected} />
          : <p className="text-sm text-muted-foreground">Aucune conversation sur cette page. Utilisez la référence et le code reçu pour rattacher votre demande.</p>)}
        <PageButtons page={page} setPage={setPage} hasMore={Boolean(list.data?.hasMore)} />
      </div>
      <div className="min-w-0">
        {selected && <StateText loading={detail.isPending} error={detail.error} onRetry={() => detail.refetch()} />}
        {detail.data && !detail.isError && <Conversation key={detail.data.id} thread={detail.data} base={base} listKey={listKey} />}
      </div>
    </div>
  </div>;
}
