# Entrega el mismo día: que la firma RECIBÍ nunca se pierda

## Qué se comprobó

- El contrato 000459 está activo, con el contrato ACEPTADO generado, total S/ 100 y S/ 100 a cuenta, **sin firma RECIBÍ registrada**. Por eso la lista lo muestra como "Pendiente RECIBÍ": es correcto, falta la firma de entrega.
- El pago completo no influye en ese estado: son dos cosas distintas (cobro vs. entrega firmada).
- Hoy, al marcar "se lo lleva hoy", el sistema intenta abrir la ventana de entrega una sola vez justo después de crear el contrato. Si esa apertura falla (consulta lenta, error de red, la ventana se cierra sola al cerrarse el asistente), no hay segundo intento y el contrato queda pendiente sin aviso.
- En la lista de alquileres la única acción disponible por fila es "Ver": no existe un botón directo para completar la entrega.

Causa exacta del caso 000459 no confirmada todavía; el primer paso del trabajo es reproducirlo.

## Qué se va a hacer

1. **Reproducir y registrar el fallo**: crear un contrato de prueba con "se lo lleva hoy" en la vista previa y observar si la ventana de entrega se abre; dejar registro del motivo si no lo hace (error de consulta, cierre prematuro, etc.).
2. **Apertura confiable de la entrega**: tras crear el contrato con entrega el mismo día, la ventana de firma RECIBÍ se abre de forma garantizada (espera a que el asistente se cierre, reintenta si la consulta falla). Si aun así no puede abrirse, aparece un aviso rojo con el botón "Registrar entrega" del contrato recién creado, en vez de quedar en silencio.
3. **Aviso insistente**: los contratos marcados como entrega el mismo día que sigan sin firma muestran, en la parte superior de Alquileres, una barra de advertencia con el número de contrato y un botón para completar la firma. Se mantiene hasta que la entrega quede firmada.
4. **Acción directa en la lista**: junto al distintivo "Pendiente RECIBÍ" de cada fila se añade un botón "Entregar" que abre la misma ventana de firma, sin tener que entrar al detalle.
5. **Recordatorio al salir**: si el operador cierra la ventana de entrega sin firmar en un contrato de entrega el mismo día, se le avisa claramente de que el contrato queda pendiente y cómo retomarlo (el avance ya se guarda, eso no cambia).
6. **Contrato 000459**: queda listo para firmar desde el nuevo botón; no se modifican datos a mano.

## Detalles técnicos

- `src/pages/Alquileres.tsx`: `abrirEntregaTrasCrear` pasa a esperar el cierre del asistente y reintentar la consulta (2 intentos con retardo corto) antes de caer al mensaje de fallo; el fallo ahora ofrece acción en el toast. Nueva barra de aviso que consulta los contratos con `contrato_generado_at` no nulo, `firma_recibi` nulo y estado elegible según `esElegibleRecibi`, priorizando los de salida inmediata.
- Marca de salida inmediata: se lee del envío Kommo ya sellado (`extra.salida_inmediata`) o, si no hay, se infiere por `fecha_recoge` del mismo día; no se añaden columnas ni migraciones.
- Nueva columna de acción en la tabla que reutiliza `abrirEntregaRecibi` (misma validación `contarElegiblesRecibi`).
- `src/components/alquileres/EntregaRecibiDialog.tsx`: el texto del diálogo de confirmación de cierre indica que el contrato quedará pendiente de entrega.
- Sin cambios en base de datos, ni despliegues, ni publicación; se validará con pruebas automáticas, tipos y compilación, más una prueba real en la vista previa.
