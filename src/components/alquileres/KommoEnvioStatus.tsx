import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, RefreshCw, Send } from "lucide-react";
import { useKommoEnvios, useRegenerarEnvioKommo, type KommoEnvio } from "@/hooks/useKommoEnvios";
import type { MomentoContrato } from "@/lib/kommoContrato";

const LABEL: Record<MomentoContrato, string> = {
  ACEPTADO: "Contrato aceptado",
  RECIBI: "Entrega (RECIBÍ)",
};

function estadoBadge(e?: KommoEnvio) {
  if (!e) return <Badge variant="outline" className="text-xs">No enviado</Badge>;
  switch (e.estado) {
    case "enviado_kommo":
      return <Badge className="text-xs bg-emerald-600 hover:bg-emerald-600">Enviado</Badge>;
    case "error":
      return <Badge variant="destructive" className="text-xs">Error</Badge>;
    case "procesando":
      return <Badge variant="secondary" className="text-xs">Procesando…</Badge>;
    default:
      return <Badge variant="secondary" className="text-xs">Pendiente</Badge>;
  }
}

interface Props {
  numeroContrato?: string | null;
  /** Momentos aplicables según el estado del contrato. */
  momentos?: MomentoContrato[];
}

export default function KommoEnvioStatus({ numeroContrato, momentos = ["ACEPTADO", "RECIBI"] }: Props) {
  const { data: envios, isLoading } = useKommoEnvios(numeroContrato);
  const reenviar = useRegenerarEnvioKommo();

  if (!numeroContrato) return null;

  return (
    <section>
      <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">
        Envío a Kommo (WhatsApp)
      </h3>
      <div className="rounded-md border divide-y">
        {momentos.map((m) => {
          const envio = envios?.find((e) => e.tipo === m);
          const pendiente = reenviar.isPending && reenviar.variables?.tipo === m;
          return (
            <div key={m} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="flex-1 truncate">{LABEL[m]}</span>
              {isLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
              ) : (
                estadoBadge(envio)
              )}
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2"
                disabled={pendiente}
                onClick={() => reenviar.mutate({ numeroContrato, tipo: m })}
              >
                {pendiente ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : envio ? (
                  <RefreshCw className="h-3.5 w-3.5" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span className="ml-1 hidden sm:inline">{envio ? "Reenviar" : "Enviar"}</span>
              </Button>
            </div>
          );
        })}
      </div>
      {envios?.some((e) => e.estado === "error" && e.ultimo_error) && (
        <p className="text-xs text-destructive mt-1 break-words">
          {envios.find((e) => e.estado === "error")?.ultimo_error}
        </p>
      )}
    </section>
  );
}
