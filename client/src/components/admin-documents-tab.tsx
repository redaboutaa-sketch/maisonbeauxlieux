import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileText, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

type ClientDocument = {
  id: number;
  originalName: string;
  label: string;
  fileSize: number;
  createdAt: string;
  user: { firstName: string; lastName: string; email: string };
};

export function AdminDocumentsTab() {
  const { data: documents = [], isLoading, isError, isFetching, refetch } = useQuery<ClientDocument[]>({
    queryKey: ["/api/admin/documents"],
    staleTime: 0,
  });
  const [downloading, setDownloading] = useState<number | null>(null);
  const { toast } = useToast();

  async function download(doc: ClientDocument) {
    setDownloading(doc.id);
    try {
      const response = await apiRequest("GET", `/api/admin/documents/${doc.id}/download`);
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = doc.originalName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast({
        title: "Téléchargement impossible",
        description: "Le document est indisponible ou votre session a expiré. Réessayez après vous être reconnecté.",
        variant: "destructive",
      });
    } finally {
      setDownloading(null);
    }
  }

  return (
    <section className="space-y-4" aria-label="Documents clients">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-bold">Documents clients</h2>
          <p className="text-sm text-muted-foreground">Pièces déposées par les clients, des plus récentes aux plus anciennes.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className="mr-1.5 h-4 w-4" /> Actualiser
        </Button>
      </div>
      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : isError ? (
        <p role="alert" className="text-destructive">Impossible de charger les documents. Vérifiez votre connexion puis cliquez sur Actualiser.</p>
      ) : documents.length === 0 ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="py-12 text-center text-muted-foreground">
            <FileText className="mx-auto mb-3 h-8 w-8" />
            Aucun document envoyé par les clients pour le moment.
          </CardContent>
        </Card>
      ) : (
        <Card className="border-0 shadow-sm">
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Client</TableHead>
                  <TableHead>Document</TableHead>
                  <TableHead>Date d’envoi</TableHead>
                  <TableHead>Téléchargement</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {documents.map(doc => (
                  <TableRow key={doc.id} data-testid={`client-document-${doc.id}`}>
                    <TableCell>
                      <p className="font-medium">{doc.user.firstName} {doc.user.lastName}</p>
                      <p className="text-xs text-muted-foreground">{doc.user.email}</p>
                    </TableCell>
                    <TableCell>
                      <p className="max-w-xs break-words font-medium">{doc.originalName}</p>
                      <p className="text-xs text-muted-foreground">
                        {doc.label} · {Math.max(1, Math.ceil(doc.fileSize / 1024))} Ko
                      </p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {new Date(doc.createdAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" })}
                    </TableCell>
                    <TableCell>
                      <Button variant="outline" size="sm" disabled={downloading !== null} onClick={() => download(doc)}
                        aria-label={`Télécharger ${doc.originalName}`} data-testid={`download-client-document-${doc.id}`}>
                        <Download className="mr-1.5 h-4 w-4" />
                        {downloading === doc.id ? "Téléchargement…" : "Télécharger"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
