## Agregar "Medio de Pago" en el wizard de Alquileres

### Cambios

**1. Base de datos (`alquileres`)**
- Agregar columna `medio_pago text` (nullable).
- Sin CHECK constraint para evitar problemas; la validación se hace en el frontend.

**2. Wizard (`src/components/alquileres/AlquilerWizard.tsx`)**
- Nuevo estado `medio_pago: ""` en `form`.
- Constante `MEDIOS_PAGO = ["TRANSFERENCIA", "VISA", "YAPE", "PLIN", "EFECTIVO"]`.
- En el Paso 3, agregar un `Select` "Medio de Pago *" junto a "A cuenta" (o debajo).
- Validación: requerido para poder avanzar (`canNext` del paso 3).
- Persistir `medio_pago` en los `insert` y `update` a `alquileres` (crear, editar, regenerar).
- Cargar valor en modo edición desde `alquiler.medio_pago`.
- Mostrar en el resumen (Paso 4).

**3. Contrato PDF (`src/components/alquileres/ContractPDF.ts`)**
- Agregar `medio_pago` a `ContractData` y `AlquilerForPDF`.
- Mostrarlo en la fila de montos o como línea adicional bajo "A cuenta" (texto: `MEDIO DE PAGO: <valor>`).

**4. Detalle (`AlquilerDetailDialog.tsx`)**
- Mostrar "Medio de pago" en la vista de detalle si está presente.

### Criterios de éxito
- El Paso 3 muestra el desplegable con las 5 opciones.
- No se puede avanzar sin seleccionarlo en nuevos contratos.
- El valor se guarda, se muestra al editar/ver y aparece en el PDF.
