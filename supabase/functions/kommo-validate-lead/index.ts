// Verificación SOLO LECTURA de un Lead existente de Kommo antes de vincularlo a un contrato.
// No crea, no modifica y no persiste absolutamente nada (ni en Kommo ni en la base).
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { logBoot, isDiagnostic, diagnosticResponse } from '../_shared/build-info.ts';

const BUILD = logBoot('kommo-validate-lead');
import { z } from 'npm:zod@3.25.76';
import {
  customFieldByCode,
  envNumber,
  getContact,
  getLeadWithContacts,
  getLeadsDeContacto,
  getKommoConfig,
  resolveKommoContact,
  KommoError,
  normalizePhone,
} from '../_shared/kommo.ts';
import { clasificarLeadsAbiertos, evaluarLead, mensajeLeadInvalido } from '../_shared/lead-vinculo.ts';
import { cargarAsociacionesLocales, filtrarLeadsOcupados } from '../_shared/lead-ocupacion.ts';
import { contractReference } from '../_shared/lead-reference.ts';
import { authorize, isAdminRequest } from '../_shared/authorize.ts';

const BodySchema = z.object({
  lead_id: z.number().int().positive(),
  contact_id: z.number().int().positive().nullish(),
  dni: z.string().max(32).nullish(),
  telefono: z.string().max(32).nullish(),
});
/** Modo detección: leads ABIERTOS del contacto ya vinculado al cliente (solo lectura). */
const DetectSchema = z.object({
  contact_id: z.number().int().positive().nullish(),
  dni: z.string().max(32).nullish(),
  telefono: z.string().max(32).nullish(),
}).refine((v) => !!(v.contact_id || v.dni?.trim() || v.telefono?.trim()), 'Identidad requerida');

function json(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (isDiagnostic(req)) return await diagnosticResponse(req, BUILD, corsHeaders, isAdminRequest);
  if (req.method !== 'POST') return json(405, { success: false, message: 'Método no permitido.' });

  const auth = await authorize(req, 'alquileres', 'write');
  if (!auth.ok) return json(auth.status, { success: false, message: auth.message });

  let raw: unknown;
  try { raw = await req.json(); } catch { return json(400, { success: false, message: 'Body inválido.' }); }
  const detect = DetectSchema.safeParse(raw);
  if (detect.success && (raw as any)?.lead_id == null) {
    try {
      const cfg = getKommoConfig();
      const contacto = await resolveKommoContact(cfg, {
        kommo_contact_id: detect.data.contact_id, dni: detect.data.dni, telefono: detect.data.telefono,
      });
      if (contacto.tipo !== 'unico') {
        return json(200, { success: true, modo: 'detectar', contacto, tipo: 'ninguno', candidatos: [],
          aviso_telefono: detect.data.telefono && !normalizePhone(detect.data.telefono) ? 'El teléfono local no sirve como identificador CRM. Se utilizó el documento.' : null });
      }
      const pipeline = envNumber('KOMMO_PIPELINE_ID');
      if (!pipeline) throw new Error('Embudo no configurado');
      const leads = await getLeadsDeContacto(cfg, contacto.contact_id);
      // Leads ya contractualizados (referencia o asociación local) nunca se sugieren.
      const field = envNumber('KOMMO_FIELD_CONTRATO');
      const filtro = filtrarLeadsOcupados(leads, null, (l) => (field ? contractReference(l, field) : null),
        await cargarAsociacionesLocales(auth.admin, leads.map((l: any) => Number(l?.id))));
      if (filtro.tipo === 'conflicto') {
        return json(200, { success: false, modo: 'detectar', retryable: false, reason: 'identity_conflict', message: filtro.mensaje });
      }
      const det = clasificarLeadsAbiertos(filtro.libres, pipeline);
      return json(200, { success: true, modo: 'detectar', contacto, ...det });
    } catch (e) {
      console.error('kommo-validate-lead detectar:', e instanceof Error ? e.message : e);
      return json(200, { success: false, modo: 'detectar', retryable: e instanceof KommoError ? e.retryable : true, reason: e instanceof KommoError ? e.kind : 'verification_error', message: 'Kommo no pudo verificarse. Tus datos se conservan; intenta de nuevo.' });
    }
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return json(400, { success: false, message: 'El Lead de Kommo debe ser un número entero positivo.' });
  }
  const leadId = parsed.data.lead_id;

  try {
    const cfg = getKommoConfig();

    let lead: unknown = null;
    try {
      lead = await getLeadWithContacts(cfg, leadId);
    } catch (error) {
      if (!(error instanceof KommoError) || error.status !== 404) throw error;
    }

    const evaluacion = evaluarLead(lead, envNumber('KOMMO_PIPELINE_ID'));
    if (!evaluacion.valid) {
      return json(200, {
        success: true,
        valid: false,
        reason: evaluacion.reason,
        message: mensajeLeadInvalido(evaluacion.reason, leadId),
      });
    }

    if (parsed.data.contact_id || parsed.data.dni || parsed.data.telefono) {
      const identity = await resolveKommoContact(cfg, {
        kommo_contact_id: parsed.data.contact_id, dni: parsed.data.dni, telefono: parsed.data.telefono,
      });
      if (identity.tipo !== 'unico' ||
          (identity.tipo === 'unico' && identity.contact_id !== evaluacion.info.contact_id)) {
        return json(200, { success: true, valid: false, reason: 'identity_conflict',
          message: 'La identidad del cliente no es compatible con el Contacto del Lead. Revisa el cliente antes de continuar.' });
      }
    }

    // Datos informativos del contacto (solo lectura, nunca se escriben).
    let contactoNombre: string | null = null;
    let contactoTelefono: string | null = null;
    try {
      const contacto = await getContact(cfg, evaluacion.info.contact_id);
      contactoNombre = contacto?.name ? String(contacto.name) : null;
      contactoTelefono = customFieldByCode(contacto, 'PHONE');
    } catch { /* informativo: no bloquea la verificación */ }

    return json(200, {
      success: true,
      valid: true,
      ...evaluacion.info,
      contacto_nombre: contactoNombre,
      contacto_telefono: contactoTelefono,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Error desconocido';
    console.error('kommo-validate-lead:', message);
    return json(200, { success: false, valid: false, retryable: e instanceof KommoError ? e.retryable : true, reason: e instanceof KommoError ? e.kind : 'verification_error', message });
  }
});
