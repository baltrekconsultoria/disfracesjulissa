# Verificar que los PDFs llegaron al lead y al pipeline correcto en Kommo

## Estado real hoy (consultado en la base de datos)

Los 4 envíos de `kommo_envios` (contratos 000378, 000379, 000380 ACEPTADO y RECIBÍ) siguen en
estado `error`, con `kommo_lead_id` y `kommo_file_uuid` vacíos y `enviado_kommo_at` nulo. El último
intento fue hoy 10:30 (Lima) con el mismo fallo `409 part too big, part limit is: 524288`.

Conclusión: **ningún PDF ha llegado todavía a Kommo**, así que hoy no hay nada que validar en el
pipeline. Primero hay que lograr que la subida pase, y después dejar una verificación automática.

Indicio del fallo restante (a confirmar en el primer paso): las partes se envían como `multipart/
form-data` de exactamente 512 KB; el sobre multipart (boundary + cabeceras) hace que el cuerpo real
supere el límite, por lo que Kommo lo rechaza aunque el chunk mida justo el máximo.

## Paso 1 — Cerrar la subida (bloqueante)

- Reducir el tamaño de parte con margen (p. ej. 480 KB) y, si el Files API lo admite, enviar el
  chunk como cuerpo binario en vez de multipart.
- Prueba controlada contra Kommo con el PDF real del contrato 000378 antes de dar nada por bueno,
  leyendo la respuesta de cada parte.

## Paso 2 — Verificación automática de entrega (la respuesta a tu pregunta)

Al terminar cada envío, y no solo al subir, el sistema comprueba contra Kommo:

1. `GET /api/v4/leads/{lead}/files` → confirma que el `file_uuid` del contrato está adjunto al lead.
2. `GET /api/v4/leads/{lead}` → lee `pipeline_id` y `status_id` reales y los compara con los
   configurados (`KOMMO_PIPELINE_ID`, `KOMMO_STAGE_ACEPTADO_ID` / `KOMMO_STAGE_ENTREGADO_ID`).
3. Solo si ambas comprobaciones pasan el envío queda `enviado_kommo`. Si el archivo está pero la
   etapa no coincide, queda como "Enviado, etapa distinta" con el nombre de la etapa real.

Se guarda en el envío: lead, pipeline y etapa verificados, y la fecha de verificación.

## Paso 3 — Cómo lo validas tú, sin entrar a Kommo

En el panel "Contratos pendientes de enviar a Kommo" (módulo Alquileres):

- Columna **Verificado**: Adjunto OK / Etapa OK / Falta.
- Texto legible por envío: "Lead 12345 · Embudo Alquileres · Etapa Contrato aceptado".
- Enlace directo al lead en Kommo para el chequeo visual de una muestra.
- Botón **Verificar ahora**, que revalida contra Kommo los envíos ya marcados como enviados (útil
  si alguien mueve el lead a mano).

## Paso 4 — Reproceso de lo acumulado

Tras el arreglo, los 4 envíos en error se reprocesan con la cola existente reutilizando su PDF
guardado; no se regenera contrato, ni firma, ni número.

## Detalle técnico

- `supabase/functions/_shared/kommo.ts`: `DRIVE_MAX_PART` con margen, envío del chunk sin sobre
  multipart, y nueva `verificarEntrega(cfg, leadId, fileUuid)` que devuelve `{ adjunto, pipelineId,
  statusId, nombreEtapa }`.
- `supabase/functions/_shared/envio-cola.ts`: llamar a `verificarEntrega` antes de marcar
  `enviado_kommo`; si el adjunto no aparece, dejar el envío reintentable.
- Migración: añadir a `kommo_envios` las columnas `kommo_pipeline_id bigint`,
  `kommo_status_id bigint`, `verificado_at timestamptz` (con GRANTs y RLS iguales a las actuales).
- `src/hooks/useKommoEnvios.ts`: incluir los campos nuevos y una mutación `verificarEnvios`.
- `src/components/alquileres/KommoPendientesPanel.tsx` y `KommoEnvioStatus.tsx`: columna/línea de
  verificación, etiqueta de embudo y etapa, enlace al lead y botón "Verificar ahora".
