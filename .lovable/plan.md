

# Plan: Ampliar a 5 niveles e insertar datos reales de Lince y Breña

## Resumen

Se ampliara la jerarquia de ubicaciones de 3 niveles (Almacen > Piso > Cuarto) a 5 niveles (Almacen > Piso > Bloque > Seccion > Sector). Se desactivaran los datos de prueba actuales y se cargaran los datos reales de ambos almacenes del cliente.

## Datos existentes a considerar

- 3 disfraces tienen ubicacion asignada (apuntan a ubicaciones de tipo "cuarto" que son datos de prueba)
- 15 ubicaciones activas (datos de prueba: Almacen Principal, Almacen Lince, Almacen Sur)
- El trigger `fn_validate_ubicacion_cuarto` valida que solo se asignen disfraces a tipo "cuarto"

## Paso 1: Migracion de base de datos

Una sola migracion SQL que:
1. Agrega `bloque`, `seccion`, `sector` al ENUM `ubicacion_tipo`
2. Convierte las ubicaciones existentes de tipo `cuarto` a `sector` (para mantener FK validas)
3. Actualiza el trigger `fn_validate_ubicacion_cuarto` para validar contra `sector` en vez de `cuarto`

## Paso 2: Desactivar datos de prueba e insertar datos reales

Usando el insert tool:
1. Desactivar todas las ubicaciones de prueba existentes (`activo = false`)
2. Limpiar `ubicacion_id` de los 3 disfraces afectados (ya que las ubicaciones de prueba no son reales)
3. Insertar los datos reales en orden jerarquico:

### Almacen Lince (segun imagen 1)
- **Almacen Lince**
  - **Piso 1**
    - Bloque Rojo: Secciones 1-4, cada una con Sectores A-F
    - Bloque Amarillo: Secciones 1-5, Sectores A-E
    - Bloque Fucsia: Secciones 1-6, Sectores A-F
    - Bloque Rosado: Secciones 1-3, Sectores A-E
    - Bloque Anaranjado: Secciones 1-6, Sectores A-E
    - Bloque Blanco: Secciones 1-10, Sectores A-E
    - Bloque Verde: Seccion 1, Sector A
    - Bloque Azul: Secciones 1-10, Sectores A-F
    - Bloque Morado: Secciones 1-3, Sectores A-D
    - Bloque Negro: Secciones 1-6, Sectores A-E
    - Bloque Marron: Secciones 1-5, Sectores A-E

### Almacen Principal Breña (segun imagen 2)
- **Almacen Principal (Breña)**
  - **Piso Frontis 1 (101)**
    - Bloque Rojo: Secciones 1-4, Sectores A-F
    - Bloque Amarillo: Secciones 1-5, Sectores A-E
    - Bloque Azul: Secciones 1-10, Sectores A-F
    - Bloque Verde: Seccion 1, Sector A
    - Bloque Blanco: Secciones 1-17, Sectores A-E
  - **Frontis 2 (103)**
    - Bloque Rojo: Secciones 1-2, Sectores A-D
    - Bloque Amarillo: Secciones 1-4, Sectores B-D
    - Bloque Azul: Secciones 1-17, Sectores A-G
    - Bloque Verde: Seccion 1, Sector A
    - Bloque Blanco: Secciones 1-6, Sectores A-D
  - **Frontis 3 (104)**
    - Bloque Rojo: Secciones 1-4, Sectores A-D
    - Bloque Amarillo: Secciones 1-2, Sectores A-E
    - Bloque Azul: Secciones 1-18, Sectores A-F
    - Bloque Verde: Secciones 1-2, Sectores A-F

> Nota: Los datos exactos de sectores por seccion se interpretaran de las imagenes. Si algun detalle no coincide exactamente, se podra ajustar despues desde el modulo de ubicaciones.

## Paso 3: Actualizar codigo frontend

### `src/hooks/useUbicaciones.ts`
- Ampliar `UbicacionTipo` a incluir `"bloque" | "seccion" | "sector"`
- Actualizar `UBICACION_TIPOS` con 5 opciones y etiquetas en español
- Actualizar `CHILD_TIPO`: almacen->piso, piso->bloque, bloque->seccion, seccion->sector, sector->null

### `src/components/ubicaciones/UbicacionesTree.tsx`
- Agregar iconos para bloque (`LayoutGrid`), seccion (`Grid3X3`), sector (`MapPin`)
- Actualizar el mapa `TIPO_ICON` con los 5 tipos
- Cambiar texto descriptivo para reflejar los 5 niveles

### `src/components/inventory/alta/UbicacionTreeSelect.tsx`
- Cambiar condicion `isCuarto` por `isSector` (tipo === "sector")
- Agregar iconos para bloque, seccion, sector en el mapa `ICONS`

## Seccion tecnica

### Migracion SQL
```sql
ALTER TYPE ubicacion_tipo ADD VALUE IF NOT EXISTS 'bloque';
ALTER TYPE ubicacion_tipo ADD VALUE IF NOT EXISTS 'seccion';
ALTER TYPE ubicacion_tipo ADD VALUE IF NOT EXISTS 'sector';

-- Migrar cuarto -> sector
UPDATE ubicaciones SET tipo = 'sector' WHERE tipo = 'cuarto';

-- Actualizar trigger
CREATE OR REPLACE FUNCTION fn_validate_ubicacion_cuarto() ...
  IF v_tipo != 'sector' THEN RAISE EXCEPTION 'Solo se puede asignar ubicación de tipo SECTOR';
```

### Insercion de datos
Se usara el insert tool para ejecutar los INSERT masivos de ubicaciones. El trigger `compute_ubicacion_path` calculara automaticamente los campos `path` y `level`.

### Volumen estimado de registros
- Almacen Lince: ~2 almacen + 1 piso + 11 bloques + ~60 secciones + ~300 sectores = ~375 registros
- Almacen Breña: ~1 almacen + 3 pisos + ~19 bloques + ~80 secciones + ~400 sectores = ~503 registros
- Total aproximado: ~878 registros nuevos

### Archivos a modificar
| Archivo | Cambio |
|---------|--------|
| Nueva migracion SQL | ENUM + trigger |
| `src/hooks/useUbicaciones.ts` | Tipo, constantes |
| `src/components/ubicaciones/UbicacionesTree.tsx` | Iconos, texto |
| `src/components/inventory/alta/UbicacionTreeSelect.tsx` | Condicion sector, iconos |

