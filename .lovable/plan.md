
## Simplificar el Alta de Disfraz: Eliminar paso de escaneo QR

### Cambio
Al presionar "Nuevo Disfraz", el formulario se abrira directamente en el paso 1 (Identificacion), sin mostrar primero la pantalla de "Escanear QR Preimpreso".

El flujo quedara asi:

1. Click "Nuevo Disfraz"
2. Formulario de 4 pasos: Identificacion > Ubicacion > Piezas > Condicion
3. Al registrar, se genera el QR automaticamente y se muestra el dialogo de impresion

### Archivos a modificar

**`src/components/inventory/DisfrazForm.tsx`**
- Eliminar el estado `mode` ("qr" | "form") y `preassignedId`
- Eliminar el bloque condicional que muestra el `QRScanner` cuando `mode === "qr"`
- Eliminar la referencia al `preassignedId` en el payload de `handleSubmit`
- Eliminar la importacion de `QRScanner` y el icono `QrCode`
- Eliminar las referencias visuales al QR preasignado en el header y resumen
- El `useEffect` de reset simplemente inicializa el formulario directamente

**`src/components/inventory/alta/QRScanner.tsx`**
- Se puede eliminar este archivo ya que no se usara en ningun lugar

**`src/hooks/useQRCodes.ts`**
- Se puede eliminar este archivo si no se usa en otro lugar (verificare antes de eliminar)

### Detalle tecnico
- En el `useEffect` de reset, cuando es nuevo disfraz, se eliminan las lineas `setMode("qr")` y `setPreassignedId(null)`
- En `handleSubmit`, se elimina el bloque `if (!isEditing && preassignedId) { payload.id = preassignedId; }`
- El componente `QRLabelPrint` que se muestra despues del registro se mantiene intacto
