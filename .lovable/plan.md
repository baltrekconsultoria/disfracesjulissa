# Borrar clientes de prueba desde Alquileres

## Regla principal

- Si el cliente tiene **algún alquiler en curso** (reservado, activo, vencido u observado) → **no se puede borrar**. Se explica por qué y se ofrece solo archivarlo.
- Si **todo está en regla** (ningún alquiler en curso) → se permite **borrado de raíz**: se elimina el cliente y todo su rastro operativo (sus contratos, alquileres devueltos o anulados, pagos y registros de envío).
- Alternativa siempre disponible: **archivar** (sale de las listas, el historial queda intacto). Útil para clientes reales con nombre mal escrito que no quieras eliminar.

Solo **Administración** ve estas acciones.

## Qué tendrás

En el buscador de clientes del asistente de alquiler, cada ficha tendrá un menú con:

- **Eliminar definitivamente** — habilitado cuando no hay alquileres en curso. Muestra de antemano qué se va a borrar: "12 contratos, 12 alquileres, 3 pagos".
- **Archivar (ocultar de la lista)** — siempre disponible.

Confirmación obligatoria: ventana con nombre, documento y el resumen de lo que se elimina; hay que escribir el nombre exacto del cliente para activar el botón. Sin deshacer.

## Los duplicados de prueba detectados

Hoy existen estos registros de prueba, todos **sin alquileres en curso**, así que serían borrables de raíz con la nueva opción:

| Nombre | Documento | Contratos / Alquileres |
|---|---|---|
| KEVIN RAMOS BONIFACIO | 72696484 | 12 / 12 |
| KEVIN BONIFACIO | 7894561 | 12 / 15 |
| KEVIN RAMOS | 7894561 | 5 / 6 |
| KEVIN RAMOS | 78986545 | 6 / 6 |
| KEVIN RAMOS 2 | 78945612 | 2 / 2 |

Una vez construida la función, los borro uno por uno desde la misma pantalla y te confirmo el resultado. Quedan fuera los clientes reales.

## Cómo funcionará por dentro

**Nueva función de servidor `admin-delete-cliente`** (la base de datos bloquea el borrado desde la app, por diseño):
- Exige sesión válida y rol `admin`, verificado en servidor.
- Acepta `{ cliente_id, modo: "hard" | "archive" }`.
- Modo `hard`: recuenta en servidor los alquileres en estado `reservado|activo|vencido|observado`; si hay alguno responde 409 con el detalle y no borra nada. Si no hay, borra en orden: `alquiler_pagos` y `kommo_envios` de sus contratos → `contrato_correcciones` → `alquileres` → `contratos` → pone a NULL `kommo_prereservas.cliente_id` → `clientes`. Todo con clave de servicio; 404 si el cliente no existe.
- Modo `archive`: `activo = false` (las consultas ya filtran `activo = true`).
- Devuelve el resumen de filas eliminadas para mostrarlo en pantalla.
- Sin migraciones ni políticas nuevas; los registros de auditoría (`audit_log`) no se tocan.

**Frontend**
- `src/hooks/useClientes.ts`: `useDeleteCliente` y `useArchiveCliente` que invocan la función y refrescan las listas (`clientes`, `cliente-by-dni`, `clientes-by-telefono`, `clientes-by-nombre`, `alquileres`); mensajes claros para 403 / 409 / 404.
- Nuevo `useClienteUsage(clienteId)`: cuenta alquileres totales, alquileres en curso y contratos para habilitar o bloquear la acción y mostrar el resumen.
- `src/components/alquileres/ClientePicker.tsx`: menú de acciones por ficha, envuelto en guard de administrador; el clic en el menú no selecciona al cliente.
- Nuevo `src/components/alquileres/ClienteDeleteDialog.tsx`: confirmación con resumen y campo de escritura del nombre.
- Si el cliente borrado o archivado era el seleccionado en el asistente en curso, se limpia la selección.

**Pruebas**
- Servidor: sin sesión → 401; no admin → 403; cliente con alquiler en curso → 409 y nada borrado; cliente con solo historial cerrado → borrado completo en cascada; `archive` → `activo=false` con historial intacto.
- Frontend: la acción no existe para no administradores; deshabilitada con motivo si hay alquiler en curso; confirmar solo se activa con el nombre exacto.

## Alcance

Sin migraciones SQL, sin tocar Kommo (ni leads ni contactos). El despliegue de la función y la publicación se harán al final, con tu autorización.
