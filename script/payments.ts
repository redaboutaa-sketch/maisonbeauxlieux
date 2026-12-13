export {};
// Outil d'exploitation du paiement en ligne (sans affichage de secret).
//   npx tsx script/payments.ts diagnostic        présence des paramètres, environnement, version d'API, problèmes
//   npx tsx script/payments.ts verifier-stripe   un appel en lecture à l'API Stripe (compte et mode de la clé), sans rien créer
//   npx tsx script/payments.ts reconcilier       relit Stripe pour les événements et commandes en attente (aucun paiement créé)
//   npx tsx script/payments.ts commande <id>     relit l'état Stripe d'une commande et applique la finalisation idempotente
//   npx tsx script/payments.ts bilan-reservations   état de règlement des locations confirmées (lecture seule, sans donnée personnelle)
const [command, arg] = process.argv.slice(2);
const { paymentDiagnostic, stripeClient, paymentConfig } = await import("../server/payment/config");
try {
  if (command === "diagnostic") {
    console.log(JSON.stringify(paymentDiagnostic(), null, 2));
  } else if (command === "verifier-stripe") {
    const config = paymentConfig();
    const account = await stripeClient().accounts.retrieveCurrent().catch((error: { type?: string; code?: string }) => { throw new Error(`Stripe a refusé la clé (${error.type ?? "erreur"}${error.code ? `:${error.code}` : ""})`); });
    console.log(JSON.stringify({ env: config.env, compte: account.id.replace(/^(acct_.{4}).*/, "$1…"), paiementsAcceptes: account.charges_enabled ?? null, pays: account.country ?? null }, null, 2));
  } else if (command === "reconcilier") {
    const { reconcile } = await import("../server/payment/service");
    console.log(JSON.stringify(await reconcile("commande"), null, 2));
  } else if (command === "bilan-reservations") {
    const { settlementReport } = await import("../server/payment/settlement");
    const report = await settlementReport();
    console.log(JSON.stringify({ ...report, detail: report.detail.map(d => ({ ...d, block: d.block ?? undefined })) }, null, 2));
  } else if (command === "commande" && arg) {
    const { syncOrder } = await import("../server/payment/service");
    console.log(JSON.stringify(await syncOrder(arg, "commande"), null, 2));
  } else {
    console.log("Commandes : diagnostic | verifier-stripe | reconcilier | commande <id> | bilan-reservations");
    process.exitCode = 2;
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
process.exit(process.exitCode ?? 0);
