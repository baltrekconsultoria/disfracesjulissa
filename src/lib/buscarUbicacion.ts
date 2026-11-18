export function normalizarUbicacion(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

const palabras = (s: string) => s.split(/[^a-z0-9ñ]+/).filter(Boolean);

/** Busca ubicaciones: números por palabra completa y orden por relevancia (frase consecutiva primero). */
export function buscarUbicaciones<T extends { path: string; normPath: string }>(items: T[], query: string): T[] {
  const tokens = palabras(normalizarUbicacion(query.trim()));
  if (tokens.length === 0) return [];
  const scored: Array<{ it: T; score: number }> = [];
  for (const it of items) {
    const words = palabras(it.normPath);
    const ok = tokens.every((t) => (/^\d+$/.test(t) ? words.includes(t) : it.normPath.includes(t)));
    if (!ok) continue;
    let score = 0;
    for (let i = 0; i + 1 < tokens.length; i++) {
      for (let w = 0; w + 1 < words.length; w++) {
        const a = tokens[i], b = tokens[i + 1];
        const ma = /^\d+$/.test(a) ? words[w] === a : words[w].includes(a);
        const mb = /^\d+$/.test(b) ? words[w + 1] === b : words[w + 1].includes(b);
        if (ma && mb) { score++; break; }
      }
    }
    scored.push({ it, score });
  }
  scored.sort((x, y) => y.score - x.score || x.it.path.localeCompare(y.it.path, undefined, { numeric: true }));
  return scored.map((s) => s.it);
}
