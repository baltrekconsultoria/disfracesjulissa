// Integration harness for a disposable PostgreSQL database only.
// It never reads repository secrets and refuses non-disposable database names.
import { readFile } from 'node:fs/promises';
import postgres from 'postgres';

const confirmation = process.env.QA_TEST_CONFIRM;
const databaseUrl = process.env.QA_TEST_DATABASE_URL;
if (confirmation !== 'DISFRACES_JULISSA_QA_IT' || !databaseUrl) {
  throw new Error('Set QA_TEST_CONFIRM=DISFRACES_JULISSA_QA_IT and QA_TEST_DATABASE_URL.');
}
const parsed = new URL(databaseUrl);
const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
if (!/^disfracesjulissa_qa_it_[a-z0-9_]+$/.test(databaseName)) {
  throw new Error('Refusing: database name must match disfracesjulissa_qa_it_[a-z0-9_]+.');
}

const migration = await readFile(new URL('../supabase/migrations/20261112140000_kommo_cumpleanos_qa_intentos.sql', import.meta.url), 'utf8');
const sql = postgres(databaseUrl, { max: 1, idle_timeout: 2 });
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const assert = (condition, message) => { if (!condition) throw new Error(`ASSERTION_FAILED: ${message}`); };

async function expectError(action, expected) {
  try { await action(); }
  catch (error) {
    assert(String(error.message).includes(expected), `expected ${expected}, got ${error.message}`);
    return;
  }
  throw new Error(`ASSERTION_FAILED: expected ${expected}`);
}

async function asRole(role, action) {
  await sql.unsafe(`SET ROLE ${role}`);
  try { return await action(); } finally { await sql.unsafe('RESET ROLE'); }
}

try {
  const [{ current_database: connectedDatabase }] = await sql`select current_database()`;
  assert(connectedDatabase === databaseName, 'connection database changed unexpectedly');
  const [{ existing }] = await sql`select to_regclass('public.kommo_cumpleanos_qa_intentos') as existing`;
  assert(existing === null, 'database is not empty; create a new disposable database instead');

  const roles = await sql`
    select rolname, rolbypassrls
    from pg_roles where rolname in ('anon', 'authenticated', 'service_role') order by rolname
  `;
  assert(roles.length === 3, 'required Supabase roles are missing; bootstrap a disposable cluster first');
  assert(roles.find(role => role.rolname === 'service_role')?.rolbypassrls === true, 'service_role must have BYPASSRLS');
  assert(roles.every(role => role.rolname === 'service_role' || role.rolbypassrls === false), 'anon/authenticated must not bypass RLS');
  await sql.unsafe(migration);

  const [{ attemptTable, auditTable, closeFunction, closeTrigger }] = await sql`
    select
      to_regclass('public.kommo_cumpleanos_qa_intentos') is not null as "attemptTable",
      to_regclass('public.kommo_cumpleanos_qa_intento_transiciones') is not null as "auditTable",
      to_regprocedure('public.cerrar_kommo_cumpleanos_qa_intento(uuid,bigint,text,text)') is not null as "closeFunction",
      exists(select 1 from pg_trigger where tgname = 'trg_kommo_cumpleanos_qa_transiciones_append_only') as "closeTrigger"
  `;
  assert(attemptTable && auditTable && closeFunction && closeTrigger, 'migration objects missing');

  // anon and authenticated get neither relation access nor EXECUTE on the RPC.
  for (const role of ['anon', 'authenticated']) {
    await asRole(role, async () => {
      await expectError(() => sql`select * from public.kommo_cumpleanos_qa_intentos`, 'permission denied');
      await expectError(() => sql`select * from public.cerrar_kommo_cumpleanos_qa_intento(${id(1)}::uuid, 10, 'qa-admin', 'close A')`, 'permission denied');
    });
  }

  const a = id(1);
  await sql`insert into public.kommo_cumpleanos_qa_intentos (id, kommo_lead_id, jwt_fingerprint, estado) values (${a}::uuid, 10, ${'a'.repeat(64)}, 'abierto')`;
  const closed = await asRole('service_role', () => sql`select * from public.cerrar_kommo_cumpleanos_qa_intento(${a}::uuid, 10, 'qa-admin', 'close A')`);
  assert(closed[0].outcome === 'closed' && closed[0].estado === 'cerrado', 'open A did not close');
  const repeat = await asRole('service_role', () => sql`select * from public.cerrar_kommo_cumpleanos_qa_intento(${a}::uuid, 10, 'qa-admin', 'close A')`);
  assert(repeat[0].outcome === 'already_closed', 'exact retry was not idempotent');
  const [{ count: auditCount }] = await sql`select count(*)::int as count from public.kommo_cumpleanos_qa_intento_transiciones where intento_id = ${a}::uuid`;
  assert(auditCount === 1, 'idempotent retry created duplicate audit evidence');

  // A is terminal, so the partial unique index now permits B for the same Lead.
  await sql`insert into public.kommo_cumpleanos_qa_intentos (id, kommo_lead_id, jwt_fingerprint, estado) values (${id(2)}::uuid, 10, ${'b'.repeat(64)}, 'continuando')`;

  await expectError(() => asRole('service_role', () => sql`select * from public.cerrar_kommo_cumpleanos_qa_intento(${id(999)}::uuid, 10, 'qa-admin', 'close missing')`), 'QA_ATTEMPT_NOT_FOUND');
  await expectError(() => asRole('service_role', () => sql`select * from public.cerrar_kommo_cumpleanos_qa_intento(${id(2)}::uuid, 99, 'qa-admin', 'wrong lead')`), 'QA_ATTEMPT_LEAD_MISMATCH');
  await sql`insert into public.kommo_cumpleanos_qa_intentos (id, kommo_lead_id, jwt_fingerprint, estado) values (${id(3)}::uuid, 11, ${'c'.repeat(64)}, 'continuacion_incierta')`;
  await expectError(() => asRole('service_role', () => sql`select * from public.cerrar_kommo_cumpleanos_qa_intento(${id(3)}::uuid, 11, 'qa-admin', 'must reconcile')`), 'QA_ATTEMPT_RECONCILIATION_REQUIRED');

  // Trigger prevents rewriting or deleting append-only evidence, including service_role.
  await asRole('service_role', () => expectError(() => sql`delete from public.kommo_cumpleanos_qa_intento_transiciones where intento_id = ${a}::uuid`, 'QA_ATTEMPT_AUDIT_APPEND_ONLY'));

  // If audit insertion fails, PL/pgSQL aborts the function transaction and the
  // preceding state update rolls back with it.
  const rollbackId = id(4);
  await sql`insert into public.kommo_cumpleanos_qa_intentos (id, kommo_lead_id, jwt_fingerprint, estado) values (${rollbackId}::uuid, 12, ${'d'.repeat(64)}, 'abierto')`;
  await sql.unsafe(`
    create function public.qa_it_fail_audit_insert() returns trigger language plpgsql as $$
    begin if new.intento_id = '${rollbackId}'::uuid then raise exception 'QA_IT_AUDIT_FAILURE'; end if; return new; end $$;
    create trigger qa_it_fail_audit before insert on public.kommo_cumpleanos_qa_intento_transiciones for each row execute function public.qa_it_fail_audit_insert();
  `);
  await expectError(() => asRole('service_role', () => sql`select * from public.cerrar_kommo_cumpleanos_qa_intento(${rollbackId}::uuid, 12, 'qa-admin', 'force rollback')`), 'QA_IT_AUDIT_FAILURE');
  const [{ estado: rollbackState }] = await sql`select estado from public.kommo_cumpleanos_qa_intentos where id = ${rollbackId}::uuid`;
  assert(rollbackState === 'abierto', 'failed audit did not roll back attempt closure');
  await sql.unsafe('drop trigger qa_it_fail_audit on public.kommo_cumpleanos_qa_intento_transiciones; drop function public.qa_it_fail_audit_insert()');

  // Two transactions race for the same A. The first holds the row lock while
  // the second waits; results must be one closed + one already_closed, audit=1.
  const raceId = id(5);
  await sql`insert into public.kommo_cumpleanos_qa_intentos (id, kommo_lead_id, jwt_fingerprint, estado) values (${raceId}::uuid, 13, ${'e'.repeat(64)}, 'abierto')`;
  const first = postgres(databaseUrl, { max: 1 }); const second = postgres(databaseUrl, { max: 1 });
  const one = first.begin(async tx => { await tx.unsafe('set role service_role'); const r = await tx`select * from public.cerrar_kommo_cumpleanos_qa_intento(${raceId}::uuid, 13, 'qa-race', 'same close')`; await tx`select pg_sleep(0.4)`; return r[0].outcome; });
  await new Promise(resolve => setTimeout(resolve, 75));
  const two = second.begin(async tx => { await tx.unsafe('set role service_role'); const r = await tx`select * from public.cerrar_kommo_cumpleanos_qa_intento(${raceId}::uuid, 13, 'qa-race', 'same close')`; return r[0].outcome; });
  const outcomes = await Promise.all([one, two]); await first.end(); await second.end();
  assert(outcomes.includes('closed') && outcomes.includes('already_closed'), 'concurrent closure was not serialized/idempotent');
  const [{ count: raceAudits }] = await sql`select count(*)::int as count from public.kommo_cumpleanos_qa_intento_transiciones where intento_id = ${raceId}::uuid`;
  assert(raceAudits === 1, 'concurrent closure produced duplicate audit evidence');

  console.log('PASS: PostgreSQL QA attempt integration harness completed. Drop the disposable database after recording results.');
} finally {
  await sql.end({ timeout: 5 });
}
