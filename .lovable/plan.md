# DOCUMENTO DE CONOCIMIENTO DEL PROYECTO — DISFRACES JULISSA

> Copia y pega este texto completo en las instrucciones personalizadas o knowledge de tu proyecto de ChatGPT. Contiene TODO el contexto del aplicativo para que la IA entienda el negocio, la arquitectura, las reglas y los módulos.

---

## 1. QUÉ ES EL PROYECTO

**Disfraces Julissa** es un SaaS logístico en producción para la empresa "Disfraces Comercial Julissa S.A.C." (RUC: 20451717368), dedicada al alquiler de disfraces. El sistema está diseñado para la gestión individual de **más de 40,000 unidades físicas** de disfraces mediante un ecosistema de módulos operativos interconectados, optimizado para alta concurrencia y trazabilidad total.

El negocio tiene **dos almacenes físicos**:
- **Almacén Principal (Breña)** — estructura con Pisos (1 y 4), Frontis (1, 2 y 3), bloques por color, secciones numeradas y sectores con letras.
- **Almacén Lince - Piso 1** — bloques por color, secciones y sectores.

Entre ambos almacenes se realizan **transferencias** masivas o individuales de disfraces.

---

## 2. STACK TECNOLÓGICO

- **Frontend**: React 18 + TypeScript + Vite 5 + Tailwind CSS v3 + Radix UI (shadcn/ui).
- **Backend**: Supabase Cloud (PostgreSQL + Auth + Storage + Edge Functions con Deno).
- **PDF**: jsPDF para generación de contratos y etiquetas QR.
- **Cámara/QR**: html5-qrcode para escaneo por cámara; motor HID propio para escáneres físicos.
- **ORM/Queries**: Supabase JS client + React Query (TanStack Query) para caching y sincronía.
- **Performance**: Paginación server-side, índices GIN trigram para búsquedas ILIKE, índices compuestos, lazy loading de rutas, staleTime de 5 min en queries.

---

## 3. AUTENTICACIÓN Y USUARIOS

### Login
- Identificación mediante **número de DNI** y contraseña.
- El DNI se mapea internamente a un correo sintético (`{dni}@disfracesjulissa.app`) para integrarse con Supabase Auth.
- **No existe registro público**. Las cuentas solo son creadas por el administrador mediante Edge Functions seguras (`admin-create-user`, `admin-update-user`, `admin-reset-password`).

### Perfil de usuario
Campos obligatorios: **Nombres, Apellidos, DNI (único), Celular**. El campo `nombre_completo` es concatenación de Nombres + Apellidos.

### Administrador principal
- **Roberto Archimbaud** (DNI: 46753956, Cel: 975903258). Perfil "Administración". Gestiona usuarios y configuraciones globales.

### Sistema de permisos
Modelo granular por **módulo y acción** ('Ver' / 'Editar'). No usa roles simples.
- Al marcar 'Editar' se activa 'Ver' automáticamente. Al desmarcar 'Ver' se desactiva 'Editar'.
- Implementado con React Query (`usePermissions`) + `WriteGuard` en el cliente.
- Edge Functions protegen operaciones críticas en el backend.

---

## 4. IDENTIDAD VISUAL

### Paleta de colores
- **Primario**: `#B85042` (Terracotta / rojo-naranja vibrante).
- **Secundario**: `#E7E8D1` (Crema / arena cálida).
- **Acento**: `#A7BEAE` (Salvia / verde).
- Acentos complementarios en turquesa/cian.

### Reglas de estilo
- **Todos los campos de texto se estandarizan a MAYÚSCULAS** en tiempo real (nombres, subcategorías, tallas, observaciones, motivos de baja).
- Logo oficial en la pantalla de inicio de sesión.
- Tipografía: fuente `font-display` para títulos.

### Semántica de colores por estado
| Estado | Color |
|---|---|
| Nuevo | Cian / Primario (marca) |
| Alquilado | Naranja |
| Movimientos logísticos | Azul |
| Lavandería / Mantenimiento | Verde |
| Taller / Dañado | Rojo (destructivo) |
| Disponible | Gris |
| Observado | Naranja/Ámbar alto contraste |
| De Baja (inactivo) | Gris tenue con opacidad reducida |
| Canje | Violeta/Púrpura |

---

## 5. LOS 11 ESTADOS UNIFICADOS DEL SISTEMA

El sistema usa un único campo `estado_alquiler` como indicador operativo principal. Los 11 estados válidos son:

`nuevo`, `disponible`, `alquilado`, `reservado`, `devuelto`, `observado`, `perdido`, `vencido`, `de_baja`, `dañado`, `canje`

Este estado unificado es la única referencia para filtros y seguimiento del ciclo de vida en todo el aplicativo.

---

## 6. CICLO DE VIDA DEL DISFRAZ (OBLIGATORIO)

```
Alta → Alquiler → Recepción → Inspección → Mantenimiento (Lavandería/Taller) → Inventario (Disponible)
```

Reglas:
- Las unidades **NO retornan al stock disponible** sin pasar por inspección y mantenimiento.
- **Excepción primera salida**: un disfraz en estado `nuevo` (recién dado de alta) puede alquilarse directamente. Tras la primera devolución sí entra al ciclo obligatorio.
- **Todas las unidades deben pasar por Lavandería al menos una vez** antes de volver a estar 'Disponible', incluso tras una reparación en Taller.
- Al concluir una reparación en Taller, el operador decide: 'Enviar a Lavandería' (limpieza final) o 'Finalizar reparación' (retorno directo al stock).

### Sincronización automática Inventario ↔ Alquileres
- Trigger `trg_sync_disfraz_alquiler` + índice único parcial `ux_alquiler_activo_disfraz`.
- Al cambiar un disfraz a 'alquilado', se crea automáticamente un registro en `alquileres`.
- Al cambiar de 'alquilado' a otro estado, se cierra automáticamente el alquiler activo (estado 'devuelto').

### Condición física ↔ Estado
- Si la 'Condición General' se registra como 'Dañado' o 'Desgastado', el estado se actualiza automáticamente a 'Observado'.

---

## 7. MÓDULOS OPERATIVOS

### 7.1 Inventario de Disfraces
- Control de existencias y generación de QR.
- Buscador con debounce que distingue entre escaneo (SKU/QR → abre detalle) y texto libre (filtra la tabla).
- El filtro de búsqueda **se mantiene** al cerrar el detalle o escanear (no se borra).
- Miniaturas optimizadas con transformación de imágenes de Supabase Storage (80x80px, ~8KB vs ~1.4MB original).
- Filtros con etiquetas: Categoría, Estado, Talla, Ubicación (combobox buscable), Subcategorías.
- Al tocar la imagen del disfraz se abre el detalle directamente.
- Inline editing de estado mediante popover en el badge de la tabla.

#### Asistente de registro (4 pasos)
1. **Identificación** — Nombre, categoría, género, talla, subcategoría, temporada, precio de alquiler (opcional, en Soles PEN).
2. **Ubicación** — Asignación a nodo hoja en la jerarquía de almacén.
3. **Piezas** — Definición de piezas y artículos desde una lista predefinida.
4. **Estado** — Selección de uno de los 11 estados unificados.

Navegación libre entre pasos. En modo edición, el botón 'Guardar' es persistente en todas las fases.

### 7.2 Ubicaciones
- Jerarquía de **5 niveles**: `Almacén > Piso > Bloque > Sección > Sector`.
- Campo `path` calculado vía triggers para optimización de consultas.
- Un disfraz solo puede asignarse a un **nodo hoja** (nivel más profundo disponible), validado por trigger `fn_validate_ubicacion_cuarto`.
- Vista de árbol con nodos colapsados por defecto y badge grids para árboles profundos.
- Ordenamiento natural (natural sort) para árbol y selects.

### 7.3 Movimientos
- Bitácora de auditoría de cambios de estado y ubicación.
- Filtros por tipo de movimiento, fecha (mes/año) y los 11 estados.
- Búsqueda por SKU/QR y exportación a CSV.

### 7.4 Recepción
- Ingresos de devoluciones mediante escaneo SKU/QR o búsqueda por nombre.
- El escaneo muestra primero una tarjeta informativa (SKU, nombre, estado, alquiler activo) antes de procesar.
- La devolución se confirma manualmente con botón 'Registrar Devolución'.
- Inspección de piezas obligatoria. Permite registrar cobros adicionales.
- Filtros por categoría (Vestuario/Muñeo) e historial de operaciones.
- Búsqueda agrupada por DNI del cliente: muestra los disfraces del cliente y permite recibir 1x1.
- El filtro de búsqueda se mantiene tras cada recepción para agilizar el flujo.

### 7.5 Lavandería
- Control del ciclo de limpieza.
- Las unidades ingresan automáticamente como 'Pendiente de lavandería' desde Recepción o Taller.
- Flujo: `Pendiente → En lavandería → Completado` (requiere iniciar explícitamente + inspección de piezas).
- Al finalizar: dos destinos → 'Inventario' (Disponible) o 'Enviar a Taller' (Pendiente de taller).
- Búsqueda por SKU o por Nombre (con debounce de 250ms y dropdown de sugerencias).
- Compatible con escáneres HID QR.
- Identifica reingresos desde Taller con badge '🔧 Reingreso' y contador automático.

### 7.6 Taller
- Gestión de reparaciones.
- Las unidades ingresan como 'Pendiente de taller' desde Recepción o Lavandería.
- Flujo: `Pendiente → En taller` → ('Enviar a Lavandería' o 'Finalizar reparación').
- **15 categorías de trabajo estandarizadas**: Ajuste de talla, Aplicación de accesorios, Cambio de botones, Cambio de cierre, Cambio de relleno, Corte, Costura, Decoración, Parche, Pegado, Reemplazo de piezas, Reforzado, Reparación, Reparación de espuma, Otros.
- Registra piezas afectadas, comentarios históricos y costos de reparación.
- Búsqueda por SKU o por Nombre.

### 7.7 Transferencias entre Almacenes
- Tablas: `transferencias`, `transferencia_items`, `transferencia_comentarios`.
- Triggers para automatizar stock entre almacenes.
- Wizard con modos: escaneo continuo, buscador con checkboxes, o selección por ubicación.
- Flujo simplificado a 3 estados principales.
- Control de piezas: checklist al marcar preparado, verificación en destino con discrepancias.
- Vista de lista densa (tablas) + filtros rápidos por estado (chips).

### 7.8 Alquileres
- Wizard de creación con pasos: Cliente → Disfraces → Fechas/Pago → Resumen.
- **Validación de duplicados de cliente** por DNI (al ingresar 8 dígitos busca existentes) y por Nombre/Teléfono (sugiere similares).
- **Cliente nuevo**: campos nombre, DNI, teléfono, dirección + consentimiento de datos personales (Sí autoriza / No autoriza, no obligatorio).
- Selección de disfraces con detalle de piezas.
- **Firma RECIBÍ única** para contratos multi-disfraz (un solo contrato, una sola firma para todos los disfraces del mismo `numero_contrato`).
- Checkbox obligatorio de aceptación de Términos y Condiciones antes de firmar, con diálogo para leer las cláusulas.
- **Generación de PDF del contrato** con jsPDF, una sola hoja A4.

### 7.9 Trazabilidad
- Línea de tiempo visual del historial operativo de cada unidad (SKU).
- Tablero resumen: estado actual, total alquileres, número de reparaciones, fecha de último mantenimiento.
- Diferencia visualmente acciones manuales vs eventos del sistema (etiqueta 'Sistema').
- Registra observaciones de daño, costos adicionales y nombres de usuarios responsables.

### 7.10 Usuarios
- Gestión de acceso y perfiles.
- Matriz de permisos visual (módulo × acción).
- Reset de contraseñas, altas, bajas lógicas (solo admin).

### 7.11 Usabilidad (Dashboard)
- Métricas de actividad: gráficos de actividad diaria, tendencia, operaciones diarias.
- KPIs, tabla de últimos logins, matriz de uso por módulo/usuario.
- Filtros de rango de fechas que sincronizan correctamente con los gráficos.

---

## 8. ESCANEO QR Y HARDWARE

### Estrategia QR
- Los códigos QR son **inmutables** y contienen únicamente el **UUID** del disfraz (sin URL), nivel de corrección 'M'.
- Compatible con etiquetas físicas de 35mm.
- **Parser retroactivo** en `useScannerInput` que resuelve en orden: 1) UUID/URL/Hex32, 2) SKU exacto (ej. 'DJ-000000').
- Sanea caracteres de control ASCII e ignora separadores no hexadecimales del hardware.

### Escáneres HID físicos
- Detección transaccional: se activa solo con terminadores 'Enter', 'NumpadEnter' o 'Tab'.
- Agnóstico al layout del teclado (normaliza artefactos en español: 'Ñ' → ':', apóstrofes → guiones).
- Cooldown de 400ms post-detección, caché de 5 min, Skeleton UI inmediato, re-focus agresivo tras cierres de modal.

### Cámara (móvil/web)
- Componente `QRCameraScanner` con html5-qrcode.
- Integrado en: Inventario, Lavandería, Taller, Recepción, Movimientos, Trazabilidad, Alquileres.
- Botón con icono de cámara junto a campos de escaneo.

---

## 9. REGlas DE NEGOCIO CLAVE

### SKU
- Formato automático `DJ-000000` mediante secuencia de base de datos.
- Protegido por trigger `trg_protect_sku` (no se puede modificar ni eliminar).

### Prevención de duplicados
- Índice parcial único en Nombre (insensible a mayúsculas) + Categoría + Talla.
- Pre-validación en el formulario que normaliza tallas (NULL = cadena vacía).

### Soft delete
- Campo `activo` (boolean) + `deactivated_at` (timestamp) + `deactivated_reason` (opcional).
- Los registros inactivos se mantienen para integridad referencial y auditoría.

### Prioridad de mantenimiento
- Tres niveles: **Alta** (Rojo), **Media** (Amarillo), **Baja** (Verde).
- Se asigna en Recepción y se propaga bidireccionalmente entre Lavandería y Taller.

### Sistema de auditoría
- Triggers automáticos registran creación, modificación (comparación JSONB) y baja en tabla `audit_log`, capturando `auth.uid()`.
- Funciones específicas para tablas sin columna `activo` (alquileres, lavandería, taller).

### Trazabilidad de usuario
- `created_by` en `disfraces` para el creador original.
- `audit_log` vincula UID con perfil público para mostrar nombres legibles.

### Cadena de comentarios inter-departamental
- Comentarios acumulativos y de solo lectura a través del ciclo: Recepción → Lavandería → Taller.
- Columnas específicas (`comentarios_recepcion`, `comentarios_lavanderia`) preservan notas históricas.
- Visualizados en bloques destacados por color (naranja = recepción, verde = lavandería).

### Consentimiento de datos (Ley 29733)
- Campo `acepta_datos_personales` en clientes.
- Opción "Sí autoriza" / "No autoriza" (no obligatorio, no bloquea el proceso).
- El PDF del contrato muestra texto dinámico según la decisión.

---

## 10. TAXONOMÍAS

### Categorías (solo dos)
- **Vestuario**
- **Muñeco**

### Géneros
- **ADULTO**: tallas XS, S, M, L, XL, XXL
- **NIÑO**: tallas 2, 4, 6, 8, 10, 12, 14, 16

### Subcategorías (38 opciones temáticas, listas cerradas, mayúsculas)

### Temporadas (7 opciones festivas)

### Piezas predefinidas (lista estandarizada)
BLUSA, CABEZA, CAMISA, CAPUCHA, CASACA, CHALECO, CHAQUETA, CORREA, CUERPO, ENTERIZO, GORRO, GUANTES, OVEROL, PANTALÓN, POLO, SHORT, TÚNICA, VESTIDO, ZAPATOS

---

## 11. CONTRATO PDF

- Generado con jsPDF en una sola hoja A4.
- Encabezado con N° de contrato y cantidad de disfraces.
- Tabla de disfraces con marco redondeado que soporta N disfraces sin deformarse.
- Bloque **"TÉRMINOS Y CONDICIONES"** con 6 cláusulas:
  1. Al retirar el disfraz...
  2. ...
  3. ...
  4. ...
  5. El Cliente es responsable... autoriza expresamente a 'Disfraces Comercial Julissa S.A.C' con RUC: 20451717368 a cobrar el precio íntegro...
  6. Protección de Datos. El cliente autoriza a Disfraces Comercial Julissa S.A.C. a tratar sus datos personales para la gestión del servicio y comunicaciones relacionadas.
- Nota de conformidad bajo el punto 5 en negrita color negro: "Al firmar, el cliente declara haber leído y aceptado los Términos y Condiciones del presente contrato en señal de conformidad."
- Firma del cliente recortada (trim whitespace) y posicionada sobre la línea horizontal.

---

## 12. ESTRUCTURA DE UBICACIONES (DETALLE)

### Almacén Principal (Breña)
- **PISO 1**: Bloques Rojo (Sec 1–13, Sect A–F), Amarillo (Sec 1–25), Azul (Sec 1–10), Verde (Sec 1–16), Blanco (Sec 1–7), Anaranjado (Sec 1–27), Negro (Sec 1–23).
- **PISO 4**: Marrón, Amarillo, Azul, Verde, Blanco (sin secciones ni sectores — nodos hoja).
- **FRONTIS 1 (101)**: Rojo, Amarillo, Azul, Verde, Blanco con secciones y sectores.
- **FRONTIS 2 (103)**: Rojo, Amarillo, Azul, Verde, Blanco.
- **FRONTIS 3 (104)**: Rojo, Amarillo, Azul, Verde.

### Almacén Lince - Piso 1
- Bloques: Rojo, Amarillo, Fucsia, Rosado, Anaranjado, Blanco, Verde, Azul, Morado (con secciones y sectores).
- Bloques Negro y Marrón: nodos hoja directos (sin secciones ni sectores).

---

## 13. INTEGRACIÓN KOMMO CRM

### Estado actual
- Edge Function `kommo-update-test` probada: actualiza un campo personalizado de un lead de prueba en Kommo.
- Secretos configurados: `KOMMO_SUBDOMAIN`, `KOMMO_ACCESS_TOKEN`.

### Plan de integración (15 días)
**Objetivo**: Al firmarse un contrato en el aplicativo, el PDF llega automáticamente al cliente por WhatsApp, usando Kommo como canal. Flujo: `Aplicativo → Kommo → WhatsApp`.

**Desarrollos del lado APLICATIVO**:
1. Bucket privado `contratos` en Storage + política de acceso solo personal autenticado.
2. Guardar PDF al firmar: subir archivo + registrar ruta en el alquiler (columnas: `contrato_pdf_path`, `contrato_enviado_at`, `kommo_lead_id`).
3. Tabla `kommo_envios`: alquiler, N° contrato, lead, estado (pendiente/enviado/error), intentos, respuesta, fechas.
4. Columnas en `clientes`: `kommo_contact_id`, `kommo_lead_id` (evitar duplicados).
5. Edge Function `kommo-sync-lead`: buscar contacto por celular/DNI en Kommo; si no existe, crearlo con su lead.
6. Edge Function `kommo-send-contrato`: subir PDF a Kommo, adjuntar al lead (nota/archivo), actualizar campos personalizados.
7. Disparo automático al firmar + reintentos con job programado (`pg_cron` + `pg_net`).
8. UI: badge "Enviado / Pendiente / Error" en Alquileres + pantalla de monitoreo con botón "Reenviar".
9. Validación de formato de celular peruano al registrar/editar clientes.

**Lado KOMMO (admin de la cuenta)**:
- Plan con automatizaciones/Salesbot.
- Token de larga duración con permisos de leads, contactos, archivos y notas.
- Campos personalizados del lead: N° contrato, fecha recoge, fecha devuelve, total, saldo, link del contrato, estado de envío.
- Pipeline y etapa definidos (ej. "Contrato generado").
- Salesbot/disparador que envía el PDF por WhatsApp al recibirlo en el lead.
- Formato de teléfono +51.

**Lado WHATSAPP**:
- Integración de WhatsApp Business API dentro de Kommo (proveedor oficial).
- Número de WhatsApp Business dedicado y verificado.
- Plantilla aprobada por Meta (tipo "Su contrato N° {{1}} está adjunto" con documento).
- Ventana de 24h: si el cliente no escribió, solo se inicia con plantilla aprobada.
- Soporte de envío de PDF en el plan contratado.
- Costo por conversación asumido por el negocio.

---

## 14. CONVENCIONES DE UI

- Selects/Combobox: usar valores `'all'` / `'none'` en lugar de strings vacíos (Radix).
- Seleccionar 'Baja' en filtros de inventario desactiva automáticamente el toggle 'Solo activos'.
- Navegación responsive: mobile sheet toggle override del sidebar fijo de desktop.
- Password: toggle de visibilidad obligatorio en auth y formularios de admin.
- Tap targets ampliados en móvil. Botones de acción siempre visibles en pantallas táctiles.
- FAB (botón flotante) de "Editar" en el detalle del disfraz.

---

## 15. ESTRUCTURA DE DATOS PRINCIPALES

| Tabla | Propósito |
|---|---|
| `disfraces` | Maestro de unidades (SKU, UUID, nombre, categoría, género, talla, estado, ubicación, created_by, activo) |
| `clientes` | Registro de clientes (nombre, DNI, teléfono, dirección, acepta_datos_personales) |
| `alquileres` | Contratos de alquiler (numero_contrato, cliente_id, fechas, montos, estado) |
| `ubicaciones` | Jerarquía 5 niveles (almacén→piso→bloque→sección→sector, path) |
| `movimientos` | Bitácora de cambios de estado y ubicación |
| `ordenes_lavanderia` | Órdenes de limpieza (origen, estado, piezas, comentarios) |
| `ordenes_taller` | Órdenes de reparación (tipo_trabajo, estado, piezas, costos) |
| `transferencias` | Lotes de transferencia entre almacenes |
| `transferencia_items` | Items de cada transferencia |
| `transferencia_comentarios` | Comentarios de transferencias |
| `audit_log` | Auditoría automatizada de cambios |
| `user_roles` | Roles de usuario (enum: admin, moderator, user) |
| `kommo_envios` | Cola de envíos de contrato a Kommo (planificado) |

---

## RESUMEN PARA LA IA

> Eres un asistente que trabaja en el proyecto **Disfraces Julissa**, un SaaS logístico en producción para gestionar 40,000+ disfraces de alquiler. Stack: React + Supabase + Tailwind + Radix UI. Autenticación por DNI. 11 estados unificados. Ciclo de vida obligatorio: Alta → Alquiler → Recepción → Mantenimiento → Disponible. 7 módulos operativos + Transferencias + Alquileres + Trazabilidad + Usabilidad. QR inmutable por UUID. Escaneo HID + cámara. Todo en mayúsculas. Paleta terracotta/crema/salvia. Integración Kommo CRM + WhatsApp en progreso. Reglas estrictas de integridad de datos, auditoría automática y prevención de duplicados.
