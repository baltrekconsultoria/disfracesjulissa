# Publicar lo pendiente: app visible + servicios de Kommo

## Qué se verificó antes de proponer esto

- **El sitio real está una versión atrás.** El archivo principal del sitio publicado (disfracesjulissa.lovable.app) contiene funciones antiguas (bandeja de prereservas, enlace de contrato) pero **no** los textos de los últimos cambios ("Cargando…", "Disfraz a pedido", aviso del Lead detectado). O sea: los cambios viven solo en la versión de trabajo.
- **Revisión de seguridad actualizada y sin hallazgos críticos.** El análisis más reciente (hoy 14:59) no reporta nada crítico. Sí arrastra avisos antiguos de permisos de lectura entre usuarios internos (ordenes_taller, traslados, pagos, roles, etc.); no bloquean la publicación y se pueden atacar aparte.
- **Cola de envíos a Kommo:** 189 enviados, 52 en error. De esos 52: 7 ya no se reintentan (6 por celular no válido, 1 sin archivo resuelto) y 45 están marcados "reintentable".
- **Corrección importante a lo que te pregunté:** de esos 45, **44 ya agotaron los 5 intentos permitidos**, así que la tarea de 15 minutos ya no los toca. **Solo 1 envío estaba realmente listo para dispararse**: el contrato **000517** (1 intento, error de respuesta de Kommo). Mi conteo anterior de "45" no aplicaba el tope de intentos; el número real es 1.
- No hay envíos trabados ni pendientes de enviar ahora mismo.

## Lo que se va a hacer, en orden

1. **Congelar el único envío que iba a dispararse solo** (contrato 000517), antes de desplegar. Se marca como "en espera" con una nota dentro de su propio registro, para poder reactivarlo cuando quieras. Al terminar, se comprueba que la cantidad de envíos listos para procesar sea 0.
   - Los 44 envíos que ya agotaron intentos **no se tocan**: tampoco se van a procesar solos.
   - Cualquier contrato nuevo que se firme después de este paso **sí** se enviará con normalidad; el congelado es solo ese registro previo.
2. **Verificar el proyecto completo** antes de publicar: pruebas automáticas (421), revisión de tipos, compilación de la app y revisión de las funciones de Kommo.
3. **Actualizar los servicios de Kommo** cuyo código cambió: validador de Lead, procesador de prereservas, envío de contrato, cola de reintentos, sincronización de Lead, conversión de prereserva y receptor del webhook (este último queda sin uso hasta configurar Kommo).
4. **Publicar la app visible** para que el equipo vea: la ventana única de firma y entrega, "Detalles del disfraz" en el PDF, el aviso "Cargando…" que elimina el mensaje falso de almacén, el alta rápida de disfraz a pedido y el aviso del Lead detectado.
5. **Comprobación final sin dañar nada:**
   - Que el sitio real ya incluya los textos nuevos (se busca en su propio archivo).
   - Que abran `/login`, `/alquileres`, `/alquileres/prereservas`.
   - Que un enlace de contrato inexistente muestre "Contrato no encontrado" y un enlace mal formado dé error de no encontrado.
   - Que la cola no haya cambiado: 000517 sigue "en espera", sin envíos nuevos ni etapas movidas.
6. **Dejar la lista de pendientes al día** (roadmap).

## Qué NO se toca

- Los 44 envíos agotados y los 7 errores definitivos: no se reactivan ni se borran.
- Salesbots, webhook, etapas y campos de Kommo; secretos; plantillas de WhatsApp.
- Datos de clientes, alquileres, contratos, pagos ni firmas.
- El procesamiento automático programado (fase C) sigue apagado.

## Qué queda pendiente fuera de la app

- **Verificación en el navegador con sesión:** necesito un usuario de pruebas con almacén operativo y sus datos guardados como secretos del proyecto; sin eso no puedo recorrer la app ni darte capturas.
- **Kommo:** webhook, etapa "Datos del cliente" y campos personalizados con sus IDs.
- **WhatsApp:** plantillas aprobadas por Meta y reactivar el Salesbot.

## Detalles técnicos

- Congelado: `update public.kommo_envios set reintentable = false, respuesta = respuesta || '{"congelado":true,"motivo":"publicación 2026-10-10"}'` con el mismo filtro que usa la cola (`estado='error'`, `reintentable`, `intentos < 5`, `proximo_intento_at` vencido o nulo), aplicado antes del despliegue y verificado después.
- Despliegue: `kommo-validate-lead`, `kommo-process-inbound`, `kommo-send-contrato`, `kommo-retry-queue`, `kommo-sync-lead`, `kommo-convert-prereserva`, `kommo-inbound` (todas arrastran código compartido modificado).
- Publicación: frente visible con la herramienta de publicación; sin cambio de visibilidad ni de dirección.
- Sin migraciones SQL, sin secretos nuevos, sin llamadas que escriban en Kommo durante la comprobación.
