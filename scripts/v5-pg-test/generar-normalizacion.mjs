// Reproducible V5-only SQL port of the installed libphonenumber-js/min metadata.
// Does not alter the shared frontend/backend normalizers or historical migrations.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const m = require('libphonenumber-js/metadata.min.json');
const version = require('libphonenumber-js/package.json').version;
const quote = s => "'" + s.replaceAll("'", "''").replaceAll('\\d', '[0-9]') + "'";
const plans = [...Object.entries(m.countries), ...Object.entries(m.nonGeographic)];
const rows = plans.filter(([c]) => c !== 'PE').map(([c,v]) => {
 const types = Array.isArray(v[11]) ? v[11].filter(x=>x && x[0]).map(x=>x[0]) : [];
 return `(${quote(c)},${quote(v[0])},${quote(v[2])},ARRAY[${v[3]}],${quote(types.length ? types.join('|') : v[2])})`;
}).join(',\n');
let sql = `-- Comercial V5: correction after 0029; no customer/history updates or outbound effects.
-- Canonical identity uses the existing Peru mobile policy and libphonenumber-js/min ${version} plans.
-- Explicit international prefix is mandatory outside Peru; no trunk-prefix guessing or text extraction.
CREATE FUNCTION public._v5_normalizar_telefono(p_valor text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE v text:=btrim(p_valor); d text; local text;
BEGIN
 IF v IS NULL OR length(v)=0 OR length(v)>80 OR v !~ '^\\+?[0-9 ().-]+$'
  OR length(v)-length(replace(v,'(',''))<>length(v)-length(replace(v,')','')) THEN RETURN NULL; END IF;
 d:=regexp_replace(v,'[^0-9]','','g');
 IF left(v,1)<>'+' THEN
  local:=d;
  IF length(local)=12 AND left(local,3)='051' THEN local:=substr(local,4);
  ELSIF length(local)=11 AND left(local,2)='51' THEN local:=substr(local,3); END IF;
  IF local ~ '^9[0-9]{8}$' THEN RETURN '+51'||local; END IF;
  RETURN NULL;
 END IF;
 IF d !~ '^[1-9][0-9]{7,14}$' THEN RETURN NULL; END IF;
 IF left(d,2)='51' THEN
  IF substr(d,3) ~ '^9[0-9]{8}$' THEN RETURN '+'||d; END IF;
  RETURN NULL;
 END IF;
 IF EXISTS(SELECT 1 FROM (VALUES
${rows}
 ) AS plans(country,code,pattern,lengths,types)
 WHERE left(d,length(code))=code AND length(substr(d,length(code)+1))=ANY(lengths)
 AND substr(d,length(code)+1) ~ ('^('||pattern||')$')
 AND substr(d,length(code)+1) ~ ('^('||types||')$')) THEN RETURN '+'||d; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._v5_normalizar_telefono(text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._v5_normalizar_telefono(text) TO service_role;
CREATE FUNCTION public._v5_mismo_telefono(a text,b text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT public._v5_normalizar_telefono(a) IS NOT NULL AND public._v5_normalizar_telefono(b) IS NOT NULL
 AND public._v5_normalizar_telefono(a)=public._v5_normalizar_telefono(b) $$;
REVOKE ALL ON FUNCTION public._v5_mismo_telefono(text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._v5_mismo_telefono(text,text) TO service_role;
`;
function extract(path,name) {
 const source=readFileSync(path,'utf8');
 const re=new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\([\\s\\S]*?END \\$\\$;`);
 const match=source.match(re); if(!match) throw new Error(name);
 return match[0].replace('CREATE FUNCTION','CREATE OR REPLACE FUNCTION');
}
const p4='docs/comercial-v5/sql/04_autorizaciones_qa.sql';
const p2='docs/comercial-v5/sql/02_campanas_ejecucion.sql';
const replacements = [
 ['c.telefono IS DISTINCT FROM p_telefono','NOT public._v5_mismo_telefono(c.telefono,p_telefono)'],
 ['q.telefono IS DISTINCT FROM p_telefono','NOT public._v5_mismo_telefono(q.telefono,p_telefono)'],
 ['c.telefono IS DISTINCT FROM q.telefono','NOT public._v5_mismo_telefono(c.telefono,q.telefono)'],
 ['p_telefono IS DISTINCT FROM cliente.telefono','NOT public._v5_mismo_telefono(p_telefono,cliente.telefono)'],
 ['p_telefono IS DISTINCT FROM anterior.telefono','NOT public._v5_mismo_telefono(p_telefono,anterior.telefono)'],
 ['k.telefono IS DISTINCT FROM c.telefono','NOT public._v5_mismo_telefono(k.telefono,c.telefono)'],
 ['o.telefono=c.telefono','public._v5_mismo_telefono(o.telefono,c.telefono)'],
 ['d.telefono=c.telefono','public._v5_mismo_telefono(d.telefono,c.telefono)'],
 ['o.telefono=d.telefono','public._v5_mismo_telefono(o.telefono,d.telefono)'],
 ['b.telefono=q.telefono','public._v5_mismo_telefono(b.telefono,q.telefono)'],
 ['b.telefono=p_telefono','public._v5_mismo_telefono(b.telefono,p_telefono)'],
 ['x.telefono=p_telefono','public._v5_mismo_telefono(x.telefono,p_telefono)'],
 ['k.telefono=p_telefono','public._v5_mismo_telefono(k.telefono,p_telefono)'],
 ['u.telefono=p_telefono','public._v5_mismo_telefono(u.telefono,p_telefono)'],
 ['WHERE telefono=p_telefono','WHERE public._v5_mismo_telefono(telefono,p_telefono)'],
 ["c.telefono !~ '^\\+[1-9][0-9]{7,14}$'",'public._v5_normalizar_telefono(c.telefono) IS NULL'],
];
for (const name of ['_v5_motivo_destinatario','_v5_motivo_qa','registrar_autorizacion_qa_v5','preparar_destinatarios_v5','reclamar_destinatarios_v5','registrar_consentimiento_v5','_v5_revocar_baja']) {
 let f=extract(name==='_v5_motivo_destinatario'?p2:p4,name);
 for (const [a,b] of replacements) f=f.replaceAll(a,b);
 if(['registrar_autorizacion_qa_v5','registrar_consentimiento_v5'].includes(name)) f=f.replace('PERFORM public._v5_exigir_admin();','PERFORM public._v5_exigir_admin();\n p_telefono:=public._v5_normalizar_telefono(p_telefono);');
 if(name==='_v5_revocar_baja') f=f.replace('BEGIN\n','BEGIN\n p_telefono:=public._v5_normalizar_telefono(p_telefono);\n');
 if(name==='preparar_destinatarios_v5') f=f.replaceAll('VALUES(p_id,p_revision,cid,c.kommo_contact_id,c.telefono,','VALUES(p_id,p_revision,cid,c.kommo_contact_id,public._v5_normalizar_telefono(c.telefono),');
 sql+='\n'+f+'\n';
}
// Approval fingerprints use the canonical recipient phone, not its presentation.
sql+=`\nCREATE OR REPLACE FUNCTION public._v5_huella_audiencia(p_campana uuid,p_revision integer) RETURNS text LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT md5(coalesce(string_agg(cliente_id::text||'|'||coalesce(kommo_contact_id::text,'')||'|'||
 coalesce(public._v5_normalizar_telefono(telefono),'')||'|'||coalesce(consentimiento_id::text,'')||'|'||coalesce(qa_autorizacion_id::text,''),',' ORDER BY cliente_id),''))
 FROM public.campana_destinatarios WHERE campana_id=p_campana AND campana_revision=p_revision $$;
-- New index enforces canonical uniqueness without rewriting the existing raw index or any row.
CREATE UNIQUE INDEX campana_dest_telefono_canonico_uq ON public.campana_destinatarios
(campana_id,campana_revision,public._v5_normalizar_telefono(telefono)) WHERE estado<>'excluido';
`;
writeFileSync('docs/comercial-v5/sql/05_normalizacion_telefonos.sql',sql);
