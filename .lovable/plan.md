# Contrato 000673 (DJ-000602 · PRUEBAS PRUEBAS 01 · T 12): por qué no llegó el WhatsApp

## Qué pasó
- El contrato 000673 se creó hoy a las 21:52 (hora de Lima). Su envío de reserva a Kommo falló al primer intento (21:53).
- El motivo: **el cliente tiene varias conversaciones (Leads) abiertas en Kommo** y nadie escogió a cuál pertenece este contrato.
- El sistema se detiene a propósito en ese caso, porque no adivina cuál es la conversación correcta. Así evita mandar el contrato al lugar equivocado.
- Sin Lead no se adjunta el PDF, no se guarda la URL y no cambia la etapa. Kommo es quien manda el WhatsApp, así que nunca recibió la orden de mandarlo.
- El envío quedó marcado para que no se reintente solo, y el reintento automático sigue pausado.

## Cómo arreglarlo (cuando lo autorices)
1. Ver solo lectura los Leads abiertos del contacto 76347399 en Kommo y mostrarte cuál corresponde a 000673. Si ninguno corresponde, crear uno nuevo con la referencia «000673».
2. Tú confirmas el Lead.
3. Guardo ese Lead en el contrato y hago un único envío manual controlado, igual que con 000654 y 000655.
4. Reviso que el PDF esté una sola vez, que la URL sea https, que se haya activado la casilla de reserva y que la etapa haya cambiado. Si Kommo no deja registro del mensaje saliente, te digo que la entrega no está confirmada.

## Para que no vuelva a pasar
- Al crear un contrato con un cliente que tiene varios Leads, el formulario debe pedir sí o sí que se escoja uno. Hay que revisar por qué esta vez se confirmó sin elegir, y añadir una prueba para ese caso.

## Lo que no se toca
El reintento automático sigue pausado. No se tocan 000651, 000658, 000649 ni los diez envíos antiguos bloqueados. No se publica nada.
