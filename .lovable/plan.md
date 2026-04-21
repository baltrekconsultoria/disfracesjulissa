

## Manual funcional del aplicativo — Word descargable

Voy a generar un único archivo **Word (.docx)** profesional, listo para descargar y entregar al cliente, con el contenido completo de los 7 módulos del aplicativo Disfraces Julissa. Incluye marcadores explícitos de dónde insertar los pantallazos para que tú o el cliente los peguen después.

### Qué entrego

**Archivo:** `/mnt/documents/Manual_Funcional_Disfraces_Julissa.docx`

### Estructura del documento

1. **Portada** — Título, logo placeholder, versión, fecha
2. **Tabla de contenido** automática
3. **Introducción** — Propósito del sistema, alcance, usuarios
4. **Acceso al sistema** — Login con DNI, recuperación de contraseña, permisos
5. **Módulo Inventario**
   - Listado, búsqueda y filtros
   - Alta de disfraz (wizard 4 pasos: Identificación, Ubicación, Piezas, Condición)
   - Edición y cambio rápido de estado
   - Detalle del disfraz e impresión QR
   - Baja lógica
   - Los 11 estados unificados (tabla de semántica visual)
6. **Módulo Ubicaciones** — Árbol 5 niveles, CRUD de nodos, estructura Breña/Lince
7. **Módulo Movimientos** — Registro automático, filtros, lectura de trazabilidad
8. **Módulo Recepción** — Devolución por escaneo, inspección de piezas, comentarios, generación de orden de lavandería
9. **Módulo Lavandería** — Cola, prioridades, inspección obligatoria, ruteo a Inventario o Taller
10. **Módulo Taller** — 15 categorías de reparación, cierre, re-ingresos
11. **Trazabilidad QR** — Línea de tiempo, métricas
12. **Módulo Usuarios** — Alta, matriz de permisos, reset de contraseña
13. **Anexos transversales** — Hardware HID, estrategia QR, mayúsculas, paleta de marca, prioridades, auditoría

### Formato de cada caso de uso

Cada caso seguirá esta estructura uniforme para que sea fácil de leer y de armar diapositivas posteriores:

- **Título del caso**
- **Quién lo ejecuta** (rol/permiso)
- **Precondiciones**
- **Pasos numerados** con marcador `[📸 SCREENSHOT: descripción exacta de qué capturar]`
- **Resultado esperado**
- **Reglas de negocio aplicadas**
- **Errores comunes / validaciones**

### Estilo visual

- Paleta de marca Disfraces Julissa (Terracotta `#B85042`, Crema `#E7E8D1`, Salvia `#A7BEAE`)
- Tipografía limpia (Calibri/Arial)
- Headings jerárquicos para TOC automática
- Tablas con padding y bordes suaves para los 11 estados, permisos y categorías
- Recuadros de "Nota" y "Importante" destacados
- Marcadores de pantallazo visualmente diferenciados (fondo crema)

### Uso posterior por el cliente / ChatGPT

El cliente puede:
- Entregar el Word tal cual como manual operativo
- Insertar pantallazos en cada marcador `[📸 SCREENSHOT: ...]`
- Pasar el Word a ChatGPT para convertirlo en diapositivas (PowerPoint) con los pantallazos ya integrados

### Archivos a producir

- `/mnt/documents/Manual_Funcional_Disfraces_Julissa.docx` (~30-50 páginas estimadas)

Sin cambios en el código del aplicativo — es solo generación del artefacto descargable.

