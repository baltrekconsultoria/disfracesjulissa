export type DireccionAjuste = "subir" | "bajar";

/** Mismo cálculo que la base de datos: sin redondeo comercial, solo a céntimos. */
export function calcularPrecioAjustado(precio: number, porcentaje: number, direccion: DireccionAjuste): number {
  if (!(porcentaje > 0)) throw new Error("El porcentaje debe ser mayor que 0.");
  if (direccion === "bajar" && porcentaje > 100) throw new Error("No se puede bajar más del 100%.");
  const factor = direccion === "subir" ? 1 + porcentaje / 100 : 1 - porcentaje / 100;
  return Math.round(precio * factor * 100) / 100;
}

export const PORCENTAJES_RAPIDOS = [5, 10, 15, 20];

export function etiquetaAjuste(porcentaje: number, direccion: DireccionAjuste) {
  return `${direccion === "subir" ? "Subir" : "Bajar"} ${porcentaje}%`;
}
