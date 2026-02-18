

# Plan: QR con URL completa + ruta de detalle por escaneo

## Problema actual
El QR codifica solo el UUID del disfraz. Los escaneres 2D industriales lo leen sin problema, pero los celulares no saben que hacer con un texto que no es URL.

## Solucion propuesta
Cambiar el contenido del QR para que incluya la URL completa de la aplicacion, y crear una ruta que reciba ese UUID y muestre el detalle del disfraz.

## Cambios

### 1. Nueva ruta `/disfraz/:id`
- Crear una nueva pagina `src/pages/DisfrazPage.tsx`
- Recibe el UUID del disfraz desde la URL
- Carga los datos del disfraz y muestra su detalle (reutilizando el componente `DisfrazDetail` existente)
- Ruta protegida (requiere autenticacion)

### 2. Registrar la ruta en App.tsx
- Agregar `<Route path="/disfraz/:id" ...>` dentro de `ProtectedRoute`

### 3. Actualizar el QR para codificar la URL completa
- En `QRLabelPrint.tsx`: cambiar el valor del QR de `disfrazId` a `https://disfracesjulissa.lovable.app/disfraz/{disfrazId}`
- En `DisfrazDetail.tsx`: actualizar el QR mini del encabezado de la misma forma
- Usar una variable base URL para facilitar cambios futuros

### Resultado
- Escaneres 2D: siguen funcionando, leen la URL y la envian como texto
- Celulares: abren la URL directamente en el navegador y ven el detalle del disfraz
- El QR sigue siendo del mismo tamano y nivel de correccion H

## Seccion tecnica

### Archivos a crear
- `src/pages/DisfrazPage.tsx` - Pagina que extrae el `:id` de la URL, consulta el disfraz y muestra el detalle

### Archivos a modificar
- `src/App.tsx` - Agregar ruta `/disfraz/:id`
- `src/components/inventory/QRLabelPrint.tsx` - Cambiar `value={disfrazId}` por `value={\`${BASE_URL}/disfraz/${disfrazId}\`}`
- `src/components/inventory/DisfrazDetail.tsx` - Mismo cambio en el QR mini del encabezado

### Consideraciones
- La URL publicada es `https://disfracesjulissa.lovable.app`, se usara como base
- El QR con URL es mas largo que un UUID solo, pero con el tamano actual de 3.5cm y correccion H, hay capacidad de sobra
- Los disfraces existentes tendran QR con UUID viejo; habria que reimprimir las etiquetas

