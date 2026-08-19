import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2, Phone, RefreshCw, Send } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  useKommoEnvios,
  useRegenerarEnvioKommo,
  useReenviarKommo,
  type KommoEnvio,
} from "@/hooks/useKommoEnvios";
import { usePermissions } from "@/hooks/usePermissions";
import type { MomentoContrato } from "@/lib/kommoContrato";

const LABEL: Record<MomentoContrato, string> = {
  ACEPTADO: "Contrato aceptado",
  RECIBI: "Entrega (RECIBÍ)",
};

/** El error de celular inválido no es un fallo del contrato: solo falta el envío por WhatsApp. */
const esErrorTelefono = (e?: KommoEnvio) =>
  !!e && /celular peruano/i.test(`${e.mensaje_usuario ?? ""} ${e.ultimo_error ?? ""}`);

function estadoBadge(e?: KommoEnvio) {
  if (!e) return <Badge variant="outline" className="text-xs">No enviado</Badge>;
  if (e.estado === "error" && esErrorTelefono(e)) {
    return (
      <Badge variant="outline" className="text-xs bg-warning/10 text-warning border-warning/30">
        Pendiente: falta celular
      </Badge>
    );
  }
  switch (e.estado) {
    case "enviado_kommo":
      return <Badge className="text-xs bg-emerald-600 hover:bg-emerald-600">Enviado</Badge>;
    case "error":
      return e.reintentable ? (
        <Badge variant="outline" className="text-xs bg-warning/10 text-warning border-warning/30">
          Reintento programado
        </Badge>
      ) : (
        <Badge variant="destructive" className="text-xs">Requiere acción</Badge>
      );
    case "procesando":
      return <Badge variant="secondary" className="text-xs">Procesando…</Badge>;
    default:
      return <Badge variant="secondary" className="text-xs">Pendiente</Badge>;
  }
}


function fechaCorta(iso?: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleString("es-PE", {
    timeZone: "America/Lima",
    dateStyle: "short",
    timeStyle: "short",
  });
}

interface Props {
  numeroContrato?: string | null;
  /** Momentos aplicables según el estado del contrato (RECIBÍ solo si ya hay firma). */
  momentos?: MomentoContrato[];
  /** Permite corregir el celular del cliente sin salir del detalle. */
  clienteId?: string | null;
  clienteTelefono?: string | null;
}

export default function KommoEnvioStatus({
  numeroContrato,
  momentos = ["ACEPTADO"],
  clienteId,
  clienteTelefono,
}: Props) {
  const { data: envios, isLoading } = useKommoEnvios(numeroContrato);
  const { hasPermission } = usePermissions();
  const puedeGestionar = hasPermission("alquileres", "write");
  const enviar = useRegenerarEnvioKommo();
  const reintentar = useReenviarKommo();
  const qc = useQueryClient();

  const [telDialog, setTelDialog] = useState(false);
  const [tel, setTel] = useState(clienteTelefono ?? "");
  const [guardando, setGuardando] = useState(false);

  const guardarTelefono = async () => {
    if (!clienteId) return;
    const digits = tel.replace(/\D/g, "").replace(/^51/, "");
    if (digits.length !== 9 || !digits.startsWith("9")) {
      toast.error("Debe ser un celular peruano: 9 dígitos que empiezan en 9");
      return;
    }
    setGuardando(true);
    const { error } = await supabase.from("clientes").update({ telefono: digits }).eq("id", clienteId);
    setGuardando(false);
    if (error) { toast.error("No se pudo actualizar: " + error.message); return; }
    toast.success("Teléfono actualizado. Ya puedes reintentar el envío a Kommo.");
    qc.invalidateQueries({ queryKey: ["clientes"] });
    qc.invalidateQueries({ queryKey: ["alquiler"] });
    setTelDialog(false);
  };

  if (!numeroContrato) return null;

  const envioTelefono = envios?.find((e) => e.estado === "error" && esErrorTelefono(e));
  const otroError = envios?.find(
    (e) => e.estado === "error" && !esErrorTelefono(e) && (e.mensaje_usuario || e.ultimo_error),
  );


  return (
    <section>
      <h3 className="font-medium mb-1 text-muted-foreground text-xs uppercase tracking-wide">
        Integración Kommo
      </h3>

      <div className="rounded-md border divide-y">
        {momentos.map((m) => {
          const envio = envios?.find((e) => e.tipo === m);
          const trabajando =
            (enviar.isPending && enviar.variables?.tipo === m) ||
            (reintentar.isPending && reintentar.variables?.envioId === envio?.id);
          // Reintento solo para pendiente/error; enviado y procesando no muestran acción.
          const puedeReintentar = Boolean(envio) && (envio!.estado === "pendiente" || envio!.estado === "error");
          const puedeEnviar = !envio;
          const mostrarBoton = puedeGestionar && (puedeEnviar || puedeReintentar);
          const ultimo = fechaCorta(envio?.ultimo_intento_at ?? envio?.enviado_kommo_at);

          return (
            <div key={m} className="flex items-center gap-2 px-3 py-2 text-sm">
              <div className="flex-1 min-w-0">
                <span className="block truncate">{LABEL[m]}</span>
                {ultimo && (
                  <span className="block text-[11px] text-muted-foreground">
                    Último intento: {ultimo}
                    {envio?.intentos ? ` · ${envio.intentos}/5` : ""}
                  </span>
                )}
                {envio?.estado === "error" && envio.reintentable && envio.proximo_intento_at && (
                  <span className="block text-[11px] text-muted-foreground">
                    Reintento automático: {fechaCorta(envio.proximo_intento_at)}
                  </span>
                )}

              </div>
              {isLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
              ) : (
                estadoBadge(envio)
              )}
              {mostrarBoton && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2"
                  disabled={trabajando}
                  onClick={() =>
                    puedeReintentar
                      ? reintentar.mutate({ envioId: envio!.id, numeroContrato })
                      : enviar.mutate({ numeroContrato, tipo: m })
                  }
                >
                  {trabajando ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : puedeReintentar ? (
                    <RefreshCw className="h-3.5 w-3.5" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span className="ml-1 hidden sm:inline">{puedeReintentar ? "Reintentar" : "Enviar"}</span>
                </Button>
              )}
            </div>
          );
        })}
      </div>
      {envioTelefono && (
        <div className="mt-1 rounded-md border border-warning/30 bg-warning/10 p-2 text-xs text-warning flex items-start gap-2">
          <Phone className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p>
              El contrato es válido; solo falta el envío por WhatsApp: el cliente no tiene un celular
              peruano válido (9 dígitos que empiezan en 9).
            </p>
            {puedeGestionar && clienteId && (
              <Button
                variant="outline"
                size="sm"
                className="h-7 mt-1"
                onClick={() => { setTel(clienteTelefono ?? ""); setTelDialog(true); }}
              >
                Actualizar teléfono
              </Button>
            )}
          </div>
        </div>
      )}
      {otroError && (
        <p className="text-xs text-destructive mt-1 break-words line-clamp-3">
          {otroError.mensaje_usuario ?? otroError.ultimo_error}
        </p>
      )}


      <Dialog open={telDialog} onOpenChange={setTelDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Actualizar celular del cliente</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label className="text-xs">Celular (9 dígitos, empieza en 9)</Label>
            <Input
              value={tel}
              inputMode="numeric"
              maxLength={12}
              onChange={(e) => setTel(e.target.value)}
              placeholder="9XXXXXXXX"
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setTelDialog(false)}>Cancelar</Button>
            <Button onClick={guardarTelefono} disabled={guardando}>
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : "Guardar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
