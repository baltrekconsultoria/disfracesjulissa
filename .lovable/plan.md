
# Plan de QA End-to-End

Ejecutaré una batería de pruebas automatizadas con Playwright contra el preview local, usando la sesión Supabase ya inyectada. Cada flujo genera screenshots paso a paso y captura errores de consola/red. Los resultados se reportan agrupados por módulo con: ✅ OK / ⚠️ Advertencia / ❌ Falla + evidencia.

## Alcance de pruebas

### 1. Inventario
- Listado: filtros (Categoría, Estado, Talla, Ubicación buscable, Subcategorías) — verificar labels y combobox.
- Click en miniatura abre Detalle del disfraz.
- Búsqueda por SKU y por nombre.
- Botón cámara QR aparece en filtro.

### 2. Alquileres (wizard completo)
- Paso 1: selección multi-disfraz (≥2) por SKU y por nombre.
- Paso 2: ClientePicker — ingresar DNI existente debe mostrar banner naranja de duplicado; ingresar DNI nuevo permite crear.
- Paso 3: fechas y precio.
- Paso 4: resumen con tarjetas Cliente/Disfraces/Fechas + PiezasResumen como chips.
- Generar contrato PDF: validar encabezado (N° centrado), tabla de disfraces con marco correcto soportando N filas.
- Firma RECIBÍ única: confirmar que un solo diálogo firma todos los hermanos del contrato y genera 1 movimiento por disfraz.

### 3. Recepción
- Buscar por DNI → resultados agrupados en tarjeta de cliente.
- Recibir 1x1: el disfraz desaparece de la lista, no reaparece al refrescar, filtro DNI se mantiene.
- Verificar que NO se duplica orden de lavandería (idempotencia de `useDevolucionAlquiler`).

### 4. Lavandería
- Buscar disfraz por **nombre** (no solo por SKU) — `DisfrazScanSearch` debe sugerir.
- Buscar por SKU.
- Botón cámara QR abre escáner.
- Completar orden → routing a Inventario o Taller según inspección.

### 5. Taller
- Búsqueda por nombre y SKU (mismo componente).
- Categorías de reparación (15).
- Finalizar orden.

### 6. Transferencias entre almacenes
- Wizard de creación: los 3 modos (Escaneo, Buscador, Ubicación completa) — incluyendo Breña con muchas ubicaciones (regresión del filtro por path).
- Marcar Preparado: checklist de piezas con observaciones `FALTA:` — confirmar que el loop "Maximum update depth" NO regresa.
- Tránsito → Recepción: `VerificarPiezasPopover` con discrepancias `RECEP:`, asignación de ubicación final 1x1, barra de progreso.
- `DisfrazPiezasInline` muestra piezas en lista y detalle.

### 7. Movimientos / Trazabilidad
- Filtros y timeline visual de estados.
- Botón cámara QR.

### 8. Regresión de performance
- Medir tiempos de navegación entre rutas tras lazy-loading.
- Verificar que las consultas cacheadas (ubicaciones, taxonomías, clientes) no se re-disparan al volver a una ruta dentro de 5min.

## Detalles técnicos

- Driver: Playwright headless Chromium, viewport 1280×1800, sesión Supabase restaurada vía `LOVABLE_BROWSER_SUPABASE_*`.
- Scripts bajo `/tmp/browser/qa-e2e/` agrupados por módulo (`01_inventario.py`, `02_alquileres.py`, …).
- Cada script: captura `console.error`, requests con status ≥ 400, screenshots por paso.
- Reporte consolidado al final con tabla módulo / paso / estado / evidencia.

## Política ante hallazgos

- ❌ Fallas críticas (bloquean flujo): pediré confirmación antes de tocar código.
- ⚠️ Advertencias menores (UI/cosmético): las listo en el reporte para que decidas.
- No se modificará código durante el QA salvo que apruebes un fix puntual.

## Entregable

Un único informe en chat con:
1. Resumen ejecutivo (✅/⚠️/❌ por módulo).
2. Detalle de cada hallazgo con screenshot y traza.
3. Recomendaciones priorizadas.
