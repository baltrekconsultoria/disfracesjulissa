# Métricas y clasificación 2A

La función `metricas_comerciales_2a` se calcula bajo demanda como SECURITY INVOKER y sólo para administradores. Evita duplicar datos o introducir recálculos y ejecuta bajo RLS; para grandes volúmenes medir EXPLAIN/índices y evaluar agregados derivados con reconciliación antes de adoptarlos. No se crean ni almacenan segmentos automáticos.

Definición provisional, no aprobada por negocio: una operación es un contrato con al menos un alquiler, sin ninguna fila anulada y con identidad consistente; se agrupa por número. Se usa fecha de creación del contrato en America/Lima; el corte excluye contratos y pagos posteriores pero el estado de anulación es el actual, no reconstrucción histórica. Importe contractual se cuenta una vez sólo si todas las filas tienen el mismo total no nulo; si existe discrepancia el acumulado es NULL y se informa el número incierto. Dinero pagado suma pagos no anulados de esos contratos y no implica conciliación bancaria; excluye pagos anulados sin reconstrucción temporal. Frecuencia anual es número de contratos dividido por días desde la primera operación hasta el corte, anualizado por 365,25; período mínimo de un día. Reglas, concepto de operación, fecha, anulaciones mixtas, devoluciones y qué pagos cuentan requieren aprobación. Ninguna métrica habilita promociones.

El clasificador puro recibe umbrales de quien llama; los valores en tests son ejemplos. En caso de inactividad tiene precedencia, luego VIP y frecuente; sin operaciones es nuevo. Este orden es igualmente ejemplo pendiente. Casos sin métricas coherentes quedan sin clasificar. No persistir resultados hasta aprobar el modelo.

# Kommo 1B — comparación preparatoria

| Alternativa | Seguridad y correlación | Idempotencia y operación | Dependencias/esfuerzo |
|---|---|---|---|
| A Widget Salesbot, JWT y UUID servidor | JWT verifica identidad del widget/Lead; no convierte `data` arbitraria en respuesta firmada. El UUID debe pasar y correlacionarse con la respuesta antes de escribir. | Bandeja durable, fencing y reconciliación de efectos inciertos. Requiere demostrar orden A/B y evitar reintentos ciegos. | Widget/plan compatibles, integración y pruebas del protocolo; esfuerzo alto. |
| B Campos temporales y lectura OAuth | Sin webhook de respuesta confiable; OAuth lee Lead y contacto, pero texto y correlación requieren intento, control de versión y verificación. | Polling, compare-and-set que debe demostrarse con API, expiración, duplicados y conciliación; mayor retención temporal. | Acceso OAuth/campos; depende de capacidades reales de la API; esfuerzo medio-alto. |
| C Registro manual autorizado | Operador valida identidad y registra fecha; no presume evidencia del bot. Permisos y auditoría de cambios necesarios. | No hay entrega automática ni idempotencia distribuida; duplicados y correcciones requieren proceso operativo. | No depende de Salesbot; esfuerzo técnico menor, costo operativo mayor. |

PR #5 es borrador y su receptor permanece cerrado con 503; no constituye captura funcional. La documentación del PR exige demostrar la propagación del UUID antes de habilitar procesamiento. Plan/instalación de widget, alcance OAuth y garantías de orden no están verificados para esta cuenta. CI puede simular JWT válidos/inválidos, claims, URL, expiración, replays, dos intentos, identidad ambigua, orden invertido, latencia, 429, timeout tras efecto y reconciliación; mocks deben bloquear red. Ninguna simulación acredita protocolo real ni autoriza activar integración.

Pendiente decidir alternativa, identidad cliente/contacto, alcance del consentimiento, texto y revocación, reloj 29/02, retención, frecuencia, contratos anulados/mixtos, pagos devueltos y permisos. Nunca usar datos de clientes ni contactar Kommo real en QA.


## Ejecución QA

[Actions 48113888013](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48113888013), commit `8fafafb6309ea9117e1b900fe6f7bf71d0a741b6`: build, 818 unitarias, Edge y base adaptada aprobados. La base comprueba cliente sin operaciones, un contrato con dos disfraces contado una vez, contrato anulado, pagos parciales, fecha de corte y acceso denegado. Los resultados de clasificación se repiten sin persistencia. Los diagnósticos históricos fallan separadamente por las incompatibilidades ya documentadas. Todavía faltan pruebas de pagos anulados, totales inconsistentes, cambios simultáneos y revisión de rendimiento y RLS integral antes de usar en producción.

Fuentes: [Salesbot oficial: widget_request y set_custom_fields](https://developers.kommo.com/docs/salesbot-dp); [PR #5](https://github.com/baltrekconsultoria/disfracesjulissa/pull/5); [configuración de captura en el commit del PR](https://github.com/baltrekconsultoria/disfracesjulissa/blob/70d6937b03c59be0d81bfe60d0a34dc83ab35ffb/docs/kommo-cumpleanos-configuracion.md). La documentación oficial describe `data` arbitraria, por lo que no debe asumirse que JWT firma la respuesta. La garantía de compare-and-set remoto y las capacidades concretas de plan/entorno permanecen sin verificar.
