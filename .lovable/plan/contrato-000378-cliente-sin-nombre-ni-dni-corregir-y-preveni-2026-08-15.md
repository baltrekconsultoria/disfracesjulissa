# Contrato 000378: cliente sin nombre ni DNI — corregir y prevenir

## Qué pasó realmente (verificado en la base de datos)

En el audio Juanita cuenta que llenó nombre, DNI y dirección, luego quitó uno de los dos
muñecos, y al volver el contrato ya estaba generado pero sin nombre ni DNI del cliente.

Lo que muestran los datos:

- El contrato **000378** (DJ-000278 SEBASTIAN CANGREJO 1) está asociado al cliente
  `f89eb805…`, un registro que **ya existía desde el 24/03/2026** con `nombre` vacío,
  `dni = 00000000` y teléfono `989098555`.
- Es decir, los datos no se borraron: el asistente terminó apuntando a un **cliente basura
  preexistente** (probablemente encontrado al buscar por teléfono / restaurado desde el
  borrador guardado) en lugar del cliente nuevo que ella estaba escribiendo.
- Hay 4 clientes con datos incompletos en total (`nombre` vacío, DNI de 7 dígitos o
  `00000000`), incluido "CLIENTE MOSTRADOR".

El sistema hoy no impide generar un contrato con un cliente sin nombre ni DNI válido, y una
vez generado no hay forma de corregir esos datos desde la pantalla del contrato.

## Solución propuesta

### 1. Corregir el caso actual (contrato 000378)
Permitir completar los datos del cliente sin rehacer el contrato: el contrato apunta al
cliente por id, así que al corregir la ficha del cliente el contrato y el PDF quedan bien.
Se agrega el botón **"Editar datos del cliente"** en el detalle del contrato (junto al bloque
CLIENTE), que abre un formulario con nombre, DNI, teléfono y dirección y guarda con
`useUpdateCliente`. Al guardar, el contrato se puede **reimprimir** con los datos correctos y
reintentar el envío a Kommo.

### 2. Bloquear la generación de contratos con cliente incompleto
En el paso final del asistente y antes de "Confirmar firma y generar contrato" se valida que
el cliente tenga: nombre no vacío, DNI de 8 dígitos (o CE/pasaporte válido) y teléfono.
Si falta algo, no se genera: se muestra el aviso "Complete los datos del cliente" con acceso
directo a corregirlos ahí mismo.

### 3. Evitar volver a elegir un cliente basura
- En la búsqueda de clientes, los registros con datos incompletos se muestran marcados
  ("Ficha incompleta") y al seleccionarlos se pide completarlos antes de continuar.
- Saneamiento de datos: los 4 clientes incompletos se revisan; los que no tengan contratos
  válidos asociados se desactivan, y los que sí (como el de este caso) quedan pendientes de
  completar desde la UI.

### 4. Borrador del asistente más seguro
Al quitar o cambiar disfraces, el borrador conserva el cliente **que se estaba escribiendo**;
si el borrador tiene un cliente con ficha incompleta, al retomarlo se abre directamente el
paso de cliente en lugar de avanzar al resumen.

## Qué decirle al usuario (Juanita / operadores)

> El contrato 000378 sí quedó bien generado; lo que pasó es que se seleccionó una ficha de
> cliente antigua que estaba vacía (DNI 00000000, sin nombre) en vez del cliente nuevo.
> No hay que anular ni rehacer el contrato: se corrigen los datos del cliente desde el detalle
> del contrato ("Editar datos del cliente"), se guarda, y luego se reimprime el contrato y se
> reenvía por WhatsApp. El número, el disfraz, el monto y la firma ACEPTADO se mantienen.
>
> Para adelante: al registrar un cliente, si al escribir el DNI o el teléfono aparece una
> coincidencia, verificar que la ficha tenga nombre y DNI reales antes de usarla; si aparece
> vacía, completarla en ese momento. El sistema ya no dejará generar contratos con fichas
> incompletas.

## Detalle técnico

- `src/components/alquileres/AlquilerDetailDialog.tsx`: bloque CLIENTE con botón que abre un
  nuevo `ClienteEditDialog` (nombre, DNI, teléfono, dirección) usando `useUpdateCliente`;
  invalidar `["alquiler", id]` al guardar.
- Nuevo `src/components/alquileres/ClienteEditDialog.tsx` (reutilizable también desde el aviso
  de Kommo por celular inválido, que hoy ya pide "Actualizar teléfono").
- `src/components/alquileres/AlquilerWizard.tsx` + `FirmaClienteDialog.tsx`: helper
  `clienteCompleto(cliente)` (nombre, DNI 8 dígitos, teléfono) que bloquea el paso final.
- `src/components/alquileres/ClientePicker.tsx`: badge "Ficha incompleta" en resultados y
  bloqueo al seleccionar hasta completar.
- `src/hooks/useAlquilerDraft.ts`: si `resumen.cliente_id` apunta a ficha incompleta, forzar
  `step` al paso de cliente al restaurar.
- Sin cambios en la integración Kommo ni en el generador de PDF.
