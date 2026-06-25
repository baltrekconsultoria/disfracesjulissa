## Objetivo
Hacer los módulos **Traslados** y **Transferencias** más ágiles: vista de lista compacta (no tarjetas), filtro de estado en encabezado, y simplificar Transferencias a solo 3 estados.

## 1. Vista de lista compacta (ambos módulos)

Reemplazar la grid de tarjetas por una **tabla densa** con una fila por traslado/transferencia:

```text
│ Código    │ Disfraz / Items        │ Ruta              │ Estado      │ Fecha │ Acciones │
│ DJ-000238 │ DINOSAURIO CABE… (1)   │ Breña → Lince     │ ●Recep.     │ 24/06 │ ⋯        │
│ TR-000001 │ 3 disfraces            │ Lince → Breña     │ ●Recep.     │ 25/06 │ ⋯        │
```

- Una fila ≈ 40px (vs ~140px actual de la tarjeta) → ~3.5x más densidad.
- Borde izquierdo coloreado según urgencia (rojo/ámbar/normal).
- Badge de estado compacto.
- Botón "Ver detalle" + menú ⋯ al final.
- En móvil (<768px) se mantiene como cards apiladas para evitar scroll horizontal.

## 2. Filtro de estado en encabezado

Quitar los **3 KPI grandes** que ocupan toda la fila y reemplazarlos por un **segmented control / chips** en la barra de filtros junto al buscador:

```text
[📅 30 días] [🔍 Buscar…]  [Todos 17 | Pendientes 0 | Tránsito 0 | Recepcionados 13]
```

- Click en cualquier chip filtra la lista instantáneamente.
- El chip activo se resalta con el color semántico del estado.
- Mantiene visible el conteo de cada estado sin ocupar una fila completa.
- Elimina la duplicación KPI + Tabs (hoy son redundantes).

## 3. Transferencias: solo 3 estados

Hoy maneja 4 estados internos (`pendiente → preparado → en_transito → recepcionado`). Unificar a 3 vistas:

| Vista UI       | Estados DB que agrupa                    |
| -------------- | ---------------------------------------- |
| Pendiente      | `pendiente`, `preparado`                 |
| En tránsito    | `en_transito`                            |
| Recepcionado   | `recepcionado`                           |

- No se altera la BD ni el flujo de firmas (preparado sigue existiendo internamente, solo se agrupa visualmente con pendiente igual que ya hace Traslados).
- El stepper visual del detalle pasa de 4 a 3 pasos.
- `MarcarPreparadoDialog` y `RecepcionarLoteDialog` siguen iguales.

## 4. Detalle de disfraces más corto

En la fila/card resumen ya no se listan piezas. El detalle completo (piezas, ubicaciones, comentarios) sigue disponible al hacer click en "Ver detalle".

## Archivos a modificar
- `src/pages/Traslados.tsx` — reemplazar grid de `TrasladoCard` por tabla; mover filtro de estado al header.
- `src/pages/Transferencias.tsx` — misma transformación + colapsar `preparado` dentro de `pendiente`.
- Nuevos componentes opcionales: `TrasladoRow.tsx`, `TransferenciaRow.tsx` para mantener limpio el JSX.

## Lo que NO cambia
- Hooks (`useTraslados`, `useTransferencias`), lógica de mutaciones, BD, RLS.
- Diálogos de detalle, recepción, preparado, firmas.
- Wizard de nueva transferencia.
- Búsqueda, rango de fechas, cámara QR.
