export type InspeccionContrato = { recibido: boolean; tieneIncidencias: boolean };

/** Pura y deliberadamente conservadora; la RPC repite esta regla bajo bloqueo. */
export function contratoElegibleParaOutbox(items: InspeccionContrato[]): boolean {
  return items.length > 0 && items.every((item) => item.recibido && !item.tieneIncidencias);
}

export function debeProcesarPorCutoff(recepcionFinal: string, cutoff: string | null): boolean {
  if (!cutoff) return false;
  const finalAt = Date.parse(recepcionFinal);
  const cutoffAt = Date.parse(cutoff);
  return Number.isFinite(finalAt) && Number.isFinite(cutoffAt) && finalAt >= cutoffAt;
}

/** Los comentarios operativos no son incidencias; sólo señal explícita o daño. */
export function clasificarInspeccion(hayDanos: boolean, incidenciaExplicita: boolean) {
  return { tieneIncidencias: hayDanos || incidenciaExplicita, estadoAlquiler: hayDanos || incidenciaExplicita ? "observado" : "devuelto" } as const;
}
