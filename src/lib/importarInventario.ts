import { buscarUbicaciones, normalizarUbicacion } from "@/lib/buscarUbicacion";

/** Lectura y validación de la carga masiva de disfraces (mismas columnas que la exportación). */

export const MAX_FILAS_IMPORT = 1000;
export const MAX_BYTES_IMPORT = 5 * 1024 * 1024;

export const COLUMNAS_IMPORT = [
  "SKU", "Nombre", "Categoría", "Subcategorías", "Talla", "Temporada",
  "Estado", "Ubicación", "Precio (S/)", "Registrado por", "Piezas",
] as const;

export const MAX_PIEZAS_DISFRAZ = 30;
const MAX_CANTIDAD_PIEZA = 10;

const OBLIGATORIAS = ["Nombre", "Categoría", "Talla"];

export const normalizar = (s: unknown) =>
  String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();

/** Normaliza rutas tipo «Almacén Lince > Piso 1 > Sector D» ignorando acentos y espacios alrededor de «>». */
export const normalizarRuta = (s: unknown) => normalizar(s).split(">").map((p) => p.trim()).join(" > ");

export interface ContextoImport {
  categorias: { value: string; label: string }[];
  tallas: { valor: string; parent: string | null }[];
  temporadas: string[];
  ubicaciones: { id: string; path: string }[]; // solo hojas activas
  piezasCatalogo?: string[];
}

export interface Sugerencia { id: string; path: string }
/** Pieza del Excel que no está en el catálogo, con la más parecida si existe. */
export interface PiezaNueva { texto: string; sugerencia: string | null }

export type NivelFila = "ok" | "aviso" | "error";
export interface FilaImport {
  fila: number; // número de fila en Excel
  nombre: string; categoria: string; categoriaLabel: string; talla: string; genero: string;
  temporada: string; subcategorias: string[]; ubicacion_id: string | null; ubicacionTexto: string;
  precio: number | null;
  piezas: string[]; piezasNuevas: PiezaNueva[]; ubicacionSugerencias: Sugerencia[];
  errores: string[]; avisos: string[]; nivel: NivelFila;
}

export interface ResultadoLectura {
  errorArchivo?: string;
  filas: FilaImport[];
}

/** Mapea encabezados (orden libre, acentos y mayúsculas indistintos). */
export function mapearEncabezados(head: unknown[]): { indices: Record<string, number>; faltan: string[] } {
  const indices: Record<string, number> = {};
  const norm = head.map(normalizar);
  for (const col of COLUMNAS_IMPORT) {
    const i = norm.indexOf(normalizar(col));
    if (i >= 0) indices[col] = i;
  }
  return { indices, faltan: OBLIGATORIAS.filter((c) => indices[c] === undefined) };
}

export function validarFilas(rows: unknown[][], ctx: ContextoImport): ResultadoLectura {
  if (!rows.length) return { errorArchivo: "El archivo está vacío.", filas: [] };
  const { indices, faltan } = mapearEncabezados(rows[0]);
  if (faltan.length) return { errorArchivo: `Faltan columnas: ${faltan.join(", ")}. Usa el formato descargado.`, filas: [] };

  const cuerpo = rows.slice(1)
    .map((r, i) => ({ r, fila: i + 2 }))
    .filter(({ r }) => r.some((c) => String(c ?? "").trim() !== ""));
  if (!cuerpo.length) return { errorArchivo: "El archivo no tiene disfraces para importar.", filas: [] };
  if (cuerpo.length > MAX_FILAS_IMPORT)
    return { errorArchivo: `El archivo tiene ${cuerpo.length} disfraces. El máximo es ${MAX_FILAS_IMPORT} por archivo; divídelo en partes.`, filas: [] };

  const cel = (r: unknown[], col: string) => (indices[col] === undefined ? "" : r[indices[col]]);
  const ubMap = new Map(ctx.ubicaciones.map((u) => [normalizarRuta(u.path), u.id]));
  const tempMap = new Map(ctx.temporadas.map((t) => [normalizar(t), t]));
  const repetidos = new Map<string, number>();

  const filas = cuerpo.map(({ r, fila }) => {
    const errores: string[] = []; const avisos: string[] = [];
    const sku = String(cel(r, "SKU") ?? "").trim();
    if (sku) errores.push(`SKU: debe ir vacío (el sistema lo asigna). «${sku}» ya es un disfraz existente; la importación solo crea nuevos.`);

    const nombre = normalizar(cel(r, "Nombre"));
    if (!nombre) errores.push("Nombre: es obligatorio.");
    else if (nombre.length > 150) errores.push("Nombre: máximo 150 caracteres.");

    const catTxt = normalizar(cel(r, "Categoría"));
    const cat = ctx.categorias.find((c) => normalizar(c.label) === catTxt || normalizar(c.value) === catTxt);
    if (!catTxt) errores.push("Categoría: es obligatoria.");
    else if (!cat) errores.push(`Categoría: «${catTxt}» no existe. Usa: ${ctx.categorias.map((c) => c.label).join(", ")}.`);

    const tallaTxt = normalizar(cel(r, "Talla"));
    const tallas = ctx.tallas.filter((t) => normalizar(t.valor) === tallaTxt);
    if (!tallaTxt) errores.push("Talla: es obligatoria.");
    else if (!tallas.length) errores.push(`Talla: «${tallaTxt}» no existe.`);
    const genero = tallas.some((t) => normalizar(t.parent) === "ADULTO") || !tallas.length ? "adulto" : "niño";

    const tempTxt = normalizar(cel(r, "Temporada"));
    let temporada = "";
    if (tempTxt) {
      const t = tempMap.get(tempTxt);
      if (!t) errores.push(`Temporada: «${tempTxt}» no existe.`); else temporada = normalizar(t);
    }

    const subcategorias = Array.from(new Set(String(cel(r, "Subcategorías") ?? "").split(",").map(normalizar).filter(Boolean)));

    const ubTxt = normalizarRuta(cel(r, "Ubicación"));
    let ubicacion_id: string | null = null;
    let ubicacionSugerencias: Sugerencia[] = [];
    if (ubTxt && ubTxt !== "SIN ASIGNAR") {
      const ub = resolverUbicacion(ubTxt, ctx.ubicaciones, ubMap);
      ubicacion_id = ub.id;
      ubicacionSugerencias = ub.sugerencias;
      if (!ubicacion_id) errores.push(ub.sugerencias.length
        ? `Ubicación: «${ubTxt}» no existe o no es la última del árbol. Elige una sugerida o copia la ruta desde la hoja «Ubicaciones».`
        : "Ubicación: no existe o no es la última del árbol. Copia la ruta exacta desde la hoja «Ubicaciones».");
    }

    const precioRaw = cel(r, "Precio (S/)");
    let precio: number | null = null;
    if (String(precioRaw ?? "").trim() !== "") {
      const n = typeof precioRaw === "number" ? precioRaw : Number(String(precioRaw).replace(",", "."));
      if (!Number.isFinite(n) || n < 0) errores.push("Precio: debe ser un número mayor o igual a 0.");
      else precio = n;
    } else avisos.push("Sin precio.");

    const pz = parsearPiezas(String(cel(r, "Piezas") ?? ""));
    errores.push(...pz.errores);
    const piezasNuevas = piezasFueraDeCatalogo(pz.piezas, ctx.piezasCatalogo ?? []);

    const clave = `${nombre}|${cat?.value}|${tallaTxt}`;
    repetidos.set(clave, (repetidos.get(clave) ?? 0) + 1);

    return {
      fila, nombre, categoria: cat?.value ?? "", categoriaLabel: cat?.label ?? catTxt, talla: tallaTxt, genero,
      temporada, subcategorias, ubicacion_id, ubicacionTexto: ubTxt, precio,
      piezas: pz.piezas, piezasNuevas, ubicacionSugerencias, errores, avisos,
      nivel: "ok" as NivelFila,
    };
  });

  for (const f of filas) {
    const n = repetidos.get(`${f.nombre}|${f.categoria}|${f.talla}`) ?? 0;
    if (n > 1) f.avisos.push(`Se crearán ${n} unidades con el mismo nombre y talla.`);
    recalcularFila(f);
  }
  return { filas };
}

export function aPayload(filas: FilaImport[]) {
  return filas.map((f) => ({
    fila: f.fila, nombre: f.nombre, categoria: f.categoria, genero: f.genero, talla: f.talla,
    temporada: f.temporada || null, subcategorias: f.subcategorias, ubicacion_id: f.ubicacion_id, precio: f.precio,
    piezas: f.piezas,
  }));
}

/** Avisos que dependen de piezas/ubicación; se recalculan al corregir en la vista previa. */
const AVISOS_DINAMICOS = /^(Sin ubicación|Sin piezas|Pieza nueva)/;
export function recalcularFila(f: FilaImport) {
  f.avisos = f.avisos.filter((a) => !AVISOS_DINAMICOS.test(a));
  if (f.ubicacion_id) f.errores = f.errores.filter((e) => !e.startsWith("Ubicación:"));
  if (!f.ubicacion_id && !f.errores.some((e) => e.startsWith("Ubicación:"))) f.avisos.push("Sin ubicación: podrás asignarla después.");
  if (!f.piezas.length) f.avisos.push("Sin piezas: agrégalas aquí o después en Inventario.");
  for (const p of f.piezasNuevas) f.avisos.push(`Pieza nueva «${p.texto}»: no está en el catálogo${p.sugerencia ? ` (¿quisiste decir ${p.sugerencia}?)` : ""}.`);
  f.nivel = f.errores.length ? "error" : f.avisos.length ? "aviso" : "ok";
}

/** «CAPA, GUANTES (2), MÁSCARA x2» → lista de piezas (una entrada por unidad), en mayúsculas y en orden. */
export function parsearPiezas(texto: string): { piezas: string[]; errores: string[] } {
  const piezas: string[] = []; const errores: string[] = [];
  for (const parte of texto.split(/[,;\n]/)) {
    let t = normalizar(parte);
    if (!t) continue;
    let cant = 1;
    const m = t.match(/^(.*?)\s*(?:\((\d+)\)|X\s*(\d+))$/);
    if (m && m[1]) { t = m[1].trim(); cant = Number(m[2] ?? m[3]); }
    if (!t) continue;
    if (t.length > 80) { errores.push(`Piezas: «${t.slice(0, 20)}…» es muy largo (máximo 80 caracteres).`); continue; }
    if (cant < 1 || cant > MAX_CANTIDAD_PIEZA) { errores.push(`Piezas: «${t}» cantidad entre 1 y ${MAX_CANTIDAD_PIEZA}.`); continue; }
    for (let i = 0; i < cant; i++) piezas.push(t);
  }
  if (piezas.length > MAX_PIEZAS_DISFRAZ) errores.push(`Piezas: máximo ${MAX_PIEZAS_DISFRAZ} por disfraz (hay ${piezas.length}).`);
  return { piezas, errores };
}

function distancia(a: string, b: string) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length];
}

/** Pieza del catálogo más parecida (ignora acentos), o null si ninguna se parece lo suficiente. */
export function sugerirPieza(texto: string, catalogo: string[]): string | null {
  const t = normalizar(texto);
  let mejor: string | null = null; let dMin = Infinity;
  for (const c of catalogo) {
    const n = normalizar(c);
    const d = n.includes(t) || t.includes(n) ? Math.abs(n.length - t.length) * 0.5 : distancia(t, n);
    if (d < dMin) { dMin = d; mejor = c; }
  }
  return mejor && dMin <= Math.max(2, Math.floor(t.length / 3)) ? mejor : null;
}

export function piezasFueraDeCatalogo(piezas: string[], catalogo: string[]): PiezaNueva[] {
  if (!catalogo.length) return [];
  const set = new Set(catalogo.map(normalizar));
  const vistas = new Set<string>();
  return piezas.filter((p) => !set.has(p) && !vistas.has(p) && vistas.add(p))
    .map((texto) => ({ texto, sugerencia: sugerirPieza(texto, catalogo) }));
}

/** Ruta exacta; si no, final único de ruta («PISO 4 > BLOQUE A > SECCION 1»); si no, 3 sugerencias. */
export function resolverUbicacion(txt: string, hojas: { id: string; path: string }[], mapa?: Map<string, string>) {
  const ruta = normalizarRuta(txt);
  const m = mapa ?? new Map(hojas.map((u) => [normalizarRuta(u.path), u.id]));
  const exacta = m.get(ruta);
  if (exacta) return { id: exacta, sugerencias: [] as Sugerencia[] };
  const finales = hojas.filter((u) => normalizarRuta(u.path).endsWith(" > " + ruta));
  if (finales.length === 1) return { id: finales[0].id, sugerencias: [] as Sugerencia[] };
  const items = hojas.map((u) => ({ ...u, normPath: normalizarUbicacion(u.path) }));
  const sugerencias = buscarUbicaciones(items, ruta.replace(/>/g, " ")).slice(0, 3).map(({ id, path }) => ({ id, path }));
  return { id: null as string | null, sugerencias };
}
