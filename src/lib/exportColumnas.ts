import type { ColumnaExport } from "@/lib/exportar";
import { fmtFecha } from "@/lib/exportar";
import { ALQUILER_ESTADOS } from "@/hooks/useAlquileres";
import { LAVANDERIA_ESTADOS } from "@/hooks/useLavanderia";
import { TALLER_ESTADOS, TALLER_TIPOS_TRABAJO } from "@/hooks/useTaller";

const estadoAlq = (v: string) => ALQUILER_ESTADOS.find((e) => e.value === v)?.label ?? v;
const num = (v: any) => (v === null || v === undefined || v === "" ? null : Number(v));
const sede = (v: string | null) => (v === "BRENA" ? "BREÑA" : v === "LINCE" ? "LINCE" : "");

export const COLUMNAS_ALQUILERES: ColumnaExport<any>[] = [
  { header: "N° contrato", valor: (a) => a.numero_contrato },
  { header: "Cliente", valor: (a) => a.contratos?.cliente_nombre_snapshot ?? "" },
  { header: "SKU", valor: (a) => a.disfraces?.sku ?? "" },
  { header: "Disfraz", valor: (a) => a.disfraces?.nombre ?? "" },
  { header: "Recoge", valor: (a) => fmtFecha(a.fecha_recoge ?? a.fecha_salida) },
  { header: "Devuelve", valor: (a) => fmtFecha(a.fecha_devuelve ?? a.fecha_devolucion_esperada) },
  { header: "Total (S/)", valor: (a) => num(a.total ?? a.monto) },
  { header: "A cuenta (S/)", valor: (a) => num(a.a_cuenta) },
  { header: "Saldo (S/)", valor: (a) => { const t = num(a.total ?? a.monto); return t === null ? null : t - (num(a.a_cuenta) ?? 0); } },
  { header: "Estado", valor: (a) => estadoAlq(a.estado) },
  { header: "Sede", valor: (a) => sede(a.sede_recojo) },
];

export const COLUMNAS_RECEPCION: ColumnaExport<any>[] = [
  { header: "N° contrato", valor: (a) => a.numero_contrato },
  { header: "SKU", valor: (a) => a.disfraces?.sku ?? "" },
  { header: "Disfraz", valor: (a) => a.disfraces?.nombre ?? "" },
  { header: "Salida", valor: (a) => fmtFecha(a.fecha_salida) },
  { header: "Devolución esperada", valor: (a) => fmtFecha(a.fecha_devolucion_esperada ?? a.fecha_devuelve) },
  { header: "Devolución real", valor: (a) => fmtFecha(a.fecha_devolucion_real) },
  { header: "Estado", valor: (a) => estadoAlq(a.estado) },
];

const prioridad = (v: string) => (v ? v.toUpperCase() : "");

export const COLUMNAS_LAVANDERIA: ColumnaExport<any>[] = [
  { header: "SKU", valor: (o) => o.disfraces?.sku ?? "" },
  { header: "Disfraz", valor: (o) => o.disfraces?.nombre ?? "" },
  { header: "Ingreso", valor: (o) => fmtFecha(o.fecha_ingreso) },
  { header: "Salida estimada", valor: (o) => fmtFecha(o.fecha_salida_estimada) },
  { header: "Salida real", valor: (o) => fmtFecha(o.fecha_salida_real) },
  { header: "Estado", valor: (o) => LAVANDERIA_ESTADOS.find((e) => e.value === o.estado)?.label ?? o.estado },
  { header: "Prioridad", valor: (o) => prioridad(o.prioridad) },
  { header: "Tipo de lavado", valor: (o) => o.tipo_lavado ?? "" },
  { header: "Comentarios", valor: (o) => o.comentarios ?? "" },
];

export const COLUMNAS_TALLER: ColumnaExport<any>[] = [
  { header: "SKU", valor: (o) => o.disfraces?.sku ?? "" },
  { header: "Disfraz", valor: (o) => o.disfraces?.nombre ?? "" },
  { header: "Pieza", valor: (o) => o.piezas?.nombre_pieza ?? "" },
  { header: "Ingreso", valor: (o) => fmtFecha(o.fecha_ingreso) },
  { header: "Salida estimada", valor: (o) => fmtFecha(o.fecha_salida_estimada) },
  { header: "Salida real", valor: (o) => fmtFecha(o.fecha_salida_real) },
  { header: "Estado", valor: (o) => TALLER_ESTADOS.find((e) => e.value === o.estado)?.label ?? o.estado },
  { header: "Prioridad", valor: (o) => prioridad(o.prioridad) },
  { header: "Tipo de trabajo", valor: (o) => TALLER_TIPOS_TRABAJO.find((t) => t.value === o.tipo_trabajo)?.label ?? o.tipo_trabajo },
  { header: "Costo (S/)", valor: (o) => num(o.costo) },
  { header: "Comentarios", valor: (o) => o.comentarios ?? "" },
];
