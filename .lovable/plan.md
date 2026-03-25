

## Plan: Optimizar sidebar para móvil y tablet

### Problema
El sidebar tiene ancho fijo de 256px (`w-64`) y siempre está visible, lo que en móvil (391px) cubre casi toda la pantalla y el contenido queda tapado detrás con `pl-64`.

### Solución
Convertir el sidebar en un **drawer lateral** en pantallas pequeñas (< 768px) usando Sheet de shadcn, y mantener el sidebar fijo en desktop.

### Cambios

**`src/components/layout/AppLayout.tsx`**
- Importar `useIsMobile` 
- En móvil: mostrar un header con botón hamburguesa (Menu icon) + logo, sin `pl-64` en el main
- En desktop: mantener layout actual sin cambios

**`src/components/layout/AppSidebar.tsx`**
- Extraer el contenido del sidebar a un componente interno `SidebarContent`
- Exportar `SidebarContent` para reutilizarlo
- En desktop: renderizar el `<aside>` fijo como ahora
- En móvil: `AppLayout` lo renderiza dentro de un `<Sheet>` (drawer lateral)
- Al hacer clic en un enlace en móvil, cerrar el drawer automáticamente

### Archivos a modificar
- `src/components/layout/AppSidebar.tsx` — extraer `SidebarContent`
- `src/components/layout/AppLayout.tsx` — responsive con Sheet en móvil + header hamburguesa

### Resultado
- **Desktop/Laptop**: Sin cambios, sidebar fijo a la izquierda
- **Tablet/Móvil**: Header compacto con hamburguesa, sidebar se abre como drawer lateral, contenido usa todo el ancho

