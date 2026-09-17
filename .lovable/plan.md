# Corrección rigurosa de fechas en Recepción

## Resultado esperado

Para el contrato **000456 / DJ-000604**, Recepción mostrará exactamente:

- **Fecha de salida:** 18/09/2026
- **Devolución esperada:** 21/09/2026

La fecha real guardada fue verificada: `fecha_recoge = 18/09/2026` y `fecha_devuelve = 21/09/2026`. El día 20 aparece porque la pantalla convierte la medianoche UTC a hora de Perú y retrocede un día.

## Cambios

1. Mostrar las fechas calendario sin convertirlas por zona horaria, usando la utilidad segura que ya emplea el detalle del contrato.
2. Separar la matriz en dos columnas contiguas y explícitas:
   - **Fecha de salida**: únicamente la fecha pactada de recojo/salida del cliente.
   - **Devolución esperada**: únicamente la fecha pactada de devolución del contrato.
3. Usar `fecha_devuelve` como fuente de verdad para la devolución esperada. Si falta, mostrar “—”; no sustituirla por otra fecha que pueda inducir a error.
4. Ordenar los pendientes por **Devolución esperada**, de la más próxima a la más lejana, dejando al final los registros sin fecha. Usar salida y contrato solo como desempates estables.
5. Mantener para Devuelto/Observado la fecha real de recepción, sin mezclarla con la fecha esperada.

## Validación

- Añadir pruebas específicas contra el cambio de día por zona horaria: `2026-09-21T00:00:00Z` debe verse siempre como `21/09/2026`.
- Cubrir salida, devolución esperada ausente y orden ascendente.
- Verificar visualmente la fila de DJ-000604 y comprobar tipos y compilación.

## Alcance técnico

Solo se ajustarán la presentación y el orden de Recepción, reutilizando las utilidades de fecha calendario existentes. No se modificarán contratos, fechas guardadas ni datos del sistema.
