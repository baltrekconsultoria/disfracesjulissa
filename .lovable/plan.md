## Objetivo

Dejar todos los disfraces de PRUEBAS listos para volver a alquilarlos (especialmente `DJ-000659`), cerrando los contratos viejos colgados.

## Estado actual

- `DJ-000659` (PRUEBAS 002): `estado_alquiler = disponible`, pero tiene el contrato `000168` aún en `activo`.
- Misma inconsistencia en: `DJ-000604` (000174), `DJ-000603` (000170), `DJ-000602` (000169), `DJ-000601` (000145).
- `DJ-000091` está correctamente `alquilado` con contrato `000028` activo — se cierra también para que quede libre.

## Cambios (solo datos, sin código ni esquema)

Vía herramienta de inserción de datos:

1. Cerrar todos los alquileres en estado `activo`/`reservado` de los SKUs de PRUEBAS, seteando:
   - `estado = 'devuelto'`
   - `fecha_devolucion_real = now()`
   - `updated_at = now()`
2. Forzar `estado_alquiler = 'disponible'` en los 6 disfraces de PRUEBAS (DJ-000601, 602, 603, 604, 659, 091) por si el trigger `sync_alquiler_to_disfraz` no los baja (DJ-000091 sí bajará).

Disfraces afectados:
- DJ-000601 PRUEBAS 001
- DJ-000602, DJ-000603, DJ-000604 PRUEBAS PRUEBAS 01
- DJ-000659 PRUEBAS 002
- DJ-000091 PRUEBAS NEGRO BLANCO 234 AMARILLO 58 VERSIÓN 1

## Resultado

Después podrás abrir "Nuevo contrato" en `/alquileres`, buscar `DJ-000659` y generar el alquiler de prueba sin bloqueos.
