# Carga masiva de disfraces por Excel

## Qué verá el cliente
En Inventario, junto a «Descargar», un botón **«Importar Excel»** que abre un asistente de 3 pasos, al estilo Apple: claro, sin sorpresas, nada se guarda hasta confirmar.

1. **Subir archivo** — arrastrar o elegir un .xlsx. Enlace «Descargar plantilla» (las mismas columnas que la exportación, vacía y con una fila de ejemplo).
2. **Revisar** — tabla con cada fila marcada: Lista (verde), Advertencia (ámbar) o Error (rojo, con el motivo exacto: «Fila 14: Talla "XXL" no existe para Niño»). Resumen arriba: «48 listas · 2 con error». Filtro «Ver solo errores» y botón «Descargar errores» para corregir en Excel y volver a subir.
3. **Confirmar** — «Crear 48 disfraces». Barra de progreso; al terminar, resultado con los SKU nuevos y opción «Imprimir QR» del lote.

## Guía dentro del mismo botón
Al abrir «Importar Excel», antes de subir nada, se muestra:
- **«Descargar formato»**: Excel con las mismas columnas que la exportación, una fila de ejemplo y una segunda hoja «Instrucciones» con qué va en cada columna y los valores válidos (categorías, tallas, temporadas y ubicaciones).
- **Paso a paso** (4 pasos numerados, breves):
  1. Descarga el formato.
  2. Llena una fila por disfraz; deja el SKU vacío.
  3. Guarda como .xlsx y súbelo aquí.
  4. Revisa los errores marcados y confirma.
- **Cantidad máxima visible**: «Hasta 1.000 disfraces por archivo (5 MB)». Si se excede, se avisa antes de procesar.

## Resultado al finalizar
- **Todo subió**: «Se crearon 48 de 48 disfraces» con la lista de SKU.
- **No todo subió**: «Se crearon 0 de 50. Revisa 2 filas» con cada fila, columna y qué corregir, más «Descargar errores» para arreglar en Excel y volver a subir solo esas filas.
- Si falla la conexión a mitad: no se crea nada y se indica volver a intentar.

## Garantía: no afecta lo existente
- Solo crea disfraces nuevos; nunca edita, reemplaza ni borra registros actuales.
- No cambia precios, estados, ubicaciones, contratos, alquileres ni Kommo de disfraces ya existentes.
- La secuencia de SKU continúa normal; los cambios en la base solo agregan (tabla de historial y una columna opcional).

## Columnas (mismo formato que la exportación)
SKU · Nombre · Categoría · Subcategorías · Talla · Temporada · Estado · Ubicación · Precio (S/) · Registrado por

- **SKU**: debe ir vacío; el sistema lo asigna (DJ-000000). Si trae un SKU, la fila se rechaza para no duplicar ni sobrescribir (la importación solo crea, nunca edita).
- **Nombre, Categoría, Talla**: obligatorios.
- **Subcategorías**: separadas por coma; deben existir en las taxonomías.
- **Temporada**: opcional, de la lista existente.
- **Estado**: se ignora; todo ingreso entra como **«Nuevo»**, respetando el ciclo Alta → … → Disponible.
- **Ubicación**: ruta completa como la exporta el sistema («Almacén Lince > Piso 1 > … > Sector D»); debe ser una ubicación final activa. Opcional.
- **Precio (S/)**: opcional, número ≥ 0, sin redondeo.
- **Registrado por**: se ignora; queda registrado quien importa.

## Controles y reglas
- Solo usuarios con permiso de crear en Inventario.
- Todo texto se pasa a MAYÚSCULAS y se limpian espacios.
- Duplicados bloqueados: Nombre + Categoría + Talla ya existente en inventario, o repetido dentro del mismo archivo → error.
- Límites: hasta 1.000 filas y 5 MB por archivo; solo .xlsx; se valida que los encabezados coincidan (acepta orden distinto y mayúsculas/acentos).
- **Todo o nada**: si alguna fila falla al guardar, no se crea ninguna; no quedan lotes a medias.
- Cada importación queda en historial: quién, cuándo, archivo, filas creadas; cada disfraz con auditoría normal y su QR inmutable.
- Opción «Deshacer importación» (solo admin) mientras ningún disfraz del lote haya tenido movimientos (alquiler, traslado, lavandería); se aplica como baja, no borrado.
- Fotos y piezas no se importan; se completan después desde cada disfraz (se avisa en el resultado).

## Impacto
- Inventario: nuevo botón y asistente; contadores se actualizan.
- Ubicaciones: los disfraces aparecen en su ubicación.
- Movimientos/auditoría: un registro por disfraz con referencia al lote.
- QR: impresión por lote reutilizando la etiqueta actual.
- Alquileres, Kommo, precios y contratos: sin cambios.

## Detalles técnicos
- Lectura del Excel en el navegador (`read-excel-file`, pareja de `write-excel-file` ya usado). Validación con zod reutilizando taxonomías, `ubicacionesHoja` y tallas válidas por categoría.
- Nueva tabla `importaciones_inventario` (lote, usuario, archivo, totales, estado) + columna `disfraces.importacion_id` nullable; GRANT + RLS por permiso.
- RPC `importar_disfraces(_lote jsonb)` SECURITY DEFINER: revalida en servidor (permiso, duplicados, ubicación hoja, taxonomías), inserta en una sola transacción, devuelve SKU creados. RPC `revertir_importacion(_id)` solo admin.
- Pruebas: parser/encabezados, mayúsculas, duplicado en archivo, SKU presente rechazado, ubicación inexistente, límite de filas.
- Verificación con Playwright subiendo un archivo de prueba; datos de prueba eliminados tras validar. No se publica sin autorización.
