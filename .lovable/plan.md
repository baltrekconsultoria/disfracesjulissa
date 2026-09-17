# Borrar clientes de prueba desde Alquileres

## Qué tendrás

En el paso de selección de cliente (y en el buscador de clientes de Alquileres), cada ficha mostrará un menú con dos acciones, visibles **solo para Administración**:

- **Eliminar definitivamente** — disponible únicamente si el cliente nunca tuvo contratos ni alquileres. Borra la ficha de raíz, sin rastro.
- **Archivar (ocultar de la lista)** — para clientes que sí tienen historial. Desaparece del buscador y no se puede volver a elegir, pero sus contratos quedan intactos.

La app decide sola cuál corresponde: si el cliente tiene historial, la opción de borrar aparece deshabilitada con el motivo ("tiene 3 contratos") y solo ofrece archivar.

Confirmación obligatoria antes de borrar: ventana que muestra nombre y documento y exige escribir el nombre del cliente para continuar. Sin deshacer.

Hoy hay 78 clientes registrados; 11 no tienen ningún contrato ni alquiler, así que son los candidatos reales a borrado de raíz.

## Cómo funcionará por dentro

**Nueva función de servidor `admin-delete-cliente`** (la base de datos no permite borrar clientes desde la app, por diseño):
- Exige sesión válida y rol `admin` (verificado en servidor, no en el navegador).
- Acepta `{ cliente_id, modo: "hard" | "archive" }`.
- Modo `hard`: vuelve a comprobar en servidor que no existan filas en `alquileres` ni `contratos` para ese cliente; si existen, responde 409 con el conteo y no borra nada. Antes del `DELETE` pone en NULL `kommo_prereservas.cliente_id` de ese cliente (referencia no contractual). Devuelve 404 si el cliente no existe.
- Modo `archive`: `activo = false` (las consultas actuales ya filtran `activo = true`, así que desaparece del picker sin tocar historial).
- Sin cambios de esquema, sin migraciones, sin políticas nuevas.

**Frontend**
- `src/hooks/useClientes.ts`: hooks `useDeleteCliente` y `useArchiveCliente` que invocan la función y refrescan las listas (`clientes`, `cliente-by-dni`, `clientes-by-telefono`, `clientes-by-nombre`); mensajes claros para 403 / 409 / 404.
- Nuevo hook `useClienteUsage(clienteId)`: cuenta alquileres y contratos del cliente para decidir qué acción habilitar.
- `src/components/alquileres/ClientePicker.tsx`: menú de acciones por ficha envuelto en el guard de administrador; el clic en el menú no debe seleccionar al cliente.
- Nuevo `src/components/alquileres/ClienteDeleteDialog.tsx`: confirmación con nombre + documento, campo de escritura del nombre, y aviso distinto según borrar o archivar.
- Si el cliente borrado/archivado era el seleccionado en el asistente en curso, se limpia la selección.

**Pruebas**
- Servidor: sin sesión → 401; usuario no admin → 403; cliente con contratos en modo `hard` → 409 y sigue existiendo; cliente limpio → borrado; modo `archive` → `activo=false` y contratos intactos.
- Frontend: la acción de borrar no aparece para no administradores; queda deshabilitada con motivo cuando hay historial; el botón de confirmar solo se activa al escribir el nombre exacto.

## Alcance

Sin migraciones SQL, sin tocar Kommo (ni leads ni contactos), sin publicar ni desplegar salvo que lo pidas. El despliegue de la nueva función y la publicación quedan como paso final bajo tu autorización.
