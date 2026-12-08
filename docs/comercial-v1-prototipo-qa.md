# Versión comercial 1: integración y prototipo de QA

La rama temporal integra los cuatro paquetes propuestos sin fusionar los PR originales ni modificar `develop/comercial`. La migración de métricas se renombró en esta integración para evitar una versión duplicada; su contenido funcional se conserva. Las pruebas de ambos paquetes se mantienen en el replay adaptado. La captura Kommo sigue siendo simulada; no se activa un receptor.

El prototipo sólo se muestra para administradores en un servidor de desarrollo local si `VITE_COMERCIAL_QA=true`; está desactivado por defecto. Sus clientes, contratos, segmentos, cambios de cumpleaños y consentimiento viven únicamente en memoria. Al recargar se pierden. El adaptador del prototipo no escribe en ninguna base. El login de la aplicación sigue siendo un componente independiente: para explorar localmente hay que usar exclusivamente una configuración de autenticación QA y nunca credenciales ni URL productivas.

La migración de eventos QA registra finalidad, canal, versión, evidencia, actor y origen; ordena cada combinación de cliente/finalidad/canal mediante secuencia transaccional, serializa las solicitudes con el mismo UUID y devuelve el estado vigente por secuencia. El borrado definitivo también queda bloqueado si hay eventos de este registro. Estos datos no habilitan beneficios ni campañas; no hay textos ni políticas aprobados.

## Pendientes para Lovable y aprobación

- Verificar independientemente paridad de migraciones, extensiones, RLS, secretos, autenticación y despliegue con Lovable Cloud; el replay adaptado no demuestra equivalencia.
- Aprobar finalidad, canal, versión y texto del consentimiento, evidencia, retención y revocación; decidir el tratamiento de la tabla anterior.
- Aprobar segmentos, precedencias, métricas y reglas comerciales; el 10 % y la frecuencia anual son sólo ejemplos de QA.
- Validar React Router, Recharts, Supabase JS y jsPDF con escenarios de navegador reales; build y Vitest no aprueban por sí solos la combinación de dependencias.
- Completar E2E aislado de login/sesión, navegación, alquileres, contratos multidisfraz, PDF, pagos, devoluciones y gráficos, y capturas visuales.
- Medir contención real y buscar ciclos de espera en operaciones concurrentes sobre `kommo_envios`; no retirar bloqueos sin una solución equivalente de integridad.
- Exigir revisión independiente de seguridad y de ambos registros de consentimiento antes de cualquier integración productiva.

La aprobación de la versión exige los cuatro jobs obligatorios del commit exacto, las pruebas de permisos y concurrencia, la regresión E2E indicada y la aprobación de las decisiones anteriores. Nada aquí constituye autorización de publicación.
