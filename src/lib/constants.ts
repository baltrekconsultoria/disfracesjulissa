export const APP_BASE_URL = "https://disfracesjulissa.lovable.app";

export const MODULES = [
  { key: "dashboard", label: "Dashboard" },
  { key: "inventario", label: "Inventario" },
  { key: "ubicaciones", label: "Ubicaciones" },
  { key: "movimientos", label: "Movimientos" },
  { key: "recepcion", label: "Recepción" },
  { key: "lavanderia", label: "Lavandería" },
  { key: "taller", label: "Taller" },
  { key: "usuarios", label: "Usuarios" },
] as const;

export type ModuleKey = (typeof MODULES)[number]["key"];
