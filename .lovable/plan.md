

## Diagnóstico

El código ya tiene `.range(0, 4999)` aplicado, pero la solicitud de red capturada en tu navegador **no incluye el header Range**, lo que indica que estás viendo una versión cacheada de la página anterior al cambio. 

Sin embargo, para hacerlo más robusto y evitar que esto vuelva a pasar si los datos crecen, voy a implementar una función de paginación automática.

## Cambios

**`src/hooks/useUbicaciones.ts`** — Reemplazar la consulta simple con una función `fetchAllRows` que pagina automáticamente en lotes de 1000:

```typescript
queryFn: async () => {
  const allData: Ubicacion[] = [];
  let offset = 0;
  const batchSize = 1000;
  let hasMore = true;

  while (hasMore) {
    const { data, error } = await supabase
      .from("ubicaciones")
      .select("*")
      .eq("activo", true)
      .order("path")
      .range(offset, offset + batchSize - 1);
    if (error) throw error;
    if (data && data.length > 0) {
      allData.push(...(data as Ubicacion[]));
      offset += batchSize;
      hasMore = data.length === batchSize;
    } else {
      hasMore = false;
    }
  }
  return allData;
},
```

Esto garantiza que **todos** los registros se carguen sin importar el volumen, y Piso 1 y Piso 4 aparecerán correctamente. Después de aplicar el cambio, refresca la página para ver los resultados.

