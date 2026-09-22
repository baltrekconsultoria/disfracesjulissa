# Una sola firma en la entrega inmediata

En la ventana "Contrato y entrega — el cliente se lo lleva ahora" hoy se piden dos firmas iguales: una para el contrato (ACEPTADO) y otra para la recepción (RECIBÍ). Se unifican en **una sola firma** que vale para ambas cosas, sin perder ningún dato ni validación.

## Qué cambia en pantalla

- Un único recuadro de firma, titulado **"Firma del cliente (contrato y recepción)"**, con el texto: el cliente declara haber leído y aceptado las condiciones del contrato y haber recibido el/los disfraz(ces) en buen estado.
- Un solo botón "Borrar y volver a firmar" y la recomendación de usar la tablet en horizontal.
- La casilla obligatoria **"El cliente acepta los términos y condiciones del contrato"** con el enlace a las cláusulas se mantiene tal cual, justo encima de la firma.
- Todo lo demás (datos del cliente, corregir datos, quién recoge, documentos, garantía documental/efectivo, titular tercero, saldo, traslado) queda igual.
- La ventana queda más corta: menos desplazamiento y menos tiempo por contrato.

## Comportamiento

- Al confirmar, esa misma firma se guarda como firma del contrato y como firma de recepción, así que el PDF sigue mostrando ambas firmas exactamente como hoy.
- Validación: si falta la firma, aviso "Falta la firma del cliente"; si falta la casilla de términos, el aviso actual.
- Solo afecta al caso "El cliente se lo lleva ahora". La ventana de reserva y la de RECIBÍ por separado (cuando recoge después) no cambian.

## Detalle técnico

- `src/components/alquileres/EntregaInmediataDialog.tsx`: se elimina `padRecibi`/`recibiEmpty` y se deja un único `SignaturePad` (`padFirma`). En `handleConfirm` se calcula `const firma = padFirma.current!.toDataURL()` y se envía como `firmaAceptado` y como `recibi.firma_recibi`.
- Sin cambios en hooks, base de datos ni generación de PDF.
- Se actualiza `src/test/entregaInmediata.test.tsx` para firmar una sola vez y comprobar que ambas firmas viajan con el mismo valor; se corre la suite completa, typecheck y build.
