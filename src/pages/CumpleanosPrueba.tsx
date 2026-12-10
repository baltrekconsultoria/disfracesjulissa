// Comercial V3 — panel TEMPORAL de prueba controlada de captura de cumpleaños (solo administradores).
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import AppLayout from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

async function llamar(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("kommo-cumpleanos-prueba", { body });
  if (error) return error instanceof FunctionsHttpError ? await error.context.json().catch(() => ({ ok: false, code: "error" })) : { ok: false, code: "red" };
  return data;
}

export default function CumpleanosPrueba() {
  const qc = useQueryClient();
  const [doc, setDoc] = useState("");
  const [cliente, setCliente] = useState<{ id: string; nombre: string } | null>(null);
  const [lead, setLead] = useState("");
  const [contrato, setContrato] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [confirmo, setConfirmo] = useState(false);
  const [leadConf, setLeadConf] = useState("");
  const [tel3, setTel3] = useState("");
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const { data: solicitudes } = useQuery({
    queryKey: ["cumpleanos-solicitudes"],
    queryFn: async () => (await supabase.from("cumpleanos_solicitudes").select("id,cliente_id,kommo_lead_id,estado,created_at,vence_at,respuesta_dia,respuesta_mes,resultado").order("created_at", { ascending: false }).limit(20)).data ?? [],
  });
  const actual = solicitudes?.find((s) => s.id === sel);

  const run = async (body: Record<string, unknown>) => {
    setBusy(true);
    const r = await llamar(body);
    setRes(r); setBusy(false);
    if (r?.solicitud_id) setSel(r.solicitud_id);
    qc.invalidateQueries({ queryKey: ["cumpleanos-solicitudes"] });
  };

  const buscar = async () => {
    const { data } = await supabase.from("clientes").select("id,nombre").eq("dni", doc.trim()).eq("activo", true).limit(2);
    setCliente(data?.length === 1 ? data[0] : null);
    setRes(data?.length === 1 ? null : { ok: false, code: data?.length ? "documento_repetido" : "no_encontrado" });
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-4 max-w-3xl">
        <div>
          <h1 className="font-display text-2xl font-bold">Prueba de captura de cumpleaños</h1>
          <p className="text-sm text-muted-foreground">Herramienta temporal. Cada paso lo inicia un administrador; nada se ejecuta solo.</p>
        </div>

        <Card>
          <CardHeader><CardTitle className="text-base">1. Preparar solicitud</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2"><Input placeholder="DOCUMENTO DEL CLIENTE" value={doc} onChange={(e) => setDoc(e.target.value.toUpperCase())} /><Button variant="outline" onClick={buscar}>Buscar</Button></div>
            {cliente && <p className="text-sm">Cliente: <strong>{cliente.nombre}</strong></p>}
            <div className="grid sm:grid-cols-2 gap-2">
              <div><Label>Lead de prueba (ID)</Label><Input inputMode="numeric" value={lead} onChange={(e) => setLead(e.target.value.replace(/\D/g, ""))} /></div>
              <div><Label>Contrato (opcional)</Label><Input value={contrato} onChange={(e) => setContrato(e.target.value.trim())} /></div>
            </div>
            <Button disabled={!cliente || !lead || busy} onClick={() => run({ accion: "preparar", cliente_id: cliente!.id, lead_id: Number(lead), ...(contrato ? { numero_contrato: contrato } : {}) })}>Preparar</Button>
          </CardContent>
        </Card>

        {actual && (
          <Card>
            <CardHeader><CardTitle className="text-base">2. Solicitud {actual.id.slice(0, 8)} · <Badge variant="secondary">{actual.estado}</Badge></CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">Lead {actual.kommo_lead_id} · vence {new Date(actual.vence_at).toLocaleString("es-PE", { timeZone: "America/Lima" })}</p>
              {actual.estado === "preparada" && (
                <div className="space-y-2 rounded-md border p-3">
                  <p className="text-sm font-medium">Autorización del destinatario</p>
                  <div className="grid sm:grid-cols-2 gap-2">
                    <div><Label>Repite el ID del Lead</Label><Input inputMode="numeric" value={leadConf} onChange={(e) => setLeadConf(e.target.value.replace(/\D/g, ""))} /></div>
                    <div><Label>Últimos 3 dígitos del teléfono</Label><Input inputMode="numeric" maxLength={3} value={tel3} onChange={(e) => setTel3(e.target.value.replace(/\D/g, ""))} /></div>
                  </div>
                  <label className="flex items-center gap-2 text-sm"><Checkbox checked={confirmo} onCheckedChange={(v) => setConfirmo(v === true)} />Baltrek confirmó por escrito este Lead y teléfono de prueba.</label>
                  <Button disabled={!confirmo || !leadConf || tel3.length !== 3 || busy} onClick={() => run({ accion: "ejecutar", solicitud_id: actual.id, confirmo_destinatario: true, lead_id_confirmado: Number(leadConf), telefono_ultimos3: tel3 })}>Lanzar Salesbot</Button>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={busy} onClick={() => run({ accion: "consultar", solicitud_id: actual.id })}>Consultar respuesta en Kommo</Button>
                {actual.estado === "respuesta_candidata" && actual.respuesta_dia && (
                  <Button disabled={busy} onClick={() => run({ accion: "confirmar", solicitud_id: actual.id, dia: actual.respuesta_dia, mes: actual.respuesta_mes })}>
                    Confirmar {String(actual.respuesta_dia).padStart(2, "0")}/{String(actual.respuesta_mes).padStart(2, "0")}
                  </Button>
                )}
                {["preparada", "bot_iniciado", "respuesta_candidata"].includes(actual.estado) && <Button variant="ghost" disabled={busy} onClick={() => run({ accion: "cancelar", solicitud_id: actual.id })}>Cancelar</Button>}
              </div>
            </CardContent>
          </Card>
        )}

        {res && <pre className="text-xs bg-muted rounded-md p-3 overflow-auto">{JSON.stringify(res, null, 2)}</pre>}

        <Card>
          <CardHeader><CardTitle className="text-base">Solicitudes recientes</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            {(solicitudes ?? []).map((s) => (
              <button key={s.id} onClick={() => setSel(s.id)} className={`w-full text-left text-sm rounded px-2 py-1 hover:bg-muted ${s.id === sel ? "bg-muted" : ""}`}>
                {s.id.slice(0, 8)} · Lead {s.kommo_lead_id} · <strong>{s.estado}</strong> {(s.resultado as any)?.code ? `· ${(s.resultado as any).code}` : ""}
              </button>
            ))}
            {!solicitudes?.length && <p className="text-sm text-muted-foreground">Sin solicitudes.</p>}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
