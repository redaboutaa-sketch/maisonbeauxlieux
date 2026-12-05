import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { useMe } from "../lib";
import { ErrorBox, Notice, PageHead, SessionError, Shell, Skeleton } from "../ui";
import { LoginPrompt } from "./account";

const referencePattern = /^MB-[A-F0-9]{16}$/;
/**
 * Rattacher une demande faite sur le site (sans compte) : référence + code personnel reçu par e-mail (24 h), compte à la même
 * adresse. Même contrôle que « Mon compte » du site (/api/support/claim) ; jamais un rattachement sur la seule adresse déclarée.
 */
export function Claim() {
  const me = useMe();
  const client = useQueryClient();
  const [, navigate] = useLocation();
  const [reference, setReference] = useState("");
  const [code, setCode] = useState("");
  const ref = reference.trim().toUpperCase();
  const claim = useMutation({
    mutationFn: () => api<{ id: string }>("/api/support/claim", "POST", { reference: ref, code: code.trim() }),
    onSuccess: async data => { await client.invalidateQueries({ queryKey: ["reservations"] }); navigate(`/reservations/${data.id}`); },
  });
  const resend = useMutation({ mutationFn: () => api("/api/support/reissue", "POST", { reference: ref }) });
  if (me.isLoading) return <Shell><PageHead title="Rattacher une demande" back="/compte" /><Skeleton height={200} /></Shell>;
  if (me.error) return <SessionError title="Rattacher une demande" error={me.error} retry={() => me.refetch()} />;
  if (!me.data) return <Shell><PageHead title="Rattacher une demande" back="/compte" /><LoginPrompt reason="Connectez-vous avec l’adresse e-mail utilisée pour la demande." retour="/compte/rattacher" /></Shell>;
  return <Shell><PageHead title="Rattacher une demande" back="/compte" />
    <form className="stack" style={{ maxWidth: 480 }} onSubmit={e => { e.preventDefault(); claim.mutate(); }}>
      <p className="muted" style={{ margin: 0 }}>Une demande envoyée depuis le site, sans compte ? Saisissez sa référence et le code personnel reçu par e-mail (valable 24 heures). Le compte doit utiliser la même adresse e-mail que la demande ({me.data.email}).</p>
      <div className="field"><label htmlFor="ref">Référence</label>
        <input id="ref" className="input" value={reference} onChange={e => setReference(e.target.value)} placeholder="MB-…" autoCapitalize="characters" autoComplete="off" maxLength={19} /></div>
      <div className="field"><label htmlFor="code">Code personnel</label>
        <input id="code" className="input" type="password" value={code} onChange={e => setCode(e.target.value)} autoComplete="off" maxLength={45} /></div>
      <ErrorBox error={claim.error ?? resend.error} />
      {resend.isSuccess && <Notice tone="info">Si une demande correspond à cette référence et à votre compte, un nouveau code vous est envoyé par e-mail.</Notice>}
      <button className="btn btn-primary btn-block" disabled={!referencePattern.test(ref) || !code.trim() || claim.isPending}>{claim.isPending ? "Vérification…" : "Rattacher à mon compte"}</button>
      <button type="button" className="btn btn-ghost btn-block" disabled={!referencePattern.test(ref) || resend.isPending} onClick={() => resend.mutate()}>Demander un nouveau code</button>
      <p className="help">Les demandes envoyées depuis l’application sont rattachées automatiquement. <Link href="/reservations">Voir mes réservations</Link></p>
    </form></Shell>;
}
