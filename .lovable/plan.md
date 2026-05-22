# Módulo Alquileres + Contrato + Traslados internos

## 1. Resumen funcional

Replica el contrato físico de **Disfraces Comercial Julissa S.A.C.** y resuelve el escenario multi-almacén (Lince ↔ Breña):

- Si el disfraz está en el **mismo almacén** del usuario → contrato directo, salida inmediata, estado `activo`.
- Si está en **otro almacén** → se crea una **Tarea de Traslado Interno** con fecha límite anticipada; el contrato queda `reservado` y se avisa al cliente que estará disponible en N días.
- **Todos los usuarios** (incluido admin) respetan la regla del almacén operativo.

## 2. Base de datos (migración)

### 2.1 Almacén operativo del usuario
- `profiles.almacen_operativo_id uuid` — FK lógica a `ubicaciones.id` (raíz tipo `almacen`).
- Admin lo asigna desde **Usuarios**. Sin almacén operativo, el usuario no puede crear alquileres ni completar traslados.

### 2.2 Parámetros configurables en Catálogos
Se agrega un nuevo `tipo` en la tabla `taxonomias` llamado **`parametro_sistema`** con `parent_valor` = clave y `valor` = valor numérico/texto. Se siembra:
- `traslado_buffer_dias` = `2`

Así, más adelante se editan parámetros desde **Catálogos** sin tocar código.

### 2.3 Tabla `alquileres` – nuevos campos
- `numero_contrato text UNIQUE NOT NULL` — secuencia `contrato_seq START 1`, formato `000001`.
- `actividad text`, `detalles text`.
- `fecha_recoge timestamptz`, `fecha_devuelve timestamptz`.
- `total numeric(10,2)`, `a_cuenta numeric(10,2)` (resta calculada).
- `garantia_tipo text CHECK IN ('dni','brevete','pasaporte','otro')`, `garantia_doc text`.
- `almacen_origen_id uuid`, `almacen_destino_id uuid` — snapshot.
- `requiere_traslado boolean DEFAULT false`.
- `traslado_id uuid` — referencia al traslado generado.

### 2.4 Nueva tabla `traslados` (trazabilidad completa)
```
id, disfraz_id, alquiler_id (nullable),
almacen_origen_id, almacen_destino_id,

-- TRAZABILIDAD DE LOS 3 ROLES
solicitado_por uuid NOT NULL,         fecha_solicitud timestamptz default now(),
trasladado_por uuid,                  fecha_inicio_traslado timestamptz,   -- quien sale con el bulto
recepcionado_por uuid,                fecha_recepcion timestamptz,         -- quien recibe en destino

fecha_limite timestamptz NOT NULL,    -- fecha_recoge - buffer (2 días)
estado enum('pendiente','en_transito','recepcionado','cancelado'),
prioridad enum('alta','media','baja'),
motivo text, notas text,
created_at, updated_at
```

**Reglas de transición de estado:**
- `pendiente` → `en_transito`: requiere `trasladado_por` y `fecha_inicio_traslado`. Inserta `movimientos(tipo='transferencia')` con origen.
- `en_transito` → `recepcionado`: requiere `recepcionado_por` y ubicación destino exacta (leaf node). Actualiza `disfraces.ubicacion_id`, registra movimiento de llegada y, si tiene `alquiler_id`, pasa el alquiler de `reservado` → `activo`.
- `pendiente`/`en_transito` → `cancelado`: si tiene `alquiler_id`, el alquiler también se cancela.

RLS: read para autenticados; write con permiso `traslados:write`. Trigger de auditoría a `audit_log`.

### 2.5 Trigger `fn_validate_alquiler_disponible` (BEFORE INSERT en `alquileres`)
- Disfraz `activo=true` y `estado_alquiler='disponible'`.
- Si `requiere_traslado=true` → estado inicial debe ser `reservado`.
- Si `requiere_traslado=false` → estado inicial debe ser `activo` y `almacen_origen_id` debe coincidir con almacén operativo del usuario.

### 2.6 Permisos
- Agregar a `permissions`: `alquileres:read`, `alquileres:write`, `traslados:read`, `traslados:write`.
- Agregar a `MODULES` en `src/lib/constants.ts`: `alquileres`, `traslados`.

## 3. Flujo

```text
[Usuario en Almacén X crea contrato]
   │
   ▼
[Selecciona disfraz disponible]
   │
 ¿ubicación == X?
   │
 ┌─┴────────────────────────────────────┐
 SÍ                                     NO (ubicación = Y)
 │                                      │
 ▼                                      ▼
 Estado: ACTIVO                         Banner: "Disfraz en Y. Requiere traslado interno."
 Salida inmediata                       Sistema lee buffer (2 días) de Catálogos
 Movimiento: salida                     Calcula fecha mín. recoge = hoy + 2 días
 PDF imprime con fecha hoy              Usuario fija fecha_recoge ≥ mínima
                                        │
                                        ▼
                                        Inserta alquiler ESTADO=reservado
                                        Inserta traslado ESTADO=pendiente
                                        fecha_limite = fecha_recoge - 2 días
                                        solicitado_por = usuario actual
                                        PDF imprime con "Entrega: dd/mm" y nota
                                        │
                                        ▼
                                  [Módulo Traslados — almacén Y]
                                  Operador Y: "Iniciar traslado"
                                  → trasladado_por, ESTADO=en_transito
                                        │
                                        ▼
                                  [Módulo Traslados — almacén X]
                                  Operador X: "Recepcionar"
                                  → recepcionado_por, ubicación destino exacta
                                  → ESTADO=recepcionado
                                  → disfraz.ubicacion_id = nueva
                                  → alquiler.estado = activo
                                        │
                                        ▼
                                  Listo para entrega al cliente en fecha_recoge
```

## 4. Páginas / componentes nuevos

### 4.1 `/alquileres`
- Tabla con N° contrato, cliente, disfraz, almacén, fecha recoge/devuelve, total/a cuenta/resta, estado, badge **"Requiere traslado"**.
- Filtros: estado, almacén, búsqueda, "con traslado pendiente".
- Acciones: Ver, Reimprimir PDF, Cerrar (deriva a Recepción).

### 4.2 Wizard `AlquilerWizard` (Dialog, 4 pasos)
1. **Disfraz**: buscador (solo `disponible`). Cada resultado muestra almacén y badge "MISMO ALMACÉN" o "REQUIERE TRASLADO DESDE Y".
2. **Cliente**: buscador DNI/nombre + alta inline.
3. **Contrato**: actividad, detalles, fecha recoge, fecha devuelve, total, a cuenta, garantía (tipo + doc), notas.
   - Si requiere traslado: alerta visible "Disponible a partir de dd/mm (traslado interno de 2 días)" y `min` de fecha recoge = hoy + buffer.
4. **Vista previa + Confirmar**: render del contrato. Al confirmar:
   - Inserta `alquileres` (trigger asigna N°).
   - Si requiere traslado → inserta `traslados`, vincula `alquiler.traslado_id`.
   - Sin traslado → inserta `movimientos(tipo='salida')`.
   - Genera y abre PDF.

### 4.3 `/traslados`
- Tabs: **Pendientes / En tránsito / Recepcionados / Cancelados**.
- Tarjeta: SKU/nombre, almacén origen → destino, fecha límite con color (rojo vencida, ámbar <24h), N° contrato, cliente, fecha de recoge prometida, **trazabilidad de 3 personas** (solicitó/trasladó/recepcionó) con fechas.
- Acciones:
  - **Iniciar traslado** (en almacén origen, requiere permiso): pasa a `en_transito`, registra `trasladado_por`.
  - **Recepcionar** (en almacén destino, requiere permiso): pide ubicación destino exacta (leaf node), registra `recepcionado_por`, completa.
  - **Cancelar** (admin o quien solicitó).
- Filtros: origen, destino, estado, prioridad, "vencidos".
- Badge en sidebar con total de traslados pendientes vencidos o <24h.

### 4.4 `ContractPDF.tsx`
- `jspdf` + `jspdf-autotable`, A5 horizontal replicando el talonario:
  - Encabezado con razón social, dirección, RUC 20451717368, leyenda "EN 24 HORAS", **N° de contrato**.
  - Bloques cliente, alquiler, totales, actividad, recoge, devuelve.
  - 5 cláusulas legales literales.
  - Pies "Aceptado" / "Recibí Conforme".
- Reutilizable desde el wizard y la lista (reimpresión).

## 5. Integración con otros módulos

| Módulo | Cambio |
|---|---|
| **Inventario / `DisfrazDetail`** | Sección "Contrato activo" con N°, cliente, fecha devuelve. Si hay traslado, muestra su estado y trazabilidad. |
| **Movimientos** | `motivo` enriquecido con `Contrato N° 000001`. Traslado registra movimientos `transferencia` al iniciar y recepcionar. |
| **Recepción** | Muestra el N° de contrato al cerrar el alquiler (la lógica de devolución → lavandería no cambia). |
| **Trazabilidad** | Línea de tiempo incluye contrato, traslado (3 hitos) y devolución. |
| **Usuarios** | Nuevo campo "Almacén operativo" obligatorio para operadores. |
| **Catálogos** | Nuevo tipo `parametro_sistema` con la entrada `traslado_buffer_dias=2` editable. |
| **AppSidebar** | Nuevos items "Alquileres" y "Traslados" (este con badge). |

## 6. Reglas de negocio

- N° contrato secuencial desde **000001**, inmutable.
- Disfraz alquilable solo en `disponible` (trigger).
- Almacén ≠ → traslado obligatorio, fecha recoge ≥ hoy + buffer (configurable, default 2 días).
- Resta = Total − A cuenta; A cuenta ≤ Total.
- Garantía documental obligatoria (cláusula 1).
- Traslado guarda los **3 actores**: solicitante, transportista, receptor — todos con sus fechas.
- Sin almacén operativo asignado → bloqueado para alquilar/transferir.

## 7. Archivos

**Migración:** `supabase/migrations/<ts>_alquileres_traslados.sql`

**Nuevos:**
- `src/pages/Alquileres.tsx`, `src/pages/Traslados.tsx`
- `src/components/alquileres/AlquilerWizard.tsx`, `AlquilerList.tsx`, `DisfrazPicker.tsx`, `ClientePicker.tsx`, `ContractPDF.tsx`
- `src/components/traslados/TrasladosBoard.tsx`, `TrasladoCard.tsx`, `IniciarTrasladoDialog.tsx`, `RecepcionarTrasladoDialog.tsx`
- `src/hooks/useTraslados.ts`, `src/hooks/useParametros.ts`

**Modificados:**
- `src/App.tsx` (rutas `/alquileres`, `/traslados`)
- `src/components/layout/AppSidebar.tsx`
- `src/lib/constants.ts` (`MODULES`)
- `src/hooks/useAlquileres.ts` (nuevos campos + lógica de traslado)
- `src/hooks/useDisfraces.ts` (helper para resolver almacén raíz)
- `src/components/usuarios/UserForm.tsx` (almacén operativo)
- `src/components/inventory/DisfrazDetail.tsx` (contrato activo + traslado)
- `src/components/catalogos/TaxonomiaTable.tsx` (soporte `parametro_sistema`)
- `src/pages/Recepcion.tsx` (mostrar N° contrato)

## 8. Notas técnicas

- Triggers `SECURITY DEFINER` con `search_path=public`.
- `numero_contrato` y `traslados` con auditoría a `audit_log` vía triggers tipo `fn_audit_*_trigger`.
- PDF generado en cliente con `jspdf` (sin servidor).
- Hook `useParametros('traslado_buffer_dias')` lee Catálogos con cache, default 2.
- RLS de `alquileres` se reescribe para usar permisos `alquileres:write` en lugar de `auth.uid() IS NOT NULL`.
