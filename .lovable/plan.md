# Envío de contratos a Kommo: solución definitiva y a prueba de producción

## Diagnóstico (verificado en la base de datos)

En la cola `kommo_envios` hay **4 envíos registrados y los 4 están en estado `error`**, todos con
el mismo fallo `409 ErrRequestConflict ... part too big, part limit is: 524288` (16, 18 y 19 de
agosto). Es decir: **ningún contrato ha llegado nunca al Drive de Kommo**; no es un caso aislado
del disfraz DJ-000603.

Causa raíz en `supabase/functions/_shared/kommo.ts` (`uploadFile`): el tamaño de cada parte se
toma de `max_part_size` que devuelve la sesión y, si Kommo no lo envía, **se sube el archivo
completo en una sola parte**. Los contratos pesan ~700 KB y el Drive de Kommo rechaza cualquier
parte mayor a 512 KB (524288 bytes). Por eso falla siempre y seguirá fallando con todo contrato
que supere ese peso (prácticamente todos los que llevan fotos/varios disfraces).

## Solución definitiva

### 1. Subida por partes correcta y blindada (raíz del problema)
- Tamaño de parte = **mínimo entre lo que informe la sesión y 512 KB**, nunca el archivo entero.
- Si aun así Kommo responde 409 con `part limit is: N`, se lee ese N del propio mensaje, se
  recrea la sesión y se reintenta una vez con ese tamaño. Queda inmune a que Kommo cambie el
  límite en el futuro.
- Se conserva el flujo oficial: sesión → partes → uuid de versión → resolución del `file_uuid` →
  adjuntar al lead → verificación con GET.

### 2. Reintentos automáticos con criterio (no depender del operador)
- Clasificación de errores: **temporales** (429, 5xx, timeouts, red, 409 de tamaño) → se
  reintentan; **definitivos** (401/403 de credenciales, PDF inválido, celular inválido, lead
  inexistente) → no se reintentan y se muestran como acción pendiente para una persona.
- Reintento con espera creciente (30 s, 2 min, 10 min, 1 h, 6 h) hasta 5 intentos, usando los
  campos `intentos` y `ultimo_intento_at` que ya existen.
- **Reprocesador programado**: una tarea que corre cada 15 minutos toma los envíos `pendiente` o
  `error` reintentables cuya espera ya venció y los vuelve a empujar. Así un contrato firmado un
  sábado por la noche se envía solo, sin que nadie entre al sistema.
- Rescate de envíos colgados: los que lleven más de 15 minutos en `procesando` vuelven a
  `pendiente` (evita que un corte de red los deje bloqueados para siempre).

### 3. Control de peso del PDF antes de subir
- Validación previa: si el PDF supera el máximo de la cuenta Kommo, el envío se marca como error
  definitivo con un mensaje entendible en lugar de intentarlo y fallar en mitad de la subida.
- Las fotos que se incrustan en el contrato se comprimen a un ancho máximo razonable para que el
  archivo se mantenga muy por debajo del límite aunque el contrato tenga varios disfraces.

### 4. Visibilidad para el equipo (que nadie descubra el fallo por casualidad)
- En el detalle del contrato, el bloque "Integración Kommo" muestra siempre estado claro:
  Enviado / Reintentando (con el próximo intento) / Requiere acción (con el motivo en lenguaje
  simple y el botón para resolverlo).
- Los errores técnicos crudos (URLs con tokens, trazas) dejan de mostrarse al usuario; se guardan
  en la cola para diagnóstico.
- **Panel de envíos pendientes** en el módulo de Alquileres: lista de contratos cuyo WhatsApp no
  salió, con filtro por estado y botón de reintento masivo. Es el tablero de control diario.

### 5. Recuperación de lo ya acumulado
- Tras el arreglo, los 4 envíos en error se reprocesan automáticamente en la primera pasada del
  reprocesador (reutilizan el PDF ya guardado; no se regenera nada ni se toca la firma ni el
  número de contrato).
- Se añade una acción de "reenviar" para contratos antiguos que nunca llegaron a encolarse.

### 6. Prevención de casos futuros ya previstos
- **Credenciales vencidas**: el token de Kommo caduca; si aparece 401 el sistema lo marca como
  "credenciales de Kommo vencidas" con aviso explícito en el panel, en vez de fallos silenciosos.
- **Cliente sin celular válido**: se mantiene como advertencia no bloqueante con corrección en
  línea (ya existe) y el envío se reintenta solo al corregirlo.
- **Duplicados**: la subida sigue siendo idempotente por contrato+momento (ACEPTADO / RECIBÍ):
  un reintento nunca genera un segundo PDF ni un segundo adjunto en el lead.
- **Kommo caído**: la cola absorbe la caída; los contratos se firman y entregan igual, y el envío
  se completa cuando el servicio vuelve.
- **Prueba de humo**: al desplegar, se envía un contrato real de prueba y se verifica con el GET
  oficial que el archivo quedó adjunto al lead, para no dar por bueno un envío que no llegó.

## Detalle técnico

- `supabase/functions/_shared/kommo.ts`
  - `DRIVE_MAX_PART = 524288`; `partSize = Math.min(maxPartSesión || DRIVE_MAX_PART, DRIVE_MAX_PART)`.
  - Bucle extraído a `subirPorPartes(partSize)`; captura de `409 /part limit is: (\d+)/` → recrear
    sesión y reintentar una vez con ese tamaño.
  - `clasificarError(err)` → `{ reintentable: boolean, mensajeUsuario: string }`, usado por la
    función de envío para decidir estado y por la UI para el texto mostrado.
- `supabase/functions/kommo-send-contrato/index.ts`: guardar `mensaje_usuario` además del error
  técnico, calcular `proximo_intento_at` con backoff y marcar definitivos sin reintento.
- Nueva edge function `kommo-retry-queue` + cron cada 15 min: rescata `procesando` colgados y
  reencola `pendiente`/`error` reintentables con `intentos < 5` y `proximo_intento_at <= now()`.
- Migración: añadir a `kommo_envios` las columnas `proximo_intento_at timestamptz`,
  `mensaje_usuario text`, `reintentable boolean default true` (con GRANTs y políticas RLS acordes
  a las existentes de la tabla).
- `src/components/alquileres/KommoEnvioStatus.tsx`: usar `mensaje_usuario`, mostrar próximo
  intento y ocultar trazas técnicas.
- Nuevo `src/components/alquileres/KommoPendientesPanel.tsx` + hook sobre `kommo_envios` para el
  tablero de pendientes con reintento masivo.
- `src/components/alquileres/ContractPDF.ts`: compresión de imágenes incrustadas y control de
  tamaño final. Sin cambios en la firma, el número de contrato ni el flujo de alquiler.
