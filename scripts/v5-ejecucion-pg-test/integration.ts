// Runs only inside run.sh's disposable PostgreSQL cluster. All SQL is real; only Kommo is simulated.
import { procesarLote, OPCIONES_LOTE, type DepsLote, type FilaLote } from '../../supabase/functions/kommo-campana-ejecutar/lote.ts';
import { lanzarSalesbotCampana } from '../../supabase/functions/_shared/campana-kommo.ts';
const actor = '00000000-0000-0000-0000-000000000001';
if (Deno.env.get('PGPORT') !== '55441' || !Deno.env.get('PGHOST')?.startsWith('/tmp/v5ej-pg-')) throw Error('Disposable cluster required');
const lit = (x: unknown) => `'${String(x).replaceAll("'", "''")}'`;
async function query(sql: string, admin = false) {
  const prefix = admin ? `SET request.jwt.claim.sub=${lit(actor)};` : `SET request.jwt.claim.sub=''; SET ROLE service_role;`;
  const r = await new Deno.Command('psql', { args: ['-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-c', prefix + sql], stdout: 'piped', stderr: 'piped' }).output();
  if (!r.success) throw Error(new TextDecoder().decode(r.stderr));
  const text = new TextDecoder().decode(r.stdout).trim(); return text ? JSON.parse(text.split('\n').pop()!) : null;
}
function check(ok: boolean, label: string) { if (!ok) throw Error('FAIL ' + label); console.log('PASS integration ' + label); }
const posts: number[] = [];
type Sim = { status?: number; throws?: boolean; slowMs?: number; distinto?: number[] };
function deps(campana: string, sim: Sim = {}): DepsLote {
  const worker = crypto.randomUUID();
  return {
    iniciar: () => query(`SELECT public.iniciar_lote_v5(${lit(campana)},${lit(worker)},240)`),
    verificarRecursos: async () => null,
    reclamar: async () => await query(`SELECT coalesce(json_agg(json_build_object('id',id,'claim_token',claim_token,'kommo_contact_id',kommo_contact_id,'telefono',telefono)),'[]') FROM public.reclamar_destinatarios_v5(${lit(campana)},1)`) as FilaLote[],
    verificarContacto: async (d) => sim.distinto?.includes(Number(d.kommo_contact_id)) ? 'distinto' : 'ok',
    confirmar: async (d) => await query(`SELECT to_json(public.confirmar_antes_de_envio_v5(${lit(d.id)},${lit(d.claim_token)}))`) === true,
    lanzar: (d) => lanzarSalesbotCampana({ subdomain: 'isolated-only', token: 'NOT_A_CREDENTIAL' }, 209475, { id: d.id, claim_token: d.claim_token, kommo_contact_id: Number(d.kommo_contact_id) }, { confirmado: true,
      fetchImpl: (async (_u: unknown, init: RequestInit) => {
        posts.push(JSON.parse(String(init.body))[0].entity_id);
        if (sim.slowMs) await new Promise((r) => setTimeout(r, sim.slowMs));
        if (sim.throws) throw Error('simulated transport failure');
        return new Response('', { status: sim.status ?? 202 });
      }) as typeof fetch }),
    registrar: async (d, c) => await query(`SELECT to_json(public.registrar_resultado_v5(${lit(d.id)},${lit(d.claim_token)},${lit(c.estado)},${lit(JSON.stringify({ codigo: c.codigo, no_recibido: c.no_recibido === true }))}::jsonb))`) === true,
    cerrar: (accion, codigo) => query(`SELECT public.cerrar_lote_v5(${lit(campana)},${lit(worker)},${lit(accion)},${lit(codigo)})`),
  };
}
const rapido = { ...OPCIONES_LOTE, pausaMs: 0, esperaLimiteMs: 0 };
const crear = (id: string, nombre: string, ids: string) => query(`SELECT public.t_campana(${lit(id)},${lit(nombre)},${ids}); SELECT to_json((public.transicion_campana_v5(${lit(id)},1,'en_ejecucion')).estado)`, true);
const estados = (id: string) => query(`SELECT json_object_agg(e,n) FROM (SELECT estado||coalesce(':'||motivo,'') e,count(*) n FROM public.campana_destinatarios WHERE campana_id=${lit(id)} GROUP BY 1) x`);
const estado = (id: string) => query(`SELECT to_json(estado) FROM public.campanas WHERE id=${lit(id)}`);

// 1) Batch budget, chained continuation, Kommo phone mismatch and automatic closure.
const I = '91000000-0000-4000-8000-00000000000a';
await crear(I, 'CAMPANA LOTES', 'public.t_ids(71,78)');
let r = await procesarLote(deps(I), { ...rapido, presupuestoMs: 0 });
check(r.codigo === 'LOTE_COMPLETO' && r.continuar && r.lanzamientos === 0 && posts.length === 0, 'exhausted batch asks for a chained continuation without launching');
r = await procesarLote(deps(I, { distinto: [910072] }), rapido);
check(r.codigo === 'FINALIZADA' && !r.continuar && r.aceptadas === 7 && posts.length === 7, 'batch launches each valid recipient exactly once and finishes');
check(!posts.includes(910072) && new Set(posts).size === 7, 'contact whose Kommo phone differs from the consented number is never launched');
check(JSON.stringify(await estados(I)) === JSON.stringify({ 'error_definitivo:KOMMO_TELEFONO': 1, solicitud_aceptada: 7 }) || (await estados(I)).solicitud_aceptada === 7 && (await estados(I))['error_definitivo:KOMMO_TELEFONO'] === 1, 'results persisted: 7 accepted, 1 phone mismatch');
check(await estado(I) === 'finalizada', 'campaign closed automatically by the server');
r = await procesarLote(deps(I), rapido);
check(r.codigo === 'NO_EN_EJECUCION' && posts.length === 7, 'a late batch on a finished campaign launches nothing');

// 2) Two executions at once (double click, two tabs, duplicated chain): one worker, no duplicate launch.
const J = '92000000-0000-4000-8000-00000000000b';
await crear(J, 'CAMPANA SIMULTANEA', 'ARRAY[public.t_cid(79),public.t_cid(80),public.t_cid(13)]');
const antes = posts.length;
const [a, b] = await Promise.all([procesarLote(deps(J, { slowMs: 150 }), rapido), procesarLote(deps(J, { slowMs: 150 }), rapido)]);
const codigos = [a.codigo, b.codigo].sort();
check(codigos.includes('FINALIZADA') && (codigos.includes('OCUPADO') || codigos.includes('NO_EN_EJECUCION')), 'simultaneous executions: one processes, the other is rejected');
const nuevos = posts.slice(antes);
check(nuevos.length === 3 && new Set(nuevos).size === 3, 'simultaneous executions never launch the same recipient twice');

// 3) Systemic rejection pauses instead of burning the audience; uncertain results are never repeated.
const K = '93000000-0000-4000-8000-00000000000c';
await crear(K, 'CAMPANA INCIDENCIAS', 'ARRAY[public.t_cid(68),public.t_cid(69)]');
let n = posts.length;
r = await procesarLote(deps(K, { status: 401 }), rapido);
check(r.codigo === 'KOMMO_HTTP_401' && posts.length === n + 1 && await estado(K) === 'pausada', 'credential rejection pauses after a single launch');
check((await estados(K)).pendiente === 1, 'remaining recipient stays pending while paused');
r = await procesarLote(deps(K), rapido);
check(r.codigo === 'NO_EN_EJECUCION' && posts.length === n + 1, 'paused campaign launches nothing until an administrator resumes');
await query(`SELECT to_json((public.transicion_campana_v5(${lit(K)},1,'en_ejecucion')).estado)`, true);
n = posts.length;
r = await procesarLote(deps(K, { throws: true }), rapido);
check(posts.length === n + 1 && (await estados(K))['incierto:NETWORK'] === 1, 'transport failure after the request is stored as uncertain');
check(await estado(K) === 'finalizada', 'campaign closes with the uncertain result kept for manual reconciliation');
r = await procesarLote(deps(K), rapido);
check(posts.length === n + 1, 'uncertain result is never launched again');
check(await query(`SELECT to_json(count(*)=0) FROM public.consentimientos_promocionales WHERE created_at>now()+interval '1 hour'`) === true && new Set(posts).size === posts.length, 'every simulated launch targeted a distinct contact');
console.log('V5 general execution: real worker code with REAL SQL OK');
