# Corregir garantía del contrato N° 000839 (S/ 158.00 → S/ 150.00)

## Situación actual (verificada)
- Contrato 000839 (RAFAEL MAMANI DIAZ) tiene una sola unidad, con garantía EFECTIVO de **S/ 158.00**.
- El contrato ya tiene las dos firmas (ACEPTADO el 27/10 y RECIBÍ el 28/10).
- Los dos PDF (ACEPTADO y RECIBÍ) ya se guardaron y **ya se enviaron a Kommo** con el monto 158.

## Qué haré
1. Cambiar la garantía del contrato 000839 a **S/ 150.00** en el sistema. El cambio queda registrado en la auditoría con el valor anterior y el nuevo.
2. Revisar que el detalle del contrato y el PDF que se descarga desde la app muestren S/ 150.00.
3. Volver a generar los PDF guardados (ACEPTADO y RECIBÍ) con S/ 150.00 y reemplazar las copias guardadas. Las firmas se conservan.

## Qué NO haré sin tu autorización
- **No reenviaré nada a Kommo.** Los PDF que ya están en Kommo seguirán mostrando 158. Si quieres que el cliente o Kommo reciban la versión corregida, autorízalo aparte.
- No cambiaré otros contratos, montos ni pagos (el total S/ 120 y los pagos quedan igual).

## Detalle técnico
- `UPDATE alquileres SET garantia = 150 WHERE numero_contrato = '000839'` (1 fila, id 319d57e1…); el trigger de auditoría guarda antes/después.
- Regenerar `000839/ACEPTADO.pdf` y `000839/RECIBI.pdf` en almacenamiento con el generador existente, sin tocar `kommo_envios`.
