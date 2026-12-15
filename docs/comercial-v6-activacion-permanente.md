# Activación permanente de V6 — Captura del consentimiento comercial durante la contratación

Fecha: 15/12/2026 · Autorización expresa de Kevin Ramos (20:03 UTC) · Respaldo confirmado por el administrador: «hoy al mediodía» (lectura suya de la página de Respaldos; no es una restauración probada).

## 1. Cronología (UTC · hora de Lima)
| Paso | Momento |
| - | - |
| Comprobaciones previas de solo lectura | 20:03 · 15:03 |
| Confirmación del respaldo | 20:09 · 15:09 |
| Instalación en la base de datos (migración 0039) y de su índice (0040) | 20:10 · 15:10 |
| Interruptor encendido en el código, versión `0a39b45` | 20:12 · 15:12 |
| Publicación de la interfaz finalizada, versión `0a39b45` — **activación efectiva** | **20:13:21 · 15:13:21** |

La casilla aparece para el personal desde que la versión `0a39b45` queda publicada; esa es la activación efectiva.

## 2. Configuración final
- Interruptor único: `CONSENTIMIENTO_EN_CONTRATO_HABILITADO = true` en `src/lib/comercial/consentimientoContrato.ts`.
- Texto vigente: versión `CONTRATO-WHATSAPP-V1`, idéntico en la aplicación y en el servidor.
- Tablas nuevas: `consentimiento_textos` (1 fila) y `consentimiento_contrato_aceptaciones` (0 filas), ambas con acceso solo a través de las funciones del servidor.
- Funciones: `registrar_consentimiento_contrato_v5`, `listar_aceptaciones_contrato_v5`, `constancia_consentimiento_contrato_v5`; sin acceso para visitantes sin sesión (comprobado: rechazo 401).
- Migraciones: 41 aplicadas, ninguna pendiente.

## 3. Decisiones funcionales confirmadas
1. Cláusula 6 en NO: no se ofrece la casilla.
2. Tras una revocación sin BAJA, un contrato nuevo con la casilla marcada registra una autorización nueva.
3. Una BAJA nunca se levanta automáticamente.
4. La casilla sin marcar ni autoriza ni revoca.

## 4. Verificaciones
| Punto | Resultado | Cómo se comprobó |
| - | - | - |
| Casilla en las dos modalidades de firma | Conforme | Pruebas de pantalla y capturas con datos sintéticos |
| Registro solo tras la aceptación firmada | Conforme | 70 comprobaciones aisladas con el SQL real, repetidas hoy |
| Evidencia en el historial comercial | Conforme | Pruebas aisladas y de pantalla de la ficha |
| Constancia en el PDF firmado | Conforme | Pruebas del PDF y PDF de evidencia |
| Contratos ordinarios y con promoción | Conforme | Pruebas aisladas (importes intactos) |
| Sin cambios retrospectivos | Conforme | 1.021 alquileres y 828 contratos, última modificación 14/12 22:29 UTC, igual antes y después; 0 aceptaciones; consentimientos 1 y BAJA 1 sin cambios |
| V3, V5 y devoluciones | Intactos | Mismas tres tareas (1, 5 y 6), mismas claves privadas, 29 exclusiones, 0 destinatarios pendientes |
| Regresión de la aplicación | 1.178 pruebas en verde, compilación correcta | Ejecución completa con V6 encendida |

No comprobado: el recorrido real con sesión del personal en producción (no se crearon contratos ni usuarios de prueba). Queda cubierto por la supervisión del primer contrato real con la casilla marcada.

## 5. Desactivación de emergencia
1. Poner `CONSENTIMIENTO_EN_CONTRATO_HABILITADO` en `false` y publicar: la casilla desaparece de ambas ventanas, no se registra nada nuevo y los PDF vuelven a imprimirse sin nota. Requiere al equipo técnico.
2. No se borra nada: las autorizaciones ya registradas siguen vigentes y visibles; para retirar una, usar «Revocar» o «Registrar solicitud de BAJA» en la ficha comercial.
3. La contratación no depende de V6: si el registro falla, el contrato se firma igual y se muestra un aviso.

## 6. Seguimiento
- Supervisar el primer contrato real con la casilla marcada: aviso en pantalla, registro en la ficha y nota en el PDF.
- Capturas conservadas en Archivos, carpeta `Evidencia_consentimiento_en_contrato`, para el manual funcional.
- La auditoría de los 97 lanzamientos históricos de V5 sigue aplazada por decisión del responsable.

## 7. Dictamen
GO. V6 queda en operación permanente desde el 15/12/2026 a las 20:13:21 UTC (15:13:21 en Lima), versión publicada `0a39b451c99e0b183b0e19e3049bc772c2e76b4a`.
