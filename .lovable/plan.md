

## Problema identificado

En la captura se ve el filtro **Estado = "Baja"** activo junto con el toggle **"Solo activos" = ON**. Los disfraces con estado "Baja" tienen `activo = false` por definición (el trigger de base de datos lo establece así). Esto crea un conflicto: el toggle filtra `activo = true` mientras el estado "Baja" solo existe en registros con `activo = false`, resultando siempre en 0 resultados.

## Solución

Modificar `src/components/inventory/InventoryList.tsx`:

1. **Auto-desactivar "Solo activos"** cuando el usuario selecciona el filtro de estado "Baja". Al cambiar `estadoFilter` a `"baja"`, forzar `soloActivos = false` automáticamente.

2. **Deshabilitar visualmente el toggle** mientras el filtro de estado sea "Baja", para que el usuario entienda que no aplica en ese contexto. Mostrar un tooltip explicativo.

3. **Restaurar el toggle** cuando el usuario cambie el filtro de estado a otro valor o lo limpie.

### Archivo afectado
- `src/components/inventory/InventoryList.tsx` — lógica del `onChange` del Select de estado y estado del Switch.

