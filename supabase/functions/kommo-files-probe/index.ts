import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { getKommoConfig, getDriveUrl } from '../_shared/kommo.ts';

// Diagnóstico temporal: UUIDs fijos, solo GET, sin efectos laterales.
const UUID_A = 'e96e1de4-7860-5652-9e63-b5a79ccd6e2b';
const UUID_B = '0e31a79a-225e-43bb-99c8-d58424b5c468';

function json(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function getJson(url: string, token: string) {
  const resp = await fetch(url, { method: 'GET', headers: { Authorization: `Bearer ${token}` } });
  const text = await resp.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  return { status: resp.status, data, rawLen: text.length };
}

function sanitizeFile(status: number, data: any) {
  if (!data || typeof data !== 'object') return { status, body: null };
  return {
    status,
    uuid: data.uuid ?? null,
    version_uuid: data.version_uuid ?? null,
    name: data.name ?? null,
    size: data.size ?? null,
    extension: data?.metadata?.extension ?? data.extension ?? null,
    top_level_keys: Object.keys(data),
    links: data._links ? Object.keys(data._links) : null,
  };
}

function sanitizeVersions(status: number, data: any) {
  const list: any[] = data?._embedded?.versions ?? data?.versions ?? (Array.isArray(data) ? data : []);
  return {
    status,
    count: Array.isArray(list) ? list.length : 0,
    versions: (Array.isArray(list) ? list : []).map((v) => ({
      uuid: v?.uuid ?? null,
      file_uuid: v?.file_uuid ?? null,
      name: v?.name ?? null,
      size: v?.size ?? null,
      is_main: v?.is_main ?? null,
    })),
    top_level_keys: data && typeof data === 'object' ? Object.keys(data) : null,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const cfg = getKommoConfig();
    const driveUrl = await getDriveUrl(cfg);
    const token = (cfg as any).token as string;

    const a = await getJson(`${driveUrl}/v1.0/files/${UUID_A}`, token);
    const b = await getJson(`${driveUrl}/v1.0/files/${UUID_B}`, token);

    const out: Record<string, unknown> = {
      uuid_a: sanitizeFile(a.status, a.data),
      uuid_b: sanitizeFile(b.status, b.data),
    };

    if (a.status === 200) {
      const va = await getJson(`${driveUrl}/v1.0/files/${UUID_A}/versions`, token);
      out.uuid_a_versions = sanitizeVersions(va.status, va.data);
    }
    if (b.status === 200) {
      const vb = await getJson(`${driveUrl}/v1.0/files/${UUID_B}/versions`, token);
      out.uuid_b_versions = sanitizeVersions(vb.status, vb.data);
    }

    return json(200, { success: true, ...out });
  } catch (e) {
    return json(200, { success: false, message: e instanceof Error ? e.message : 'error' });
  }
});
