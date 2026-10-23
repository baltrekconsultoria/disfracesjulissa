import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { docValido, normalizarDoc, telefonoValido, DOC_CLIENTE_LABEL } from "@/lib/cliente";
import { PhoneInput } from "@/components/ui/phone-input";
import { normalizarTelefonoE164, mensajeErrorTelefono, detectarPais, PAIS_DEFECTO } from "@/lib/telefono";
import type { CountryCode } from "libphonenumber-js/min";
import { toast } from "sonner";

export interface IdentidadContrato {
  nombre?: string | null;
  dni?: string | null;
  telefono?: string | null;
  direccion?: string | null;
}

/** Valida el formulario de corrección. Devuelve el primer error o null. */
export function validarCorreccion(
  f: { nombre: string; dni: string; telefono: string; motivo: string },
  pais: CountryCode = PAIS_DEFECTO,
): string | null {
  if (!f.nombre.trim()) return "El nombre es obligatorio";
  if (!docValido(f.dni)) return "Documento inválido: DNI 8 · CE 8-12 · RUC 11";
  if (!telefonoValido(f.telefono)) return mensajeErrorTelefono(f.telefono, pais) ?? "Ingrese un teléfono válido";
  if (f.motivo.trim().length < 10) return "Escriba el motivo (mínimo 10 caracteres)";
  return null;
}

/** Operadores no administradores solo pueden corregir dentro de las 24 h desde la firma. */
export function puedeCorregirContrato(isAdmin: boolean, puedeEscribir: boolean, selladoAt?: string | null, ahora = Date.now()): boolean {
  if (isAdmin) return true;
  if (!puedeEscribir) return false;
  if (!selladoAt) return true;
  return ahora - new Date(selladoAt).getTime() <= 24 * 3600 * 1000;
}

export function useContratoCorrecciones(numero?: string | null) {
  return useQuery({
    queryKey: ["contrato-correcciones", numero],
    enabled: !!numero,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contrato_correcciones")
        .select("id, motivo, antes, despues, created_at, corregido_por")
        .eq("numero_contrato", numero!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

interface Props {
  numeroContrato: string;
  identidad: IdentidadContrato | null;
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

export default function CorregirContratoDialog({ numeroContrato, identidad, open, onClose, onSaved }: Props) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ nombre: "", dni: "", telefono: "", direccion: "", motivo: "" });
  const [paisTelefono, setPaisTelefono] = useState<CountryCode>(PAIS_DEFECTO);

  useEffect(() => {
    if (open) {
      setForm({
        nombre: (identidad?.nombre ?? "").toUpperCase(),
        dni: identidad?.dni ?? "",
        telefono: identidad?.telefono ?? "",
        direccion: (identidad?.direccion ?? "").toUpperCase(),
        motivo: "",
      });
      setPaisTelefono(detectarPais(identidad?.telefono));
    }
  }, [open]);

  const mut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("corregir_identidad_contrato", {
        _numero_contrato: numeroContrato,
        _nombre: form.nombre.trim().toUpperCase(),
        _dni: normalizarDoc(form.dni),
        _telefono: normalizarTelefonoE164(form.telefono, paisTelefono),
        _direccion: form.direccion.trim().toUpperCase(),
        _motivo: form.motivo.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      ["alquiler", "alquileres", "clientes", "contratos", "contrato-correcciones"].forEach((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      );
      toast.success("Datos del contrato corregidos");
      onSaved?.();
      onClose();
    },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo corregir el contrato"),
  });

  const error = validarCorreccion(form, paisTelefono);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Corregir datos del contrato N° {numeroContrato}</DialogTitle>
          <DialogDescription>
            Corrige el contrato firmado y la ficha del cliente. La firma, el número, los disfraces y los montos no cambian.
            Queda registrado quién corrigió y por qué.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Nombre completo / Razón social *</Label>
            <Input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value.toUpperCase() })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>{DOC_CLIENTE_LABEL} *</Label>
              <Input value={form.dni} maxLength={12} onChange={(e) => setForm({ ...form, dni: normalizarDoc(e.target.value).slice(0, 12) })} />
            </div>
            <div>
              <Label>Teléfono *</Label>
              <PhoneInput
                value={form.telefono}
                pais={paisTelefono}
                onChange={(v, p) => {
                  setForm({ ...form, telefono: v });
                  setPaisTelefono(p);
                }}
              />
            </div>
          </div>
          <div>
            <Label>Dirección</Label>
            <Input value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value.toUpperCase() })} />
          </div>
          <div>
            <Label>Motivo de la corrección *</Label>
            <Textarea
              rows={2}
              placeholder="Ej.: DNI MAL DIGITADO AL REGISTRAR"
              value={form.motivo}
              onChange={(e) => setForm({ ...form, motivo: e.target.value.toUpperCase() })}
            />
          </div>
          {error && <p className="text-xs text-warning">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => mut.mutate()} disabled={!!error || mut.isPending}>
            {mut.isPending ? "Guardando…" : "Guardar corrección"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
