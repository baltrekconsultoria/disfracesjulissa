# Contrato 000297: qué pasó

## Lo que muestran los datos

El contrato 000297 **sí fue registrado**, pero nunca se completó como contrato formal:

- Creado el 25/06/2026 01:05:06 UTC (20:05 hora Lima del 24/06) por la usuaria **MAYRA BUENDIA**.
- Disfraz: **DJ-000424 — SEÑOR CARA DE PAPA CAPUCHA**.
- Marcado como **devuelto** 82 segundos después (01:06:28). El registro de auditoría solo tiene dos eventos: CREATE (activo) y UPDATE (activo → devuelto).
- Sin total, sin a cuenta, sin medio de pago, sin actividad, sin PDF generado, sin firma ACEPTADO ni RECIBÍ.
- Cliente vinculado: la ficha genérica usada en pruebas (ESTEBAN PEREDA). En ese día, 7 de 8 alquileres creados apuntan a esa misma ficha, y varios se abren y cierran en menos de 5 minutos.

Es decir: no es un contrato perdido ni un borrado; es un **registro de prueba/entrenamiento** hecho antes de que el flujo de montos, PDF y firmas estuviera operativo. En ese periodo hay 221 de 271 alquileres sin total y 77 sin PDF, así que 000297 no es un caso aislado.

## Por qué aparece como "CLIENTE MOSTRADOR"

El backfill histórico de identidades (tabla `contratos`) no pudo recuperar un nombre real desde la auditoría para esos registros antiguos y les asignó el marcador **CLIENTE MOSTRADOR**: 290 de 371 contratos están así, todos anteriores al flujo actual de firmas. La confianza quedó marcada como ALTA, lo cual induce a error: es un valor por defecto, no una identidad verificada.

## Opciones (elige cómo seguir)

1. **No hacer nada** — dejar el registro tal cual, sabiendo que es data de prueba.
2. **Marcar visualmente el legado** — mostrar en la ficha y en la lista una etiqueta "Registro histórico / previo al flujo de contratos" para los alquileres sin PDF ni firmas, y corregir la confianza del snapshot a BAJA cuando el nombre es el marcador CLIENTE MOSTRADOR. Cambio solo de presentación más un ajuste de datos acotado a esos snapshots.
3. **Anular los registros de prueba** — marcar como anulados los alquileres de ese periodo que sean claramente pruebas (misma ficha genérica, cerrados en minutos, sin montos), con motivo "registro de prueba". Requiere una lista revisada y aprobada antes de tocar nada.
4. **Completar 000297 manualmente** — si en realidad correspondió a un alquiler real, registrar cliente, montos y estado correctos.

## Nota técnica

Todo lo anterior sale de consultas de solo lectura sobre `alquileres`, `contratos`, `clientes`, `profiles` y `audit_log`. No se modificó ningún dato.
