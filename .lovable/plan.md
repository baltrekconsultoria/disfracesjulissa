# Plan: 3 tickets de Inventario

## Ticket 1 — Filtro «De Baja» no muestra nada (bug)

**Causa confirmada en la base de datos:** al dar de baja un disfraz se marca como inactivo, pero su estado queda como estaba (disponible, devuelto, etc.). El filtro «De Baja» busca el estado `de_baja`, que hoy no tiene ningún disfraz. Hay **41 disfraces dados de baja** (38 disponible, 1 devuelto, 1 observado, 1 alquilado) que nunca aparecen.

**Solución:**
- Al elegir «De Baja», listar los disfraces inactivos (sin importar su estado) y apagar «Solo activos» automáticamente.
- El contador dirá «41 de baja».
- No se modifican datos existentes.
- Prueba automática: elegir «De Baja» consulta inactivos.

## Ticket 2 — Botón «Descargar»

Botón «Descargar» junto a los filtros (donde marcó la foto), con dos opciones: **Excel (.xlsx)** y **PDF**. Descarga **lo que está filtrado en pantalla** (todas las páginas, no solo la visible).

Módulos (según la foto): Inventario, Ubicaciones, Alquileres, Recepción, Lavandería, Taller.

Columnas por módulo:
- Inventario: SKU, nombre, categoría, subcategorías, talla, temporada, estado, ubicación, precio, registrado por.
- Ubicaciones: ruta completa, tipo, cantidad de disfraces.
- Alquileres: N° contrato, cliente, fechas recoge/devuelve, total, a cuenta, saldo, estado, sede.
- Recepción: contrato, disfraz, SKU, salida, devolución esperada/real, estado.
- Lavandería y Taller: disfraz, SKU, ingreso, salida estimada/real, estado, prioridad, tipo de trabajo, comentarios.

El PDF lleva encabezado de Disfraces Julissa, filtros aplicados, fecha/hora (Lima) y usuario. Límite de seguridad: hasta 10.000 filas por descarga.

## Ticket 3 — Ajuste de precios por categoría, subcategoría y temporada

En «Ajustar precios», debajo de Subir/Bajar (donde marcó), tres selectores opcionales:
- **Categoría** (ej. Muñeco, Infantil)
- **Subcategoría** (ej. MARVEL) — varias a la vez
- **Temporada**

Si no se elige nada, sigue aplicando a todo el inventario como hoy. La vista previa muestra cuántos disfraces cambian con esos filtros («Se actualizarán 84 disfraces de MARVEL»). El historial guarda qué filtros se usaron y «Deshacer» sigue revirtiendo exactamente ese lote. Sigue siendo solo para administrador, sin redondeo y sin límite.

Ejemplos del cliente: subir 10% a todo MARVEL; bajar 15% a Muñecos + Infantil.

## Orden de ejecución
1 → 2 → 3, cada uno verificado antes del siguiente. Nada se publica sin su autorización.

## Detalles técnicos
- T1: `useDisfraces.ts` — si `estado === "de_baja"`, usar `.eq("activo", false)` en lugar de filtrar `estado_alquiler`; `InventoryList.tsx` apaga `soloActivos`.
- T2: helper `src/lib/exportar.ts` (xlsx con `xlsx`/SheetJS, PDF con jsPDF + autotable ya en stack), descarga Blob vía `deliverFile`; consulta paginada por lotes de 1000 con los mismos filtros de cada hook; componente `BotonDescargar` reutilizable.
- T3: migración que agrega a `ajustes_precio` columna `filtros jsonb` y nuevas versiones de `previsualizar_ajuste_precio` / `aplicar_ajuste_precio` con parámetros opcionales `_categoria`, `_subcategorias text[]`, `_temporada` (filtro `subcategorias && _subcategorias`). `revertir_ajuste_precio` no cambia (usa el detalle). Pruebas: filtro vacío = todo; MARVEL solo afecta MARVEL; revertir restaura.
