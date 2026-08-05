// Helpers para servir imágenes redimensionadas desde el storage del backend
// en lugar de descargar los originales (PNG de ~1.4 MB) en miniaturas.

const OBJECT_PUBLIC = "/storage/v1/object/public/";
const RENDER_PUBLIC = "/storage/v1/render/image/public/";

function toRender(url: string): string | null {
  if (!url || !url.includes(OBJECT_PUBLIC)) return null;
  return url.replace(OBJECT_PUBLIC, RENDER_PUBLIC);
}

/** Miniatura cuadrada recortada (cover). Ideal para listas/tablas. */
export function thumbUrl(url: string | null | undefined, size = 80, quality = 50): string {
  if (!url) return "";
  const base = toRender(url);
  if (!base) return url;
  return `${base}?width=${size}&height=${size}&resize=cover&quality=${quality}`;
}

/** Versión intermedia sin recortar (contain). Para galerías y detalle. */
export function resizedUrl(url: string | null | undefined, width = 800, quality = 70): string {
  if (!url) return "";
  const base = toRender(url);
  if (!base) return url;
  return `${base}?width=${width}&resize=contain&quality=${quality}`;
}
