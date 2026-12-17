# Eliminar las dos fichas del DNI 46783956 para registrarlo desde cero

## Qué se elimina

Las dos fichas con DNI 46783956 y teléfono 975903258, confirmadas como datos de prueba:

| Ficha | Contratos | Disfraces alquilados | Pagos | Envíos WhatsApp registrados |
| - | - | - | - | - |
| ROBERTO ARCHIMBAUD | 15 | 18 | 9 (S/ 955) | 14 |
| ANDRE ARCHIMBAUD RIVERA | 13 | 14 | 12 (S/ 1,175) | 23 |
| Total | 28 | 32 | 21 (S/ 2,130) | 37 |

No tienen promociones usadas, cumpleaños, autorizaciones comerciales, BAJA, inspecciones ni devoluciones pendientes de aviso.

## Pasos

1. Confirmación del respaldo. Antes de borrar, me indicas la fecha y hora del respaldo más reciente en Más → Base de datos → Administrar → Respaldos. Es la única forma de recuperar estos datos.
2. Comprobación previa de solo lectura: que ningún envío de esos contratos esté en cola o en proceso y que los totales coincidan con la tabla de arriba. Si algo difiere, me detengo y te aviso.
3. Liberar los 5 disfraces que figuran alquilados (DJ-000737, DJ-000603, DJ-001065, DJ-001071, DJ-001072): sus 5 contratos abiertos (000496, 000510, 000514, 000515, 000516) se anulan, con lo que el sistema los devuelve solo a «disponible».
4. Borrado en una sola operación, todo o nada: pagos, envíos registrados, contratos, alquileres y las dos fichas. El traslado ya recepcionado que estaba ligado a uno de esos alquileres se conserva, solo pierde el vínculo.
5. Verificación posterior: ninguna fila queda con ese DNI o teléfono; los 5 disfraces aparecen disponibles; el resto del sistema no cambia (989 alquileres y 800 contratos restantes, las 29 exclusiones históricas, las tres tareas programadas y la campaña existente).
6. Te entrego el resultado con los conteos antes y después.

## Qué cambia en el sistema

- Esos 28 contratos y sus S/ 2,130 dejan de aparecer en Alquileres, Recepción, clasificación comercial y reportes de ingresos.
- No se puede deshacer, salvo restaurando el respaldo diario completo, lo que perdería todo lo registrado después de él.
- Los números de contrato borrados no se reasignan a mano; comprobaré en el paso 5 que la numeración siga desde el último contrato existente.

## Qué no se toca

- Kommo: los 20 Leads y el contacto de ese número siguen allí tal cual. No se envía ningún mensaje.
- El historial de auditoría y de movimientos de inventario se conserva.
- Ningún cambio en la aplicación, en V3, V5, V6, promociones ni programaciones.

## Después: registrarlo desde cero (lo haces tú en la app)

1. Crear la ficha nueva con el DNI y el teléfono; al quedar una sola ficha activa con ese número, ya no queda bloqueado por teléfono repetido.
2. Registrar su autorización para promociones: firmando un contrato nuevo con la casilla de WhatsApp marcada, o desde la ficha por el administrador con la evidencia.
3. Lanzar la campaña de prueba solo con ese destinatario. Tras el primer envío, el límite de 30 días impide otra campaña comercial al mismo número.

## Detalles técnicos

- Sin migraciones ni cambios de código; solo cambios de datos sobre filas identificadas por los dos `cliente_id` (`db347b44-…5467` y `5b8d66d6-…761f`).
- Paso 3: `UPDATE alquileres SET estado='anulado'` en las 5 filas `activo`; `sync_alquiler_to_disfraz` pasa el disfraz a `disponible` (no hay otros alquileres abiertos de esos disfraces ni órdenes de lavandería abiertas).
- Paso 4, en un único bloque transaccional y en este orden: `alquiler_pagos` y `kommo_envios` por `numero_contrato`/`cliente_id`, `contrato_correcciones` (0 filas), `traslados.alquiler_id = NULL`, `alquileres`, `contratos`, `clientes`. `fn_bloquear_borrado_con_beneficio` no bloquea porque no hay `promocion_usos`.
- No se usa el botón «Eliminar definitivamente» porque borra por pasos sin transacción.
