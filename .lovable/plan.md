# Auditoría técnica (solo análisis, sin cambios)

## 1) Documento del cliente (DNI/CE) — estado actual

Hechos confirmados en código y base de datos:

- Base de datos: `public.clientes.dni` es `text`, sin límite de longitud, **sin CHECK constraints** (la única constraint es la PK). Índice parcial `idx_clientes_dni_activo` sobre `dni` con `activo = true` — es un índice **no único**, así que la unicidad de DNI no está forzada en BD (el manejo de `23505` en `useCreateCliente` de `src/hooks/useClientes.ts` es defensivo, hoy no dispara por DNI).
- Alta desde alquileres — `src/components/alquileres/ClientePicker.tsx`:
  - Input de documento con `inputMode="numeric"`, `maxLength={8}`, y `onChange` que hace `e.target.value.replace(/\D/g, "")` (elimina letras).
  - Validaciones: `dniValido = /^\d{7,8}$/`, `dniFormatoInvalido` con `/^\d{0,8}$/`, y bloqueo al guardar `if (dni && !/^\d{7,8}$/.test(dni))`.
  - Detección de duplicado por DNI vía `useClienteByDni` + bloqueo `dniBloquea` salvo `forzarDuplicado`.
  - El campo de teléfono es el que usa `maxLength={12}`, no el documento.
- Edición — `src/components/alquileres/ClienteEditDialog.tsx`: sin `maxLength`, uppercase automático, y valida con `docValido()` de `src/lib/cliente.ts`:
  - `docValido`: rechaza vacío y `^0+$`; si es solo dígitos exige **exactamente 8**; si es alfanumérico acepta `[A-Z0-9]{8,12}`. Un RUC de 11 dígitos hoy **falla** (es solo dígitos y no tiene 8).
- Reglas de negocio derivadas del documento:
  - `motivosFichaIncompleta` / `clienteCompleto` (`src/lib/cliente.ts`) exigen `nombre`, `docValido(dni)` y teléfono; el wizard usa esto para bloquear el paso a firma.
  - `src/hooks/useClientes.ts`: búsquedas `useClienteByDni` (igualdad exacta, `>= 7` chars), `useClientesByTelefono`, `useClientesByNombre`, y `useClientes(search)` con `or(nombre/dni/telefono ilike)`.
- Puntos de UI/contrato que asumen "DNI":
  - `src/components/alquileres/AlquilerWizard.tsx`: label "DNI" y campo de edición inline (líneas ~733-734), resúmenes "DNI {…}" (660, 685, 829), y paso de `clienteDni` a la firma (969).
  - `src/components/alquileres/FirmaClienteDialog.tsx`: muestra `DNI: {clienteDni}`.
  - `src/components/alquileres/ContractPDF.ts`: `drawClienteBox(..., dni)` imprime la fila con etiqueta `Doc.:` (ya es genérica), mapa de etiquetas de garantía `dni: "DNI"` (518), y defaults `?? "DNI"` para tipo de documento de quien recoge / titular de garantía (814, 847, 856).
  - `src/pages/Recepcion.tsx`: búsqueda por "DNI del cliente" con `ilike` sobre `clientes.dni` (61-68, 264-269) y textos de UI.
  - `src/components/alquileres/EntregaRecibiDialog.tsx`: prellena garantía con `alquiler.clientes.dni` cuando el tipo de garantía es `dni`.
  - Kommo: `supabase/functions/_shared/*` usa el documento para casar contacto/lead (verificar en detalle antes de tocarlo).

Qué habría que tocar para admitir **RUC de 11 dígitos + razón social**, sin estructura nueva si es evitable:

- **Sin tablas ni columnas nuevas estrictamente necesarias** para el número: `clientes.dni` es `text` libre y `clientes.nombre` puede alojar la razón social. Los cambios mínimos serían de validación y etiquetas:
  1. `src/lib/cliente.ts` → `docValido` debe aceptar 11 dígitos (RUC) además de 8 (DNI) y del alfanumérico 8-12 (CE/pasaporte). Es el único punto de verdad usado por edición y por el gate del wizard.
  2. `ClientePicker.tsx` → subir `maxLength` a 11-12, relajar el `replace(/\D/g,"")` si se quiere permitir CE alfanumérico, y sustituir `^\d{7,8}$` por la misma función central `docValido`.
  3. Etiquetas: cambiar "DNI" por "Documento / RUC" en wizard, FirmaClienteDialog, Recepción y placeholders. El PDF ya rotula `Doc.:`, así que no requiere cambio estructural.
- **Solo si se quiere distinguir formalmente persona jurídica** (mostrar "Razón social" y tipo de documento en el contrato, o forzar reglas distintas), se necesitaría estructura nueva: una columna `doc_tipo` (o `razon_social`) en `clientes`. Hipótesis: hoy no existe ese campo — confirmado en el esquema listado de `clientes`.

## 2) Fuente de verdad de "entregables/elegibles" en la firma RECIBÍ

Hechos confirmados:

- **Confirmación (backend del hook)** — `useFirmarRecibi` en `src/hooks/useAlquileres.ts` (líneas 784-809): carga los "hermanos" por `numero_contrato` y considera elegible una fila si:
  1. `firma_recibi` es null,
  2. `estado ∈ ('activo','reservado')`,
  3. no tiene traslado pendiente (`requiere_traslado` con traslado distinto de `recepcionado`), salvo `forzar_traslado_pendiente`.
  Si `ids.length === 0` lanza exactamente `"No hay disfraces elegibles para firmar RECIBÍ en este contrato"`.
- **Modal (contador)** — `ContractSiblings` en `src/components/alquileres/EntregaRecibiDialog.tsx` (469-475) aplica **la misma regla**: `!firma_recibi && ['activo','reservado'].includes(estado)`, y luego descarta los de traslado no recepcionado para el texto `"Una firma cubre los N disfraces entregables"`.
- **Habilitación del botón** — `src/components/alquileres/AlquilerDetailDialog.tsx` (53-59): `modo` se calcula **solo** con `contrato_generado_at` y `firma_recibi`; **no mira `estado`**. Por eso muestra "pendiente_recibi" y el botón "Entregar y firmar RECIBÍ" aunque el alquiler ya no sea elegible. El botón de confirmar del modal solo se deshabilita por firma vacía (`firmaEmpty`), no por elegibilidad.

Verificación del caso #000323 (consulta a la base de datos):

- El contrato 000323 tiene **una sola fila**, disfraz `DJ-000096`, con `estado = 'devuelto'`, `firma_cliente` presente (ACEPTADO), `firma_recibi` null, `requiere_traslado = false`, sin traslados. El disfraz está en `estado_alquiler = 'disponible'`.
- Eso reproduce exactamente lo visto: el detalle lo pinta como ACEPTADO/pendiente de RECIBÍ (porque solo mira las firmas), el contador da **0 entregables** (porque `devuelto` no está en `('activo','reservado')`), y al confirmar salta el error del hook.

Conclusión sobre inconsistencia:

- Entre el **contador del modal** y la **validación al confirmar** no hay inconsistencia: ambos usan la misma regla (`estado` + `firma_recibi` + traslado).
- La inconsistencia real está **aguas arriba**: `AlquilerDetailDialog` habilita el flujo de entrega ignorando `estado`, y el badge de la lista (`src/pages/Alquileres.tsx:273`) usa solo `firma_recibi`. Es decir: hay dos fuentes de verdad distintas — "firmas" para habilitar UI, "estado + firmas + traslado" para ejecutar.
- Hipótesis (no confirmada por logs) sobre **por qué** 000323 quedó en `devuelto` sin RECIBÍ: el trigger `sync_disfraz_alquiler` cierra automáticamente el contrato (`estado = 'devuelto'`, `fecha_devolucion_real = now()`) cuando el disfraz sale del estado `alquilado`. Si alguien cambió el estado del disfraz manualmente en Inventario, o pasó por Recepción/ingreso sin contrato antes de la entrega, el alquiler se marcó devuelto y quedó inelegible. El estado actual del disfraz (`disponible`) es coherente con esa hipótesis, pero no la prueba: haría falta revisar `audit_log`/`movimientos` de ese disfraz.

## 3) Estados de alquiler / disfraz y una acción "Cancelar alquiler"

Hechos confirmados:

- El enum `alquiler_estado` ya incluye `anulado` (añadido en `supabase/migrations/20260814230531_*.sql`), está tipado en `src/hooks/useAlquileres.ts:6` y aparece como opción de filtro (`{ value: "anulado", label: "Anulado" }`, línea 92). El listado **excluye** anulados salvo filtro explícito (`query.neq("estado","anulado")`, líneas 133-134).
- No existe hoy ninguna acción de UI que **escriba** `anulado`: `rg` sobre `src/` no encuentra mutaciones ni botones de anulación. El valor se usó para sanear datos históricos.
- Sincronización de inventario — `sync_alquiler_to_disfraz`: al pasar de `('activo','reservado')` a `('devuelto','perdido','vencido','observado')` libera el disfraz mapeando 1:1 el estado. **`anulado` no está en esa lista**, por lo que anular hoy **no** libera el disfraz: quedaría en `alquilado`/`reservado` sin contrato vigente.
- Bloqueo de doble contrato — `fn_validate_alquiler_disponible` impide crear otro alquiler si existe uno con `estado IN ('activo','reservado')` para ese disfraz, y exige que el disfraz esté en `disponible`/`nuevo` (o venga del bypass). Un disfraz que quede en `alquilado` tras una anulación **no podrá volver a alquilarse** hasta corregirlo a mano.
- Camino inverso — `sync_disfraz_alquiler`: al sacar el disfraz de `alquilado` cierra el contrato como `devuelto` (no como `anulado`).
- Auditoría: `fn_audit_alquileres_trigger` registra los cambios en `audit_log`, así que el historial se conserva sin borrar filas (el borrado ya está denegado por RLS en `alquileres`).

Riesgos de añadir "Cancelar alquiler" → `anulado` (hechos + riesgo derivado):

1. **Inventario colgado**: sin extender `sync_alquiler_to_disfraz` para tratar `anulado`, el disfraz queda bloqueado como `alquilado`/`reservado` y `fn_validate_alquiler_disponible` impedirá nuevos contratos.
2. **Colisión con el trigger inverso**: si la cancelación se hace liberando primero el disfraz, `sync_disfraz_alquiler` marcará el contrato como `devuelto` antes de que se escriba `anulado`; el orden de operaciones importa.
3. **Traslados asociados**: `traslados` con `alquiler_id` quedarían activos; hoy nada los cancela en cascada.
4. **Kommo**: `kommo_envios` y el lead vinculado (`kommo_lead_id`) seguirían apuntando al contrato; no hay lógica de reversión de etapa.
5. **Firmas y PDF**: un contrato con `firma_cliente` ya capturada y PDF enviado no puede "desaparecer"; cancelar debe ser un estado terminal visible, no un borrado — coherente con RLS que ya deniega DELETE.
6. **Reportes/métricas**: `dashboard-metrics` y las vistas de listado tendrían que excluir `anulado` explícitamente para no contaminar totales (el listado principal ya lo hace).

## Separación hechos / hipótesis

- **Hechos** (leídos del repositorio o consultados en la base de datos): tipos y validaciones de documento; ausencia de constraints/unicidad en `clientes.dni`; reglas de elegibilidad idénticas en modal y hook; `modo` del detalle calculado sin `estado`; datos reales del contrato 000323; existencia del enum `anulado` sin escritores en el código; contenido de los triggers `sync_alquiler_to_disfraz`, `sync_disfraz_alquiler` y `fn_validate_alquiler_disponible`.
- **Hipótesis** (no verificadas): la causa concreta por la que 000323 pasó a `devuelto` (probable ejecución del trigger inverso tras un cambio de estado del disfraz); el alcance exacto del uso del documento en las funciones Kommo; que `nombre` sea suficiente para razón social sin campo dedicado.

No se realizó ningún cambio de código, configuración ni datos.
