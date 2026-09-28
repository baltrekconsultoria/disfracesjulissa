# Corregir los datos del cliente en un contrato: antes y después de generarlo

## Cómo está hoy
- **Antes de firmar:** ya se puede corregir (botón "Editar datos del cliente" en el paso 4 y "Corregir datos" en la ventana de firma y en la de entrega inmediata).
- **Después de firmar:** el botón del detalle solo corrige la ficha del cliente. El contrato guarda una "foto" fija de nombre/DNI al firmarse, así que **el PDF sigue saliendo con el dato equivocado**. La corrección oficial del contrato existe en el sistema pero no tiene botón (por eso la del 000471 se hizo a mano).

## Qué se va a hacer

### 1. Antes de generar: revisión obligatoria de 5 segundos
- En el paso 4 se muestra un recuadro grande "Verifique con el cliente" con **Nombre, DNI, Teléfono y Dirección** en letra grande y un botón "Editar".
- Casilla obligatoria **"Confirmé nombre y DNI con el documento del cliente"** antes de poder abrir la firma (también en la entrega inmediata). Evita el error sin frenar la atención.
- Aviso si el DNI coincide con otro cliente con distinto nombre ("Este DNI ya pertenece a …").

### 2. Después de generar: botón "Corregir datos del contrato"
En el detalle del contrato, bloque CLIENTE:
- Formulario con nombre, DNI, teléfono, dirección + **motivo** obligatorio (ej. "DNI mal digitado").
- Corrige **a la vez** el contrato firmado y la ficha del cliente, y deja registro de quién, cuándo, antes y después.
- Al guardar: **"¿Generar el PDF corregido?"** → genera el PDF nuevo con número, disfraces, montos y firmas intactos. Si el contrato ya se envió a Kommo, ofrece **reenviar** el archivo corregido.
- Historial visible "Correcciones de este contrato" en el detalle.

### 3. Quién puede corregir
- **Administración:** corrige directamente.
- **Operadores con permiso de Alquileres:** pueden corregir dentro de las primeras 24 h desde la firma (errores de digitación típicos); pasado ese plazo, solo Administración.
- Contratos anulados: no se corrigen.

### 4. Seguridad
No se cambia la firma, el número de contrato, montos ni disfraces. Solo datos de identidad, siempre con motivo y auditoría.

## Detalle técnico
- Migración: ampliar `corregir_identidad_contrato` para aceptar `admin` o `has_permission(uid,'alquileres','write')` si `sellado_at > now() - 24h`; además actualiza `clientes` (nombre/dni/teléfono/dirección) en la misma transacción. Rechaza contratos anulados. `REVOKE` de anon, `GRANT EXECUTE` a authenticated.
- Nuevo `CorregirContratoDialog.tsx` (llama `supabase.rpc`), usado en `AlquilerDetailDialog.tsx` en lugar del `ClienteEditDialog` cuando el contrato ya está sellado; luego `generarContratoPDFByNumero` y reintento de `kommo-send-contrato` opcional.
- Hook `useContratoCorrecciones(numero)` para el historial.
- `AlquilerWizard.tsx` / `EntregaInmediataDialog.tsx`: recuadro de verificación + casilla obligatoria; chequeo de DNI duplicado vía `useClientes`.
- Tests: casilla bloquea firma, diálogo exige motivo ≥10, regla de 24 h en la vista.
