/** Lectura y validación de la carga masiva de disfraces (mismas columnas que la exportación). */

export const MAX_FILAS_IMPORT = 1000;
export const MAX_BYTES_IMPORT = 5 * 1024 * 1024;

export const COLUMNAS_IMPORT = [
  "SKU", "Nombre", "Categoría", "Subcategorías", "Talla", "Temporada",
  "Estado", "Ubicación", "Precio (S/)", "Registrado por",
] as const;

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
}

export type NivelFila = "ok" | "aviso" | "error";
export interface FilaImport {
  fila: number; // número de fila en Excel
  nombre: string; categoria: string; categoriaLabel: string; talla: string; genero: string;
  temporada: string; subcategorias: string[]; ubicacion_id: string | null; ubicacionTexto: string;
  precio: number | null;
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
    if (ubTxt && ubTxt !== "SIN ASIGNAR") {
      ubicacion_id = ubMap.get(ubTxt) ?? null;
      if (!ubicacion_id) errores.push("Ubicación: no existe o no es la última del árbol. Copia la ruta exacta desde la hoja «Ubicaciones».");
    } else avisos.push("Sin ubicación: podrás asignarla después.");

    const precioRaw = cel(r, "Precio (S/)");
    let precio: number | null = null;
    if (String(precioRaw ?? "").trim() !== "") {
      const n = typeof precioRaw === "number" ? precioRaw : Number(String(precioRaw).replace(",", "."));
      if (!Number.isFinite(n) || n < 0) errores.push("Precio: debe ser un número mayor o igual a 0.");
      else precio = n;
    } else avisos.push("Sin precio.");

    const clave = `${nombre}|${cat?.value}|${tallaTxt}`;
    repetidos.set(clave, (repetidos.get(clave) ?? 0) + 1);

    return {
      fila, nombre, categoria: cat?.value ?? "", categoriaLabel: cat?.label ?? catTxt, talla: tallaTxt, genero,
      temporada, subcategorias, ubicacion_id, ubicacionTexto: ubTxt, precio, errores, avisos,
      nivel: "ok" as NivelFila,
    };
  });

  for (const f of filas) {
    const n = repetidos.get(`${f.nombre}|${f.categoria}|${f.talla}`) ?? 0;
    if (n > 1) f.avisos.push(`Se crearán ${n} unidades con el mismo nombre y talla.`);
    f.nivel = f.errores.length ? "error" : f.avisos.length ? "aviso" : "ok";
  }
  return { filas };
}

export function aPayload(filas: FilaImport[]) {
  return filas.map((f) => ({
    fila: f.fila, nombre: f.nombre, categoria: f.categoria, genero: f.genero, talla: f.talla,
    temporada: f.temporada || null, subcategorias: f.subcategorias, ubicacion_id: f.ubicacion_id, precio: f.precio,
  }));
}
