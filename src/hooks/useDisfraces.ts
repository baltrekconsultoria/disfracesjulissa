import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type DisfrazCategoria = "infantil" | "adulto" | "unisex" | "accesorios" | "otros";
export type DisfrazGenero = "masculino" | "femenino" | "unisex";
export type DisfrazCondicion = "nuevo" | "bueno" | "desgastado" | "dañado";
export type PiezaEstado = "ok" | "dañado" | "perdido" | "en_reparacion";
export type DisfrazEstadoGeneral = "disponible" | "incompleto" | "no_disponible" | "baja"; // deprecated — kept for backward compat
export type DisfrazEstadoAlquiler = "nuevo" | "disponible" | "alquilado" | "reservado" | "devuelto" | "observado" | "perdido" | "vencido" | "de_baja" | "dañado" | "canje";

export type SortColumn = "sku" | "nombre" | "categoria" | "talla" | "estado_alquiler" | "created_at";
export type SortDirection = "asc" | "desc";

export interface Disfraz {
  id: string;
  sku: string;
  nombre: string;
  categoria: DisfrazCategoria;
  subcategoria: string | null;
  genero: DisfrazGenero;
  talla: string | null;
  temporada: string | null;
  condicion_general: DisfrazCondicion;
  ubicacion_id: string | null;
  descripcion: string | null;
  imagen_url: string | null;
  notas: string | null;
  activo: boolean;
  fecha_alta: string;
  deactivated_at: string | null;
  deactivated_reason: string | null;
  created_at: string;
  updated_at: string;
  estado_alquiler: DisfrazEstadoAlquiler;
  precio_alquiler: number | null;
  created_by: string | null;
  categoria_vestuario: string | null;
  subcategorias: string[];
  // Joined
  ubicaciones?: { path: string; nombre: string } | null;
  created_by_profile?: { nombre_completo: string } | null;
}

export interface Pieza {
  id: string;
  disfraz_id: string;
  nombre_pieza: string;
  estado_pieza: PiezaEstado;
  observaciones: string | null;
  orden: number;
  created_at: string;
  updated_at: string;
}

export type DisfrazInsert = Pick<Disfraz, "nombre" | "categoria" | "genero" | "condicion_general"> & {
  id?: string;
  sku: string;
  subcategoria?: string | null;
  talla?: string | null;
  temporada?: string | null;
  ubicacion_id?: string | null;
  descripcion?: string | null;
  imagen_url?: string | null;
  notas?: string | null;
  precio_alquiler?: number | null;
  estado_alquiler?: DisfrazEstadoAlquiler;
  categoria_vestuario?: string | null;
  subcategorias?: string[];
};

export interface FetchParams {
  page: number;
  pageSize: number;
  search?: string;
  categoria?: DisfrazCategoria | "";
  condicion?: DisfrazCondicion | "";
  estadoAlquiler?: DisfrazEstadoAlquiler | "";
  talla?: string;
  ubicacionId?: string;
  soloActivos?: boolean;
  sortBy?: SortColumn;
  sortDir?: SortDirection;
  subcategoriasIn?: string[];
  categoriaVestuario?: string;
}

/** «De Baja» = disfraces inactivos (soft delete), sin importar su estado. */
export function resolverFiltroBaja(p: Pick<FetchParams, "estadoAlquiler" | "soloActivos">): "solo_bajas" | "solo_activos" | "todos" {
  if (p.estadoAlquiler === "de_baja") return "solo_bajas";
  return p.soloActivos !== false ? "solo_activos" : "todos";
}

export async function fetchDisfraces(params: FetchParams) {
    let query = supabase
      .from("disfraces")
      .select("*, ubicaciones(path, nombre)", { count: "exact" });

    const filtroBaja = resolverFiltroBaja(params);
    if (filtroBaja === "solo_bajas") {
      // Dar de baja marca activo=false sin cambiar el estado: se listan
      // los inactivos y, por compatibilidad, los marcados con estado de_baja.
      query = query.or("activo.eq.false,estado_alquiler.eq.de_baja");
    } else if (filtroBaja === "solo_activos") {
      query = query.eq("activo", true);
    }
    if (params.search) {
      const s = params.search.replace(/%/g, "");
      query = query.or(
        `sku.ilike.%${s}%,nombre.ilike.%${s}%,subcategoria.ilike.%${s}%`
      );
    }
    if (params.categoria) {
      query = query.eq("categoria", params.categoria);
    }
    if (params.condicion) {
      query = query.eq("condicion_general", params.condicion);
    }
    if (params.estadoAlquiler && params.estadoAlquiler !== "de_baja") {
      query = query.eq("estado_alquiler", params.estadoAlquiler);
    }
    if (params.talla) {
      query = query.ilike("talla", `%${params.talla}%`);
    }
    if (params.ubicacionId) {
      query = query.eq("ubicacion_id", params.ubicacionId);
    }
    if (params.subcategoriasIn && params.subcategoriasIn.length > 0) {
      query = query.overlaps("subcategorias", params.subcategoriasIn);
    }
    if (params.categoriaVestuario) {
      query = query.eq("categoria_vestuario", params.categoriaVestuario);
    }

    const sortBy = params.sortBy ?? "created_at";
    const ascending = (params.sortDir ?? "desc") === "asc";

    const from = params.page * params.pageSize;
    const to = from + params.pageSize - 1;

    const { data, error, count } = await query
      .order(sortBy, { ascending })
      .range(from, to);

    if (error) throw error;

    // Resolve created_by profile names
    const rows = data as Disfraz[];
    const creatorIds = [...new Set(rows.map((r) => r.created_by).filter(Boolean))] as string[];
    if (creatorIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, nombre_completo")
        .in("id", creatorIds);
      if (profiles) {
        const map = Object.fromEntries(profiles.map((p) => [p.id, p.nombre_completo]));
        rows.forEach((r) => {
          if (r.created_by && map[r.created_by]) {
            r.created_by_profile = { nombre_completo: map[r.created_by] };
          }
        });
      }
    }

    return { data: rows, count: count ?? 0 };
}

export function useDisfraces(params: FetchParams) {
  return useQuery({
    queryKey: ["disfraces", params],
    queryFn: () => fetchDisfraces(params),
    placeholderData: (prev) => prev,
  });
}

export function useDisfraz(id: string | null) {
  return useQuery({
    queryKey: ["disfraz", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("disfraces")
        .select("*, ubicaciones(path, nombre)")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data as Disfraz;
    },
  });
}

export function usePiezas(disfrazId: string | null) {
  return useQuery({
    queryKey: ["piezas", disfrazId],
    enabled: !!disfrazId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("piezas")
        .select("*")
        .eq("disfraz_id", disfrazId!)
        .order("orden");
      if (error) throw error;
      return data as Pieza[];
    },
  });
}

export interface HermanaUnidad {
  id: string;
  sku: string;
  estado_alquiler: DisfrazEstadoAlquiler;
  condicion_general: DisfrazCondicion;
  ubicacion_id: string | null;
  ubicaciones?: { path: string; nombre: string } | null;
}

/**
 * Hermanas = unidades físicas idénticas (mismo nombre + categoría + categoría_vestuario + talla + género)
 * que están activas. Incluye el propio disfraz en el resultado.
 */
export function useHermanas(disfraz: Disfraz | null) {
  return useQuery({
    queryKey: [
      "hermanas",
      disfraz?.nombre,
      disfraz?.categoria,
      disfraz?.categoria_vestuario ?? null,
      disfraz?.talla ?? null,
      disfraz?.genero,
    ],
    enabled: !!disfraz,
    staleTime: 30_000,
    queryFn: async () => {
      let q = supabase
        .from("disfraces")
        .select("id, sku, estado_alquiler, condicion_general, ubicacion_id, ubicaciones(path, nombre)")
        .eq("activo", true)
        .eq("nombre", disfraz!.nombre)
        .eq("categoria", disfraz!.categoria)
        .eq("genero", disfraz!.genero);

      if (disfraz!.categoria_vestuario) q = q.eq("categoria_vestuario", disfraz!.categoria_vestuario);
      else q = q.is("categoria_vestuario", null);

      if (disfraz!.talla) q = q.eq("talla", disfraz!.talla);
      else q = q.is("talla", null);

      const { data, error } = await q.order("sku");
      if (error) throw error;
      return data as unknown as HermanaUnidad[];
    },
  });
}

export function useCreateDisfraz() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (disfraz: DisfrazInsert) => {
      const { data, error } = await supabase
        .from("disfraces")
        .insert(disfraz)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      toast.success("Disfraz registrado exitosamente");
    },
    onError: (e: any) => {
      if (e?.code === "23505" || e?.message?.includes("idx_disfraces_unique_active")) {
        toast.error("No se pudo registrar: ya existe un disfraz activo con el mismo nombre, categoría y talla. Verifica los datos e intenta de nuevo.");
      } else {
        toast.error("Error al registrar: " + e.message);
      }
    },
  });
}

export function useUpdateDisfraz() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Disfraz> & { id: string }) => {
      // Strip joined virtual fields before update
      const { ubicaciones: _u, created_by_profile: _p, ...cleanUpdates } = updates as any;
      const { data, error } = await supabase
        .from("disfraces")
        .update(cleanUpdates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },

    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["disfraz"] });
      toast.success("Disfraz actualizado exitosamente");
    },
    onError: (e: Error) => {
      toast.error("Error al actualizar: " + e.message);
    },
  });
}

export function useSoftDeleteDisfraz() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string }) => {
      const { error } = await supabase
        .from("disfraces")
        .update({ activo: false, deactivated_at: new Date().toISOString(), deactivated_reason: reason || null })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["disfraz", vars.id] });
      toast.success("Disfraz dado de baja");
    },
    onError: (e: Error) => {
      toast.error(e.message.replace(/^No se puede dar de baja: /, "No se puede dar de baja. "));
    },
  });
}

export function useReactivateDisfraz() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("disfraces")
        .update({ activo: true, deactivated_at: null, deactivated_reason: null })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ["disfraces"] });
      qc.invalidateQueries({ queryKey: ["disfraz", id] });
      toast.success("Disfraz reactivado");
    },
    onError: (e: Error) => {
      toast.error("Error al reactivar: " + e.message);
    },
  });
}

export function useCreatePieza() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pieza: Omit<Pieza, "id" | "created_at" | "updated_at">) => {
      const { data, error } = await supabase.from("piezas").insert(pieza).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["piezas", vars.disfraz_id] });
      toast.success("Pieza agregada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useUpdatePieza() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Pieza> & { id: string }) => {
      const { data, error } = await supabase.from("piezas").update(updates).eq("id", id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["piezas"] });
      toast.success("Pieza actualizada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export function useDeletePieza() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, disfrazId }: { id: string; disfrazId: string }) => {
      const { error } = await supabase.from("piezas").delete().eq("id", id);
      if (error) throw error;
      return disfrazId;
    },
    onSuccess: (disfrazId) => {
      qc.invalidateQueries({ queryKey: ["piezas", disfrazId] });
      toast.success("Pieza eliminada");
    },
    onError: (e: Error) => toast.error("Error: " + e.message),
  });
}

export const CATEGORIAS: { value: DisfrazCategoria; label: string }[] = [
  { value: "vestuario" as DisfrazCategoria, label: "Vestuario" },
  { value: "muñeco" as DisfrazCategoria, label: "Muñeco" },
  { value: "otros" as DisfrazCategoria, label: "Otros disfraces (a pedido)" },
];

// Solo para tipo Vestuario: clasificación temática
export const CATEGORIAS_VESTUARIO: string[] = [
  "ANIMALES",
  "ANIME",
  "ARTICULOS",
  "COMIDAS",
  "DEPORTE",
  "DIBUJOS ANIMADOS",
  "DISNEY",
  "INFANTIL",
  "NATURALEZA",
  "PELICULA",
  "PROFESIONES",
  "SEXY",
  "SUPERHEROES Y VILLANOS",
  "VIDEOJUEGOS",
];

// Solo para tipo Vestuario: subcategorías (multi-selección)
export const SUBCATEGORIAS_VESTUARIO: string[] = [
  "ACCION",
  "AQUAMAN",
  "AVATAR",
  "BATMAN",
  "CAPITÁN AMÉRICA",
  "CELDA",
  "DC",
  "DEADPOOL",
  "DEMON SLAYER",
  "DISNEY",
  "DRAGON BALL",
  "FLASH",
  "HEMAN",
  "HEROES EN PIJAMAS",
  "HOMBRE ARAÑA",
  "JOVENES TITANES",
  "LA FABRICA DE CHOCOLATE",
  "LINTERNA VERDE",
  "LOS 4 FANTÁSTICOS",
  "LOS INCREIBLES",
  "LOS PADRINOS MAGICOS",
  "MARVEL",
  "MAX STEEL",
  "METEORO",
  "MIRACULOUS",
  "MORTAL KOMBAT",
  "MUJER MARAVILLA",
  "NARUTO",
  "ONE PIECE",
  "POKEMON",
  "POWER RANGER",
  "RANMA 1/2",
  "SHAZAM",
  "STAR WARS",
  "SUPER CHICA",
  "SUPERMAN",
  "THOR",
  "THUNDERCATS",
  "TORTUGAS NINJAS",
  "UP",
  "VENGADORES",
  "WAKANDA",
  "X-MEN",
];

// Para tipo Muñeco: categorías (lista legacy que se usaba antes como "subcategoría" de muñeco)
export const CATEGORIAS_MUNECO: string[] = [
  "ANIMADOS",
  "ANIMALES",
  "ANIME",
  "BAILE",
  "BIBLICOS",
  "BRASILEROS",
  "BRUJAS",
  "CANTANTES",
  "CHAVO DEL 8",
  "CIRCO",
  "CONEJOS",
  "CORAZONES",
  "CUENTOS",
  "DEPORTES",
  "EGIPCIOS",
  "FRUTAS Y VERDURAS",
  "GITANOS",
  "GRIEGOS",
  "HADAS",
  "HAWAIANOS",
  "HEROES DE LA PATRIA",
  "MEDIVAL",
  "MUÑECOS PERUANOS",
  "NAVIDAD",
  "PAISES",
  "PAYASOS",
  "PELICULA",
  "PIRATAS",
  "PRINCESAS",
  "PROFESIONES",
  "SEXY",
  "SIRENAS",
  "SUPERHEROES",
  "TERROR",
  "TIPICOS",
  "VENECIANOS",
  "VILLANOS",
  "VIRREYNAL",
];

// Subcategorías de Muñeco: por definir
export const SUBCATEGORIAS_MUNECO: string[] = [];

// Solo para tipo Vestuario: lista de piezas predefinidas (orden alfabético)
export const PIEZAS_VESTUARIO: string[] = [
  "ANTIFAZ", "BATA", "BLUSA", "BODY", "BONBACHA", "BOTAS", "BRAZALETE",
  "CABEZA", "CALZON / TRUZA", "CAMISA", "CAPA", "CAPUCHA", "CASACA", "CASCO",
  "CHALECO", "CHAQUETA", "CODERA", "COLA", "COLET / LAZO", "COLLAR", "COLLARIN",
  "CORBATA", "CORREA", "CORREAJE", "CORSET", "CUERPO", "DRAPEADO", "ENTERIZO",
  "ESCARPINES", "FAJA", "FALDA", "GARGANTILLA", "GORRO", "GUANTES", "HOMBRERAS",
  "MASCARA", "MAYA / PANTALONETA", "MITONES", "MUSLERA", "OVEROL", "PALCA",
  "PANTALON", "PAÑOLETA", "PECHERA", "POLO", "PUÑERA", "PUÑERA DE BOBOS",
  "SACO", "SHORT", "SOBRE FALDA", "SOMBRERO", "SPANDEX", "TIRANTE", "TOCADO",
  "TOP", "TRENZAS", "TUNICA", "TUTU", "VESTIDO", "VINCHA", "ZAPATOS",
];



export const SUBCATEGORIAS: string[] = [
  "ANIMADOS",
  "ANIMALES",
  "ANIME",
  "BAILE",
  "BIBLICOS",
  "BRASILEROS",
  "BRUJAS",
  "CANTANTES",
  "CHAVO DEL 8",
  "CIRCO",
  "CONEJOS",
  "CORAZONES",
  "CUENTOS",
  "DEPORTES",
  "EGIPCIOS",
  "FRUTAS Y VERDURAS",
  "GITANOS",
  "GRIEGOS",
  "HADAS",
  "HAWAIANOS",
  "HEROES DE LA PATRIA",
  "MEDIVAL",
  "MUÑECOS PERUANOS",
  "NAVIDAD",
  "PAISES",
  "PAYASOS",
  "PELICULA",
  "PIRATAS",
  "PRINCESAS",
  "PROFESIONES",
  "SEXY",
  "SIRENAS",
  "SUPERHEROES",
  "TERROR",
  "TIPICOS",
  "VENECIANOS",
  "VILLANOS",
  "VIRREYNAL",
];

export const TEMPORADAS: string[] = [
  "28 DE JULIO",
  "CARNAVAL",
  "HALLOWEEN",
  "NAVIDAD",
  "PRIMAVERA",
  "SAN VALENTIN",
  "SEMANA SANTA",
];

export const GENEROS: { value: DisfrazGenero; label: string }[] = [
  { value: "adulto" as DisfrazGenero, label: "Adulto" },
  { value: "niño" as DisfrazGenero, label: "Niño" },
];

export const TALLAS_POR_GENERO: Record<string, string[]> = {
  adulto: ["XS", "S", "M", "L", "XL", "XXL"],
  niño: ["1", "2", "4", "6", "8", "10", "12", "14", "16"],
};

export const CONDICIONES: { value: DisfrazCondicion; label: string }[] = [
  { value: "nuevo", label: "Nuevo" },
  { value: "bueno", label: "Bueno" },
  { value: "desgastado", label: "Desgastado" },
  { value: "dañado", label: "Dañado" },
];

export const PIEZA_ESTADOS: { value: PiezaEstado; label: string }[] = [
  { value: "ok", label: "OK" },
  { value: "dañado", label: "Dañado" },
  { value: "perdido", label: "Perdido" },
  { value: "en_reparacion", label: "En Reparación" },
];


export const ESTADOS_ALQUILER: { value: DisfrazEstadoAlquiler; label: string }[] = [
  { value: "nuevo", label: "Nuevo" },
  { value: "disponible", label: "Disponible" },
  { value: "alquilado", label: "Alquilado" },
  { value: "reservado", label: "Reservado" },
  { value: "devuelto", label: "Devuelto" },
  { value: "observado", label: "Observado" },
  { value: "perdido", label: "Perdido" },
  { value: "vencido", label: "Vencido" },
  { value: "de_baja", label: "De Baja" },
  { value: "dañado", label: "Dañado" },
  { value: "canje", label: "Canje" },
];
