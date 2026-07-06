# Consentimiento de datos: permitir "No autoriza" sin bloquear el contrato

## Contexto legal
Bajo la Ley N° 29733, el tratamiento de datos personales requiere consentimiento **salvo** cuando los datos son necesarios para la **ejecución de una relación contractual** con el titular (Art. 14.5). Por eso, aunque el cliente rechace la cláusula 6, Julissa **sí puede seguir** con el alquiler usando los datos estrictamente para ejecutar el contrato (identificación, entrega, devolución, cobranza). Lo que **no** podrá hacer es usarlos para comunicaciones comerciales / marketing.

Hoy el panel de "Cláusula 6 – Protección de Datos" (paso 2 del wizard) solo tiene el botón "Registrar consentimiento" y bloquea al usuario si el cliente no acepta. Hay que agregar la vía de **rechazo explícito**, registrado y auditable, sin frenar el flujo.

## Cambio propuesto (frontend + un pequeño ajuste de datos)

### 1. `ConsentDatosPanel` en `src/components/alquileres/AlquilerWizard.tsx`
Reemplazar el checkbox único + botón "Registrar consentimiento" por dos opciones tipo radio:

- ○ **Sí, el cliente autoriza** el tratamiento de sus datos personales (cláusula 6).
- ○ **No autoriza.** Se continuará solo para ejecutar el contrato (Art. 14.5 Ley 29733). No se usarán sus datos para comunicaciones comerciales.

Un solo botón **"Registrar respuesta"** habilitado cuando se elija cualquiera de las dos.

Al confirmar:
- Si eligió **Sí** → mismo update de hoy: `acepta_datos_personales = true`, `_at = now`, `_version = CONSENT_DATOS_VERSION`.
- Si eligió **No** → update con `acepta_datos_personales = false`, `_at = now`, `_version = CONSENT_DATOS_VERSION` (queda constancia con fecha de que se le preguntó y rechazó).

Luego llamar `onGranted(updatedCliente)` en ambos casos para que el wizard avance al paso 3.

### 2. Flujo del wizard (mismo archivo)
Actualmente el paso 2 muestra el panel de consentimiento solo si `!cliente.acepta_datos_personales`. Esa condición debe cambiar a:

> "mostrar el panel si aún **no se ha registrado respuesta** (ni aceptada ni rechazada con timestamp)".

Es decir, si `acepta_datos_personales_at` es `null` → pedir respuesta. Si ya tiene timestamp (sea `true` o `false`) → ya se preguntó, no volver a bloquear; mostrar un resumen del estado y permitir continuar.

Los bloques que hoy solo dicen "Consentimiento otorgado" (líneas ~626 y ~652) pasan a mostrar:
- Verde con `ShieldCheck` → "Consentimiento de datos otorgado el dd/mm/yyyy".
- Neutro con ícono de info → "El cliente no autorizó el uso de sus datos para comunicaciones. Se continúa por ejecución del contrato (Art. 14.5 Ley 29733). Registrado el dd/mm/yyyy."

Ambos casos permiten avanzar al paso 3 con normalidad.

### 3. Resumen paso 4 (mismo archivo, línea ~775)
Reemplazar el bloque actual que solo aparece si aceptó, por uno que siempre muestre el estado del consentimiento (aceptado / no aceptado con fecha).

### 4. Contrato PDF — `src/components/alquileres/ContractPDF.ts`
En la cláusula 6 del texto del contrato, imprimir la línea final del consentimiento dinámica:

- Si `acepta_datos_personales = true`: "El CLIENTE **autoriza expresamente** el tratamiento de sus datos personales conforme a la Ley N° 29733."
- Si `acepta_datos_personales = false`: "El CLIENTE **no autoriza** el uso de sus datos personales para comunicaciones comerciales. Los datos se tratarán únicamente para la ejecución del presente contrato (Art. 14.5 Ley N° 29733)."

Firmas, layout, cálculos y demás cláusulas no se tocan.

### 5. Datos
La columna `clientes.acepta_datos_personales` ya existe como boolean nullable, junto con `_at` y `_version`. **No requiere migración.** La semántica pasa a:

- `null` → nunca se le preguntó (o cliente creado antes del cambio).
- `true` → autorizó, con fecha/versión.
- `false` → se le preguntó y rechazó, con fecha/versión.

## Fuera de alcance
- Base de datos, RLS, políticas: sin cambios.
- Otros pasos del wizard, entrega/recepción, dashboard, reportes: sin cambios.
- Marketing / envío de comunicaciones: no existe módulo automatizado hoy, así que no hay que filtrar nada; queda registrado para cuando se implemente.

## Verificación
1. Cliente nuevo → paso 2 muestra las dos opciones. Elegir "No autoriza" → el wizard continúa al paso 3.
2. Cliente con rechazo previo → paso 2 muestra el aviso neutro con fecha y permite continuar sin volver a preguntar.
3. Cliente que acepta → mismo comportamiento actual (verde + continuar).
4. Generar PDF en ambos escenarios y confirmar que la cláusula 6 refleja el texto correcto.

Confirma para pasar a build mode.
