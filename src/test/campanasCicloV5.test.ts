import { describe, expect, it, vi } from 'vitest';
import { accionesDisponibles, crearCicloCampanas, type Contexto, interpretarRespuestaQA, EJECUCION_GENERAL_UI_HABILITADA, ENVIO_QA_UI_HABILITADO, QA_KOMMO } from '@/lib/comercial/campanasCiclo';
import { segmentarCartera } from '@/lib/comercial/campanasCartera';

const ctx: Contexto = { esAdmin: true, audienciaPreparada: false, pendientes: 0, aprobacionVigente: false };
const de = (estado: Parameters<typeof accionesDisponibles>[0], c = ctx) => Object.fromEntries(accionesDisponibles(estado, c).map((a) => [a.accion, a]));
const okRpc = () => vi.fn(async () => ({ data: 1, error: null }));

describe('V5 ciclo de campaña — acciones', () => {
  it('envío QA de UI apagado; la ejecución general depende del interruptor del servidor', () => { expect(EJECUCION_GENERAL_UI_HABILITADA).toBe(true); expect(ENVIO_QA_UI_HABILITADO).toBe(false); });
  it('sin permiso de administrador no hay acciones', () => expect(accionesDisponibles('borrador', { ...ctx, esAdmin: false })).toEqual([]));
  it('borrador pasa a revisión, no a aprobada', () => { const a = de('borrador'); expect(a.revision.habilitada).toBe(true); expect(a.aprobar).toBeUndefined(); });
  it('no se aprueba sin audiencia preparada', () => expect(de('en_revision').aprobar.habilitada).toBe(false));
  it('no se aprueba sin consentimiento (cero pendientes)', () => expect(de('en_revision', { ...ctx, audienciaPreparada: true }).aprobar.habilitada).toBe(false));
  it('se aprueba con audiencia y pendientes; preparar queda bloqueado', () => { const a = de('en_revision', { ...ctx, audienciaPreparada: true, pendientes: 1 }); expect(a.aprobar.habilitada).toBe(true); expect(a.preparar.habilitada).toBe(false); });
  it('aprobación invalidada bloquea ejecutar', () => expect(de('aprobada', { ...ctx, pendientes: 2, envioHabilitado: true }).ejecutar.motivo).toMatch(/invalidada/));
  it('no hay programación por fecha', () => { expect(de('aprobada').programar).toBeUndefined(); });
  it('interruptor general apagado o sin consultar bloquea ejecutar y reanudar', () => {
    const c = { ...ctx, aprobacionVigente: true, pendientes: 3 };
    expect(de('aprobada', { ...c, envioHabilitado: false }).ejecutar).toMatchObject({ habilitada: false, motivo: expect.stringMatching(/apagado/) });
    expect(de('aprobada', c).ejecutar.habilitada).toBe(false);
    expect(de('pausada', { ...c, envioHabilitado: false }).reanudar.habilitada).toBe(false);
  });
  it('con interruptor, aprobación y pendientes se puede ejecutar y reanudar', () => {
    const c = { ...ctx, aprobacionVigente: true, pendientes: 3, envioHabilitado: true };
    expect(de('aprobada', c).ejecutar.habilitada).toBe(true); expect(de('pausada', c).reanudar.habilitada).toBe(true);
    expect(de('aprobada', { ...c, pendientes: 0 }).ejecutar.habilitada).toBe(false);
    expect(de('aprobada', { ...c, bloqueo: 'FUERA_DE_VIGENCIA' }).ejecutar.motivo).toMatch(/vigencia/);
  });
  it('«Continuar» solo aparece si el servidor dejó de procesar con pendientes', () => {
    const c = { ...ctx, aprobacionVigente: true, pendientes: 3, envioHabilitado: true };
    expect(de('en_ejecucion', { ...c, trabajadorActivo: true }).continuar).toBeUndefined(); expect(de('en_ejecucion', c).continuar).toBeUndefined();
    expect(de('en_ejecucion', { ...c, trabajadorActivo: false }).continuar.habilitada).toBe(true);
    expect(de('en_ejecucion', { ...c, trabajadorActivo: false, pendientes: 0 }).continuar).toBeUndefined();
  });
  it('editar tras revisión avisa que invalida la aprobación', () => expect(de('aprobada').editar.motivo).toMatch(/invalida/));
  it('en ejecución: pausa y cancelación disponibles', () => { const a = de('en_ejecucion'); expect(a.envio_qa).toBeUndefined(); expect(a.pausar.habilitada).toBe(true); expect(a.cancelar.habilitada).toBe(true); });
  it('finalizada y archivada son terminales', () => { expect(accionesDisponibles('finalizada', ctx)).toEqual([]); expect(accionesDisponibles('archivada', ctx)).toEqual([]); });
});

describe('V5 ciclo de campaña — llamadas', () => {
  it('aprobación ligada a revisión y plantilla 145739', async () => {
    const rpc = okRpc(); await crearCicloCampanas(rpc, vi.fn()).aprobar('c1', 4);
    expect(rpc).toHaveBeenCalledWith('aprobar_campana_v5', expect.objectContaining({ p_id: 'c1', p_revision: 4, p_plantilla_id: 145739, p_plantilla_huella: expect.stringMatching(/^[0-9a-f]{64}$/) }));
  });
  it('doble clic comparte una sola solicitud', async () => {
    let fin!: () => void; const rpc = vi.fn(() => new Promise<{ data: unknown; error: null }>((r) => { fin = () => r({ data: {}, error: null }); }));
    const ciclo = crearCicloCampanas(rpc, vi.fn()); const a = ciclo.transicion('c1', 1, 'en_revision'); const b = ciclo.transicion('c1', 1, 'en_revision');
    fin(); await Promise.all([a, b]); expect(rpc).toHaveBeenCalledTimes(1);
  });
  it('conflicto de revisión del servidor se propaga', async () => {
    const ciclo = crearCicloCampanas(async () => ({ data: null, error: { message: 'CAMPAÑA_CAMBIO: vuelva a consultar' } }), vi.fn());
    await expect(ciclo.transicion('c1', 1, 'en_revision')).rejects.toThrow(/CAMPAÑA_CAMBIO/);
  });
  it('preparar sin clientes no llama al servidor', async () => { const rpc = okRpc(); await expect(crearCicloCampanas(rpc, vi.fn()).preparar('c', 1, [])).rejects.toThrow(); expect(rpc).not.toHaveBeenCalled(); });
  it('envío QA deshabilitado nunca invoca la función', async () => {
    const inv = vi.fn(); const r = await crearCicloCampanas(okRpc(), inv).envioQA('c1', true);
    expect(inv).not.toHaveBeenCalled(); expect(r.tipo).toBe('bloqueado');
  });
  it('envío QA exige confirmación y usa solo el contacto autorizado', async () => {
    const inv = vi.fn(async () => ({ data: { estado: 'solicitud_aceptada' }, error: null })); const ciclo = crearCicloCampanas(okRpc(), inv, true);
    await expect(ciclo.envioQA('c1', false)).rejects.toThrow(); expect(inv).not.toHaveBeenCalled();
    await ciclo.envioQA('c1', true); expect(inv).toHaveBeenCalledWith({ campana_id: 'c1', kommo_contact_id: QA_KOMMO.contacto, confirmo_destinatario: true });
  });
  it('doble clic en envío QA produce una única llamada', async () => {
    const inv = vi.fn(async () => ({ data: { estado: 'solicitud_aceptada' }, error: null })); const ciclo = crearCicloCampanas(okRpc(), inv, true);
    await Promise.all([ciclo.envioQA('c1', true), ciclo.envioQA('c1', true)]); expect(inv).toHaveBeenCalledTimes(1);
  });
  it('fallo de red tras enviar se trata como incierto', async () => {
    const r = await crearCicloCampanas(okRpc(), async () => ({ data: null, error: new Error('timeout') }), true).envioQA('c1', true); expect(r.tipo).toBe('incierto');
  });
});

describe('V5 ejecución general — llamadas', () => {
  const ok = async () => ({ data: { ok: true, codigo: 'EJECUCION_INICIADA' }, error: null });
  it('exige confirmación explícita y envía la cifra confirmada', async () => {
    const ej = vi.fn(ok); const ciclo = crearCicloCampanas(okRpc(), vi.fn(), false, ej);
    await expect(ciclo.ejecucion('c1', 2, 'ejecutar', 5, false)).rejects.toThrow(); expect(ej).not.toHaveBeenCalled();
    await ciclo.ejecucion('c1', 2, 'ejecutar', 5, true);
    expect(ej).toHaveBeenCalledWith({ campana_id: 'c1', revision: 2, accion: 'ejecutar', destinatarios_confirmados: 5, confirmo: true });
  });
  it('doble clic en ejecutar produce una única solicitud', async () => {
    const ej = vi.fn(ok); const ciclo = crearCicloCampanas(okRpc(), vi.fn(), false, ej);
    await Promise.all([ciclo.ejecucion('c1', 1, 'ejecutar', 5, true), ciclo.ejecucion('c1', 1, 'ejecutar', 5, true)]); expect(ej).toHaveBeenCalledTimes(1);
  });
  it('sin respuesta no se asume éxito ni fracaso', async () => {
    const r = await crearCicloCampanas(okRpc(), vi.fn(), false, async () => ({ data: null, error: new Error('red') })).ejecucion('c1', 1, 'reanudar', 1, true);
    expect(r).toEqual({ ok: false, codigo: 'SIN_RESPUESTA' });
  });
});

describe('V5 resultados QA', () => {
  it('aceptada no es entrega', () => { const r = interpretarRespuestaQA({ estado: 'solicitud_aceptada' }); expect(r.tipo).toBe('aceptada'); expect(r.mensaje).toMatch(/no confirma la entrega/); });
  it('incierto sin reintento', () => expect(interpretarRespuestaQA({ estado: 'incierto' }).mensaje).toMatch(/No se reintentará/));
  it('rechazado definitivo', () => expect(interpretarRespuestaQA({ estado: 'error_definitivo', codigo: 'HTTP_403' }).tipo).toBe('rechazado'));
  it('alcance QA ausente o vencido', () => expect(interpretarRespuestaQA({ codigo: 'QA_NO_AUTORIZADO' }).mensaje).toMatch(/venció/));
  it('destinatario no autorizado', () => { expect(interpretarRespuestaQA({ codigo: 'AUDIENCIA_NO_EXCLUSIVA' }).tipo).toBe('bloqueado'); expect(interpretarRespuestaQA({ codigo: 'DESTINATARIO_FUERA_DE_QA' }).tipo).toBe('bloqueado'); });
  it('ya procesado no se reintenta', () => expect(interpretarRespuestaQA({ codigo: 'YA_PROCESADO' }).mensaje).toMatch(/No se reintenta/));
});

describe('V5 consentimiento en audiencia', () => {
  const rows = [{ cliente_id: 'a', categoria: 'vip' as const }, { cliente_id: 'b', categoria: 'vip' as const }];
  const base = { id: 'k', revision: 1, telefono: '+51964611716', origen: 'X', evidencia: 'EVIDENCIA', texto_version: 'V1', ocurrido_at: '2026-01-01T00:00:00Z', created_at: '', registrado_por: 'u' };
  it('sin consentimiento no hay acreditados', () => expect(segmentarCartera(rows, [], { segmentos: [], meses: [] }).conConsentimiento).toBe(0));
  it('revocado no cuenta', () => {
    const r = segmentarCartera(rows, [], { segmentos: [], meses: [] }, [{ ...base, cliente_id: 'a', estado: 'otorgado' }, { ...base, id: 'k2', revision: 2, cliente_id: 'a', estado: 'revocado' }], [{ id: 'a', telefono: '+51964611716' }]);
    expect(r.conConsentimiento).toBe(0); expect(r.motivos.consentimiento_revocado).toBe(1);
  });
  it('número compartido bloquea a todas las fichas', () => {
    const r = segmentarCartera(rows, [], { segmentos: [], meses: [] }, [{ ...base, cliente_id: 'a', estado: 'otorgado' }], [{ id: 'a', telefono: '+51964611716' }, { id: 'b', telefono: '+51964611716' }]);
    expect(r.conConsentimiento).toBe(0); expect(r.motivos.telefono_compartido).toBe(1);
  });
  it('potencialesIds lista a quienes cumplen filtros', () => expect(segmentarCartera(rows, [], { segmentos: ['vip'], meses: [] }).potencialesIds).toEqual(['a', 'b']));
  it('una autorización QA sin consentimiento no cuenta como consentimiento comercial', () => expect(segmentarCartera(rows, [], { segmentos: [], meses: [] }).conConsentimiento).toBe(0));
});
