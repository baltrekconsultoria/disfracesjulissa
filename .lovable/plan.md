# Regenerar Manuales con Capturas Reales

## Objetivo
Reemplazar los mockups dibujados por capturas reales de pantalla de la aplicación en ambos PDFs, y corregir la definición de "Canje" en la página 9 del Manual de Operación.

## Cambios

### 1. Corrección de texto (Manual de Operación, pág. 9)
Actualizar la descripción del estado **Canje** a:
> "Se entrega a influencer o instituciones públicas/privadas con finalidad comercial."

### 2. Capturas reales de la aplicación
Usar `browser--navigate_to_sandbox` + `browser--screenshot` para capturar las pantallas reales en viewport 1366×768 (estándar de oficina). Las capturas se guardan en `/tmp/shots/` y se insertan en el PDF con `reportlab` (`Image` flowable, ancho ~16cm, con marco sutil y leyenda).

#### Manual de Operación (capturas requeridas)
- `/login` — pantalla de inicio de sesión con DNI
- `/` — Dashboard / inicio
- `/inventario` (lista) — tabla con filtros, badges de estado reales
- `/inventario` → "Registrar disfraz" — wizard paso 1, 2, 3, 4
- `/inventario/[sku]` — ficha de detalle de un disfraz real
- `/ubicaciones` — árbol de ubicaciones (Breña + Lince)
- `/movimientos` — tabla de movimientos
- `/recepcion` — pantalla de recepción + escaneo
- `/lavanderia` — listado y flujo de inspección
- `/taller` — listado y categorías de reparación
- `/trazabilidad` — timeline QR de un SKU real
- `/clientes` — listado de clientes (si existe)

#### Manual del Administrador (capturas requeridas)
- `/usuarios` — listado de usuarios
- `/usuarios` → form de creación/edición + matriz de permisos
- `/usuarios` → diálogo de reseteo de contraseña
- `/usabilidad` — KPIs, gráficos de actividad, último ingreso, matriz módulo×usuario

### 3. Captura: protocolo
1. Login automático con cuenta admin (Roberto Archimbaud) — solicitar al usuario si la sesión del navegador no está activa.
2. Para cada ruta: navegar, esperar render (loaders fuera), screenshot, guardar PNG.
3. QA: revisar cada PNG antes de insertar; si una pantalla muestra estado vacío, hacer scroll/filtrar para mostrar contenido real.

### 4. Regeneración del PDF
- Reescribir `/tmp/manual.py`:
  - Eliminar funciones `draw_layout`, `draw_sidebar`, `header_bar`, `table_rows` (mockups).
  - Reemplazar cada bloque visual por `Image('/tmp/shots/xxx.png', width=16*cm, height=auto)` con borde fino terracota y caption "Figura N. Descripción".
  - Mantener portada, índice, tipografía y paleta corporativa (#B85042 / #E7E8D1 / #A7BEAE).
- Versionar como `manual-operativo-disfraces-julissa_v2.pdf` y `manual-administrador-disfraces-julissa_v2.pdf` en `/mnt/documents/`.

### 5. QA visual obligatorio
Convertir cada PDF a imágenes (`pdftoppm -r 120`) y revisar página por página: capturas nítidas, no recortadas, sin solapamientos, leyendas correctas, paginación continua. Iterar hasta dejarlo limpio.

## Detalles técnicos
- Lib: `reportlab` (Platypus) + `Pillow` para redimensionar.
- Si una captura excede el alto disponible, escalar manteniendo proporción y, si hace falta, partir en dos páginas con la misma figura.
- Si el navegador requiere login y no hay sesión, pediré al usuario que inicie sesión en el preview antes de continuar (no automatizo credenciales sin permiso).

## Riesgos
- Algunas pantallas pueden mostrar datos sensibles; el manual del admin ya autoriza nombres reales, el operativo intentará evitar primer plano de DNIs/celulares cuando sea posible (recortando o usando filtros que no expongan PII innecesaria).
