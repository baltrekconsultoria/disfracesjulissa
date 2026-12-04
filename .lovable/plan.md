# Carga masiva con piezas y ubicaciones

## Objetivo
Que al subir el Excel cada disfraz nuevo quede completo: datos, precio, ubicación y piezas. Sin tocar ningún disfraz existente.

## Lo que verá el usuario

### 1. Formato descargable mejorado
- Dos columnas nuevas al final: «Piezas» y «Cantidad de piezas» no; solo **«Piezas»**, separadas por coma. Ej.: `CAPA, MÁSCARA, PANTALÓN, GUANTES (2)`.
- Un número entre paréntesis indica varias unidades de la misma pieza: `GUANTES (2)` crea 2 piezas.
- La columna «Ubicación» acepta la ruta completa o el **código corto** de la ubicación.
- Hoja 2 «Piezas permitidas»: lista estándar de piezas del catálogo.
- Hoja 3 «Ubicaciones»: todas las ubicaciones finales activas (ruta completa), para copiar y pegar.
- Hoja 4 «Instrucciones»: paso a paso, máximo 1000 disfraces, ejemplo llenado.
- En la hoja principal, menú desplegable (validación de Excel) para Categoría, Talla, Temporada y Ubicación.

### 2. Revisión antes de guardar (vista previa)
- Tabla con columnas nuevas «Piezas» (chips) y «Ubicación» (ruta resuelta en verde o error en rojo).
- Pieza no reconocida: sugerencia «¿Quisiste decir MÁSCARA?» con botón para aceptar, o la opción «Agregar como nueva pieza» (se guarda en mayúsculas).
- Ubicación no encontrada o que no es final (por ejemplo «Breña > Piso 4» sin sección): error con sugerencias de las 3 ubicaciones más parecidas, usando el mismo buscador que ya arreglamos.
- Disfraz sin piezas: aviso amarillo (se puede crear igual), con contador «12 disfraces quedarán sin piezas».
- Acciones rápidas sobre filas seleccionadas: «Asignar ubicación a seleccionados» y «Agregar piezas a seleccionados», para corregir sin volver a editar el Excel.

### 3. Resultado final
- Resumen: «Se crearon 120 disfraces y 640 piezas, 118 con ubicación».
- Si algo falla: no se guarda nada y se listan filas y qué corregir; botón «Descargar errores» (Excel con columna «Qué corregir»).
- Botón «Ver disfraces importados» que abre Inventario filtrado por esa carga.

### 4. Completar después (para los que quedaron sin piezas o ubicación)
- En Inventario, filtro «Importación: sin piezas / sin ubicación».
- Acción masiva sobre seleccionados en Inventario: «Asignar ubicación» y «Agregar piezas» (solo a disfraces en estado Nuevo y sin piezas, para no alterar inventario levantado).

## Reglas que se mantienen
- Solo crea disfraces nuevos; SKU vacío; todo o nada; máximo 1000 por archivo / 5 MB.
- Ubicación debe existir, estar activa y ser final.
- Piezas se crean en estado «Completa», en mayúsculas, en el orden escrito.
- Deshacer la importación (admin) también deja las piezas sin cambio, el disfraz pasa a baja como hoy.
- La acción masiva del punto 4 nunca modifica disfraces con piezas ya registradas ni con actividad.

## Orden de trabajo
1. Formato con hojas de ayuda y menús desplegables.
2. Lectura y validación de piezas y ubicación (con sugerencias) + pruebas.
3. Guardado de piezas dentro de la misma carga todo-o-nada.
4. Vista previa con acciones rápidas y resumen final con descarga de errores.
5. Filtro y acciones masivas en Inventario.
6. Prueba en pantalla con un archivo de ejemplo sin confirmar creación real.

## Detalles técnicos
- `src/lib/importarInventario.ts`: columna opcional «Piezas»; parser `parsearPiezas("CAPA, GUANTES (2)")` → lista; match contra catálogo (taxonomías de piezas o `PIEZAS_VESTUARIO`) con normalización y similitud; ubicación vía `buscarUbicaciones()`. Tope 30 piezas por disfraz.
- RPC `importar_disfraces`: cada fila acepta `piezas jsonb` (array de nombres); inserta en `piezas` (disfraz_id, nombre_pieza, estado_pieza='completa', orden) en la misma transacción; revalida nombres y longitud. Devuelve totales de piezas.
- Nueva RPC `completar_disfraces_masivo(_ids uuid[], _ubicacion_id uuid, _piezas text[])`: solo disfraces activos en estado nuevo, sin piezas y sin movimientos/contratos; registra movimiento y audit_log.
- Plantilla con `write-excel-file` multi-hoja; validación de datos en celdas si la librería lo permite, si no, hojas de referencia.
- Pruebas: parser de piezas, cantidades, ubicación no final, todo-o-nada.

## Optional ideas
- Plantillas de piezas por tipo de disfraz (ej. «Superhéroe estándar») para aplicar con un clic.
