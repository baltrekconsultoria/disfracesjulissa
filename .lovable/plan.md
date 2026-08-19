# Corregir el error 409 de Kommo al subir contratos grandes ("part too big")

## Qué está pasando (verificado)

El PDF del contrato del disfraz DJ-000603 pesa ~722 KB (722312 bytes según el token del error).
En `supabase/functions/_shared/kommo.ts` la subida calcula el tamaño de cada parte así:

- Si la sesión de Kommo devuelve `max_part_size`, usa ese valor.
- Si **no** lo devuelve, envía el archivo entero en una sola parte.

En esta cuenta la sesión no está devolviendo `max_part_size`, así que se intenta subir los 722 KB
de una vez y el Drive de Kommo responde `409 ResourceConflict: part too big, part limit is: 524288`
(512 KB). El contrato queda guardado y firmado; solo falla el envío por WhatsApp.

## Solución

1. **Límite duro de 512 KB por parte.** El tamaño de parte pasa a ser el menor entre lo que
   informe la sesión y 524288 bytes, y nunca el archivo completo. Con eso el PDF de 722 KB se
   sube en 2 partes y deja de dar 409.
2. **Reintento automático si Kommo dice otro límite.** Si aun así llega un 409 con el texto
   `part limit is: N`, se lee ese N del mensaje, se reinicia la sesión de subida y se reintenta
   una vez con partes de ese tamaño. Así queda a prueba de cambios futuros del límite de Kommo.
3. **Mensaje claro en la ficha del contrato.** Si la subida sigue fallando, el aviso en
   "Integración Kommo" se muestra como advertencia (contrato válido, envío pendiente) con el
   botón Reintentar ya existente, en vez del texto técnico crudo del error.
4. **Reintento del contrato afectado.** Tras el cambio, desde el detalle del contrato de
   DJ-000603 se pulsa "Reintentar" y el PDF ya guardado se sube por partes correctamente
   (no se regenera el snapshot ni se altera la firma).

## Detalle técnico

- `supabase/functions/_shared/kommo.ts` → `uploadFile()`:
  `const partSize = Math.min(maxPartValido ?? 524288, 524288)`; bucle de partes sin cambios.
  Nueva constante `DRIVE_MAX_PART = 524288`.
  Envolver el bucle en una función interna `subirPorPartes(partSize)` para poder reintentarla
  una sola vez con el tamaño extraído del detalle del 409 (`/part limit is: (\d+)/`), recreando
  la sesión antes del reintento.
- `src/components/alquileres/KommoEnvioStatus.tsx`: tratar los errores de subida (`Files API`)
  como advertencia ámbar con acción Reintentar, igual que hoy se hace con el celular inválido.
- Sin cambios en base de datos, en `ContractPDF.ts` ni en el flujo de firma.
