# Plan: Mejoras al módulo de Traslados

Objetivo: trazabilidad granular del traslado físico de cada disfraz (piezas, comentarios por rol, estados intermedios) y uso de ubicaciones temporales para administrar la mercadería en movimiento.

---

## 1. Ver detalle del disfraz desde la tarjeta de traslado

- Agregar botón **"Ver disfraz"** (icono `Eye`) en `TrasladoCard` (`src/pages/Traslados.tsx`).
- Abre un `Dialog` reutilizando el componente existente `DisfrazDetail`, cargando el disfraz por `traslado.disfraz_id` con un hook puntual (`useDisfrazById`) ya disponible en `useDisfraces`.
- En la vista se muestran las **piezas/accesorios** del disfraz (ya implementado vía `PiezasList`), para que quien empaca/transporta valide qué debe acompañar la prenda.
- Añadir checklist imprimible de piezas dentro del diálogo de detalle del traslado (sólo lectura, marca visual de "verificado al empacar / al recibir").

## 2. Nuevos estados intermedios para mejor trazabilidad

Estado actual: `pendiente → en_transito → recepcionado | cancelado`.

Nuevo flujo propuesto (enum `traslado_estado`):

```
pendiente
 → preparado          (empacado en origen, piezas verificadas)
 → en_transito        (salió físicamente del almacén origen)
 → en_destino         (llegó al almacén destino, aún sin ubicar)
 → recepcionado       (asignado a ubicación final)
 → cancelado
```

Cada transición registra:
- `usuario` que ejecuta (ya existe para 3 roles; se añaden `preparado_por`, `recibido_en_destino_por`).
- `timestamp` de la transición.
- Movimiento en `movimientos` (extender trigger `fn_traslado_aplicar_recepcion`).

## 3. Comentarios por rol (envía / transporta / recibe)

Nueva tabla `traslado_comentarios` para no sobrecargar el campo `notas`:

| Campo | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `traslado_id` | uuid FK | |
| `rol` | enum (`solicitante`, `preparador`, `transportista`, `receptor_destino`, `recepcionista_final`) | |
| `user_id` | uuid | quién comentó |
| `comentario` | text | |
| `created_at` | timestamptz | |

- Modal "Iniciar / Recepcionar / Marcar preparado" pide un comentario opcional que se guarda con el rol correspondiente.
- En la tarjeta del traslado, sección "Historial" con cada comentario, rol, autor y fecha (read-only, en cadena — ningún rol puede editar el anterior).

## 4. Ubicaciones temporales para administrar traspasos

- Crear automáticamente bajo cada almacén una ubicación de sistema **"EN TRÁNSITO"** (`tipo='sector'`, flag nuevo `es_sistema=true` para no permitir borrarla ni editarla desde UI).
- Cuando un traslado pasa a `preparado`: mover `disfraces.ubicacion_id` a la ubicación temporal `EN TRÁNSITO` del almacén **origen**.
- Cuando pasa a `en_destino`: mover a la ubicación temporal `EN TRÁNSITO` del almacén **destino**.
- Cuando pasa a `recepcionado`: se asigna a la ubicación final (flujo actual).
- Beneficio: en cualquier momento, el módulo de Ubicaciones / Inventario muestra cuántos disfraces están "en movimiento" y dónde físicamente se encuentran.

## 5. Vista mejorada en `/traslados`

- Tarjeta del traslado con **stepper visual** (5 estados) en lugar de un solo badge.
- Botones contextuales según estado actual: "Marcar preparado", "Iniciar transporte", "Confirmar llegada", "Recepcionar (ubicar)".
- Cada acción abre un mini-dialog con campo de comentario obligatorio/opcional.
- Filtros adicionales: por almacén origen/destino y por usuario responsable.

## 6. Detalles técnicos

**Migraciones SQL:**
1. Alterar enum `traslado_estado` añadiendo `preparado`, `en_destino`.
2. `ALTER TABLE traslados` añadir `preparado_por`, `fecha_preparado`, `recibido_en_destino_por`, `fecha_recibido_destino`.
3. `ALTER TABLE ubicaciones` añadir `es_sistema boolean default false`.
4. Crear tabla `traslado_comentarios` + RLS (select autenticados, insert quien tenga permiso `traslados.write` o sea participante) + GRANTs.
5. Backfill: por cada almacén existente, insertar hijo `EN TRÁNSITO` con `es_sistema=true`. Trigger `AFTER INSERT ON ubicaciones WHERE tipo='almacen'` que cree el nodo temporal.
6. Refactor `fn_traslado_aplicar_recepcion` para manejar las nuevas transiciones y mover el disfraz a la ubicación temporal correcta en cada paso.

**Frontend:**
- `useTraslados.ts`: nuevos mutations (`useMarcarPreparado`, `useConfirmarLlegada`) y campos extra en `Traslado`.
- Nuevo `useTrasladoComentarios(trasladoId)` con realtime opcional.
- `TrasladoCard` rediseñada con stepper + botón "Ver disfraz" + colapsable "Comentarios".
- Nuevo `TrasladoDetailDialog` que agrupa disfraz, piezas, historial de comentarios y línea de tiempo.

**Reutilización:** `DisfrazDetail`, `PiezasList`, `Stepper` (se puede armar con `Badge` + iconos `lucide` `Package`, `Truck`, `MapPin`, `CheckCircle2`).

## 7. Fuera de alcance (siguiente iteración, sólo nombrar)

- Notificaciones push/email a receptor cuando un traslado llega a `en_destino`.
- Exportar guía de remisión PDF.
- Foto del empaque adjunta al comentario (requiere bucket de storage).

---

¿Procedo con esta estructura, o quieres ajustar el flujo de estados (p. ej. omitir `preparado` o `en_destino`) o el modelo de comentarios antes de implementar?
