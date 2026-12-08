# Diseño de promociones 3A

Esta rama contiene únicamente lógica pura y pruebas; no crea promociones, beneficios, reservas persistentes ni descuentos reales. Las reglas no están aprobadas. El 10% durante febrero es sólo un ejemplo de QA. El helper puro compara el mes y el año con un historial simulado; no garantiza unicidad ni persistencia por sí mismo.

Modelo propuesto para una fase posterior: promoción versionada con tipo, valor, vigencia y reglas; beneficio por cliente y período con clave única; reserva vinculada al contrato y solicitud idempotente; consumo, expiración y cancelación como transiciones auditadas. La base debe bloquear la fila del beneficio, verificar elegibilidad y consentimiento vigente, vigencia y acumulación, y registrar consumo y snapshot monetario en una transacción única con el contrato. Crear restricciones únicas de solicitud y beneficio/período y reconciliar efectos externos inciertos fuera de SQL. Ninguno de estos mecanismos transaccionales está implementado aquí; la máquina pura no protege concurrencia ni persiste datos.

Se simula dinero en centavos enteros y redondeo medio hacia arriba; monto fijo se limita al subtotal. La acumulación devuelve la suma de descuentos, por lo que un integrador futuro debe limitarla al subtotal y acordar orden y bases antes de aplicar. Una cancelación simulada sólo termina la reserva; reemisión, vencimiento de reservas, compensación tras consumo, anulación contractual, tratamientos de 29/02 y reversión deben decidirse. No se modifica wizard, pagos ni contratos.

Pendiente: monto/tipo, períodos y zona horaria, alcance por producto y cliente, exclusiones, uso anual, 29/02, reglas de acumulación y precedencia, redondeo, cancelación y reembolso, permisos, auditoría, retención y textos comerciales. El ejemplo de QA no es configuración productiva.


## Matriz de decisiones pendientes

| Tema | Decisión pendiente |
|---|---|
| Elegibilidad | Identidad, consentimiento y segmentos admitidos; excepción de 29/02. |
| Valor y vigencia | Porcentaje o monto fijo, moneda, mes, zonas horarias y límites. |
| Uso y acumulación | Período único, orden, bases, topes y compatibilidades. |
| Ciclo de vida | Vencimiento de reserva, cancelación, devolución y reemisión. |
| Contrato | Snapshot monetario, redondeo, impuestos y correcciones. |
| Operación | Permisos, evidencia, auditoría, retención y conciliación. |

[Actions 48143256136](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48143256136), commit `b38b51020d93fdf95399c0eaf164a5696601bfd5`, aprobó los cuatro jobs. La lógica pura y pruebas no implementan ni garantizan reserva atómica o descuento productivo.
