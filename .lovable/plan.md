

## Plan: Rediseñar módulo Movimientos como vista de trazabilidad (read-only)

Basado en el mockup proporcionado, el módulo Movimientos debe ser una **vista de consulta/trazabilidad**, no un formulario de registro. Los movimientos se generan automáticamente desde los otros módulos (alquileres, lavandería, taller).

### Cambios principales

**1. Página `src/pages/Movimientos.tsx` — Reescribir completamente:**
- Eliminar el dialog de "Registrar Movimiento" y toda la lógica de creación
- Eliminar imports de Dialog, Textarea, Label, useCreateMovimiento, useUbicaciones
- Título: "Registro de Movimientos"
- Agregar botón "Exportar CSV" en la esquina superior derecha
- Agregar barra de búsqueda grande: "Buscar por disfraz, QR..."
- Agregar filtro de tipo (dropdown "Todos los Tipos") + filtro de mes/año (date picker por mes)
- Reordenar columnas de la tabla según mockup: FECHA/HORA, TIPO, DISFRAZ (nombre + SKU), ORIGEN, DESTINO, USUARIO, ESTADO FINAL
- Tipo badges con iconos y colores diferenciados (flechas según tipo)
- Columna ESTADO FINAL: badge mostrando el `estado_general` actual del disfraz
- Disfraz: mostrar nombre en negrita + SKU debajo en gris

**2. Hook `src/hooks/useMovimientos.ts` — Actualizar:**
- Agregar `search` param al query: filtrar por SKU o nombre del disfraz usando `or` con `ilike`
- Agregar `mesAnio` param para filtrar por mes/año (rango de fechas)
- Incluir `estado_general` del disfraz en el select join: `disfraces(sku, nombre, estado_general)`
- Agregar función `exportMovimientosCSV` para descargar datos

**3. Detalles visuales del mockup:**
- Tipo "Salida": icono flecha diagonal arriba + texto rojo
- Tipo "Entrada": icono flecha abajo + texto verde
- Tipo "Mantenimiento" (envio_taller/envio_lavanderia): icono herramienta + texto azul
- Tipo "Transferencia": icono flechas + texto teal
- Estado Final badges: "Alquilado" verde, "Disponible" verde, "repair" gris oscuro, "transit" gris
- Mapear estados a español: disponible→Disponible, no_disponible→No disponible, etc.

**4. Exportar CSV:**
- Función que descarga todos los movimientos filtrados como CSV
- Columnas: Fecha, Tipo, Disfraz, SKU, Origen, Destino, Usuario, Estado

### Archivos afectados
- `src/pages/Movimientos.tsx` — reescritura
- `src/hooks/useMovimientos.ts` — agregar search, filtro mes, estado_general en select, exportCSV

