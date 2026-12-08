# QA comercial v1: estabilización y límites

## Contención observada

En [Actions 48166400681](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48166400681), commit `b42e9e45c78f90c87ebe360332defb0e0c4cefed`, la RPC real de borrado se ejecutó en una transacción sintética. Se mantuvo abierta 5 segundos deliberadamente; un INSERT de `kommo_envios` para otro cliente esperó 4801,412 ms. `pg_locks` observó `ShareRowExclusiveLock` concedido a la primera sesión y `RowExclusiveLock` no concedido a la segunda, con el PID bloqueador. El INSERT terminó tras el commit y las comprobaciones de integridad aprobaron. La pausa no representa latencia normal de producción. El [log descargable](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48166400681/artifacts/16219403249) contiene los tiempos y bloqueos.

No hubo deadlock ni timeout en ese escenario concreto; esto no demuestra ausencia general de deadlocks. El replay también ejecuta las carreras existentes de eliminación con consentimiento y alquiler, y pruebas de devoluciones, pero no mide todos los cruces simultáneos solicitados. Faltan ensayos con devoluciones y múltiples eliminaciones/envíos, límites de espera deliberados y volúmenes representativos. Una alternativa de bloqueo por contrato necesitaría un mecanismo vinculante para todos los escritores, también los existentes; un advisory lock que sólo adopte la RPC no protege inserciones directas. No se cambió el lock.

## Matriz de regresión y alcance

| Flujo | Evidencia | Límite |
| --- | --- | --- |
| Build, Vitest, Edge simuladas, replay SQL | [48163826289](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48163826289) | Commit `de4e2d5`; no prueba navegador integrado ni paridad Lovable Cloud. |
| HTTP borrado, roles, revisión cumpleaños | [48163131419](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48163131419) | Commit PR #7 `d91bdfb`; dependencias y datos simulados. |
| Login, rol y módulo comercial en navegador | [48167251662](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48167251662), commit `5dc15ca`: 4 pruebas aprobadas en escritorio/móvil | El backend se intercepta con respuestas sintéticas. [Reporte y capturas](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48167251662/artifacts/16220498510); retención limitada. |
| Alquiler, multidisfraz, pagos, devolución, PDF y gráficos | Hay pruebas unitarias/SQL parciales en los paquetes | Regresión de navegador extremo a extremo pendiente; no afirmar operaciones integradas. |
| Dashboard, asistente y capturas solicitadas | Pendiente | No hay evidencia visual completa hasta ejecutar y revisar las capturas. |

El primer intento E2E [48166096413](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48166096413) falló al instalar Chromium: `ubuntu-latest` resolvió a Ubuntu 26.04, no soportado por Playwright 1.57.0. Se fijó Ubuntu 24.04 y se instaló el runner de pruebas en un directorio temporal independiente para no actualizar el árbol de dependencias de la aplicación. La prueba se ejecuta con red aislada y loopback, respuestas sintéticas y sin credenciales productivas. Antes de afirmar que funciona, revisar el job y sus artefactos del commit exacto.

El segundo intento [48166794754](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48166794754) instaló Chromium, pero Node no resolvió el paquete de pruebas ESM mediante `NODE_PATH`. El workflow posterior enlaza únicamente el paquete temporal en `node_modules`; no modifica el lockfile ni reinstala las dependencias del producto.

## Inventario QA y separación

- `qaFlag.ts`: requiere `import.meta.env.DEV`, flag explícito y URL HTTP loopback; el build de producción no activa la ruta. `ComercialQa.tsx` mantiene los cambios sólo en memoria. La autenticación ordinaria de la aplicación es independiente y debe usar un proveedor sintético durante la demostración.
- **Bloqueo de integración:** `supabase/migrations/20261208210924_consentimiento_eventos_qa.sql` está dentro del directorio habitual de migraciones y contiene RPC de prueba expuestas a `authenticated`, aunque verifican administrador. No fusionar ni aplicar a un proyecto conectado. La función de eliminación en la integración también consulta esa tabla, por lo que simplemente retirar el archivo rompería su contrato. Hay que trasladar el esquema y su adaptación de borrado a fixtures de QA o diseñar una migración candidata revisada de extremo a extremo; volver a ejecutar el replay y probar ambas variantes. No se ha hecho esa separación en esta iteración.
- Estructuras existentes: `cliente_consentimiento_comercial` y `consentimiento_comercial_eventos` coexisten. Propuesta, pendiente de aprobación: definir una única fuente append-only con secuencia por cliente/finalidad/canal e idempotencia, conservar procedencia de eventos antiguos y realizar una migración aditiva, verificable y reversible en un entorno aislado. El estado previo sin finalidad o canal no debe inferirse como autorización vigente. No borrar datos ni elegir retención, texto o finalidad sin aprobación.
- RPC `registrar_consentimiento_qa` y `consultar_consentimiento_qa`: prototipos QA, no contrato productivo aprobado. Revisar privilegios efectivos incluidos roles de servicio, rutas `SECURITY DEFINER`, propiedad de funciones y auditoría antes de exponer cualquier equivalente. [Guía de seguridad de Supabase](https://supabase.com/docs/guides/api/securing-your-api) distingue grants de RLS y documenta privilegios predeterminados.

## Compatibilidad y demostración

El inventario [qa-dependencias-0b1.md](qa-dependencias-0b1.md) y [integracion-comercial.md](integracion-comercial.md) registran versiones del lock reparado: React Router DOM 7.18.7 para `^7.18.0`, Recharts 3.11.3 para `^3.9.0`, Supabase JS 2.120.0 para `^2.108.2` y jsPDF 4.2.1 para `^4.2.1`. El lock original no satisfacía las declaraciones. Los jobs aprobados no prueban compatibilidad completa de navegación, gráficos, sesión ni PDF; no hay validación Lovable. No se rebajó ninguna versión.

Demostración propuesta: ejecutar Vite en una máquina local aislada, con URL loopback, flag QA y proveedor de autenticación y API totalmente sintéticos; denegar cualquier salida de red, emplear exclusivamente fixtures y destruir el entorno al terminar. Para Lovable sería necesario un entorno de demostración independiente y previamente verificado como sin acceso a datos productivos: el flag actual exige DEV y loopback y por sí solo no habilita una vista remota segura. No usar Preview compartido mientras no se haya confirmado el aislamiento de su base y autenticación.
