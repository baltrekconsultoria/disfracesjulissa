

## Analysis

The database already has **Piso 1** (id: `9ae1b509`) under Almacén Principal (Breña) but it has **no blocks** underneath it. There's also a duplicate entry **"Piso uno"** that should be cleaned up. **Piso 4** does not exist yet.

### Current state of Breña
- Frontis 1 (101) → 5 bloques con secciones/sectores ✓
- Frontis 2 (103) → 5 bloques con secciones/sectores ✓
- Frontis 3 (104) → 4 bloques con secciones/sectores ✓
- **Piso 1** → vacío (sin bloques)
- **"Piso uno"** → duplicado, debe eliminarse

### Plan

1. **Limpiar duplicado**: Soft-delete "Piso uno" (id: `c999a715`)

2. **Poblar Piso 1** con 7 bloques y sus secciones/sectores según la imagen:
   - Bloque Rojo: Secciones 1-13, Sectores A-F
   - Bloque Amarillo: Secciones 1-25, Sectores A-F
   - Bloque Azul: Secciones 1-10, Sectores A-F
   - Bloque Verde: Secciones 1-16, Sectores A-F
   - Bloque Blanco: Secciones 1-7, Sectores A-D
   - Bloque Anaranjado: Secciones 1-27, Sectores A-B
   - Bloque Negro: Secciones 1-23, Sectores A-G

3. **Crear Piso 4** bajo Almacén Principal (Breña) con 5 bloques:
   - Bloque Marrón, Bloque Amarillo, Bloque Azul, Bloque Verde, Bloque Blanco

### Pregunta pendiente

La imagen no muestra las secciones y sectores para **Piso 4**. Necesito que me proporciones esa información para completar la carga de datos (cuántas secciones tiene cada bloque y qué sectores llevan).

### Ejecución

Se usarán inserciones SQL directas con `DO` blocks y loops para generar la jerarquía completa automáticamente, igual que se hizo con los Frontis.

