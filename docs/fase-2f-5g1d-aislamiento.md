# 2F-5G.1D — Camino mínimo de corrección fuera de producción

## A. Git Sync: no verificable desde el agente

La documentación oficial establece que el agente no puede consultar conexión Git Sync, repositorio, estado o rama sincronizada. No se puede afirmar ni conexión ni ausencia. Proveedor, propietario, nombre, URL, rama sincronizada y presencia remota de `d4d7051` quedan **no verificados**. Las referencias locales son almacenamiento interno de Lovable, no evidencia de un repositorio externo. HEAD local observado: `8838fd5`; la rama local de edición no identifica la sincronizada. No se realizaron commits, cambios de rama o conexiones.

Paso manual mínimo: abrir **Project settings → Git**, consultar la tarjeta existente y comunicar proveedor, propietario/nombre, URL, rama y estado (sin tokens). Verificar `d4d7051` en el historial del proveedor si hay conexión. No pulsar conectar/desconectar ni cambiar la rama.

## B–C. Método viable y dependencia concreta

No hay entorno aislado materializado y verificado en esta fase. La alternativa mínima no depende de Git: en un plan de pago, **Project settings → Git → Download codebase**, o **Download codebase** al pie del árbol del editor. La disponibilidad de ese control en esta cuenta no se comprobó. Exportar no exporta datos: no descargar la base productiva.

Procedimiento para una autorización posterior:

1. Descargar el ZIP oficial y extraerlo fuera del proyecto Lovable, en una carpeta independiente. No copiarlo de vuelta al proyecto principal ni usar un draft/duplicado como sustituto de aislamiento.
2. Inspeccionar entradas, incluidas ocultas, antes de usarlo. Excluir `.git`, `.env` y variantes, configuración local de despliegue/credenciales, datos y artefactos personales. No reutilizar un remoto, enlace de despliegue o credenciales del anfitrión. Conservar fuentes y lockfile; configuración de QA únicamente ficticia.
3. Instalar dependencias en esa copia con `bun install --frozen-lockfile`, sin credenciales de negocio y sin invocar scripts de despliegue. Después ejecutar en contenedor independiente sin red (`--network none`), sin montar directorios de credenciales ni heredar variables del anfitrión. Las dependencias deben estar instaladas antes de deshabilitar red.
4. Ejecutar solo el harness de mocks con el binario instalado: `./node_modules/.bin/vitest run src/test/automaticoInbound2F5G.test.ts`. No ejecutar la aplicación contra su configuración productiva, CLI de Cloud, migraciones, webhook o cron. Las funciones se leen/transpilan localmente, no se publican. Cambiar estos archivos fuera del proyecto vigilado no modifica su rama sincronizada ni dispara su despliegue.
5. Corregir y certificar la copia; conservar diff y resultados. Sin Git Sync no es necesaria una rama. Con repositorio externo confirmado, usar más adelante una rama nueva no sincronizada, nunca fusionarla ni seleccionarla en Lovable en esta autorización.
6. Una integración PostgreSQL posterior requiere instancia QA realmente independiente, sin restaurar datos/credenciales productivos. Los mocks no certifican locks SQL reales. La ventana de despliegue productivo OFF, su artefacto de reversión y la activación son autorizaciones distintas.

El test inspeccionado usa Data API en memoria, Kommo simulado, `Deno.env.get` ficticio y token `local-test-only`; compila la fuente local con TypeScript. No necesita PostgreSQL, Kommo ni datos productivos. El bloqueo de red es una barrera adicional verificable, no una afirmación de aislamiento ya creado. No se ejecutaron pruebas en esta fase.

## D. Correcciones mínimas — sin segunda arquitectura

Todas las caracterizaciones están en `src/test/automaticoInbound2F5G.test.ts`. Invertir sus expectativas y quitar la etiqueta de defecto confirmado solo al comprobar la corrección. Prioridad: **B2 → B3 → B5 → B1 → B4**.

| Brecha | Archivo a corregir | Test existente | Resultado seguro exigido | SQL mínimo |
|---|---|---|---|---|
| B2 | `supabase/functions/kommo-process-inbound/index.ts` | `CONFIRMED GAP: Contact assigned by another writer during CAS is silently accepted for wrong association` | CAS devuelve filas; cero filas obliga a releer. Contact distinto bloquea asociación y éxito procesado; Contact igual puede aceptarse. | No para comprobar el CAS; atomicidad entre varios escritores necesitaría SQL aparte. |
| B3 | `supabase/functions/kommo-process-inbound/index.ts` | `CONFIRMED GAP: OFF while client RPC already in flight leaves client effect and restores attempt to zero` | Una RPC iniciada puede haber comprometido efectos: conservar intento y evidencia de incertidumbre, no pendiente/0 como si no hubo efecto; recuperación idempotente/revisión. | No para evitar reset falso usando estados existentes. Atomicidad alta+prerreserva+cierre sí requiere SQL y autorización separada. |
| B5 | `supabase/functions/kommo-process-inbound/index.ts`, `supabase/functions/_shared/automatico-inbound.ts` | `CONFIRMED GAP: error checkpoint failure releases singleton leaving stuck event without automatic rescue` | Confirmar checkpoint; ante fallo retener exclusión y exigir reconciliación administrativa del propietario/efectos. Segunda ejecución bloqueada, sin rescate ciego. | No para retención segura; recuperación autónoma con worker tardío requiere fencing SQL aparte. |
| B1 | `supabase/functions/kommo-process-inbound/index.ts`, `supabase/functions/_shared/automatico-inbound.ts` | `CONFIRMED GAP: manual passes OFF check before ON, then continues overlapping automatic worker` | Manual y automático adquieren el mismo singleton; releer control tras adquirirlo y antes del claim. En la barrera, el segundo worker no puede escribir en paralelo; no exigir que ON cancele retrospectivamente trabajo ya comprometido. | No para exclusión compartida en estas entradas; garantías para escritores/rescate externos requieren coordinación/fencing adicionales. |
| B4 | `supabase/functions/kommo-process-inbound/index.ts` | `CONFIRMED GAP: failure while marking ignored is reported ignored although event remains processing` | No informar ignorado sin confirmar error y filas de la transición; fallo persistente es incertidumbre/revisión, no éxito terminal. | No. |

No proponer nueva cola/procesador ni migración general para pasar estas correcciones mínimas. No afirmar atomicidad PostgreSQL solo por pasar mocks. Si la implementación necesita nuevas columnas/RPC, detener y proponer SQL aparte, sin aplicarlo.

## E. Evidencia productiva solo lectura

Consulta agregada a las **2026-10-23 20:05:20 UTC**: cero controles `kommo_automatico_inbound`, worker ausente; política fail-closed inspeccionada implica continuo OFF. Piloto habilitado=false, alta=false, consumo conservado `2026-10-23T19:22:34.761Z`. Solo job 1 activo, `*/15 * * * *` (saliente según evidencia previa; no se consultó ni expuso su comando). Prerreserva QA `3165c1b0-6929-4926-b09b-2fb38462429a` sigue `requiere_revision` en lectura de esta fase.

No se repitió diagnóstico funcional GET ni caracterizaciones. No se invocaron procesadores ni se cambiaron código operativo, datos, secretos, configuraciones, migraciones o cron. OFF se refiere al continuo, no a impedir el procesamiento manual autorizado o recepción de webhooks.

## F. Primera acción autorizable

**Autorizar exportar y preparar una copia externa saneada para mocks sin red**, sin cambios al proyecto principal. Verificar primero ausencia de credenciales, de conectividad y de enlace de despliegue; entonces autorizar la primera corrección B2 en esa copia. Hoy no se ha descargado, creado ni ejecutado ese entorno.

**2F-5G.1D — REQUIERE HABILITAR AISLAMIENTO**