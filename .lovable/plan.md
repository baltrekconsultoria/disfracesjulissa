# Selector de ubicación ágil — Paso 2 del Alta

Reemplazar el árbol expandible por **un solo input de búsqueda inteligente** con atajos. Sin tabs, sin modos, sin columnas. Mínima fricción.

## Cómo se verá

```text
┌──────────────────────────────────────────────────┐
│ Ubicación inicial                                │
│ ┌──────────────────────────────────────────────┐ │
│ │ 🔍  Escribe almacén, bloque o sector...    │ │
│ └──────────────────────────────────────────────┘ │
│                                                   │
│ Recientes                                         │
│  • Lince › P1 › B.Amarillo › Sec1 › Sector A    │
│  • Lince › P1 › B.Amarillo › Sec1 › Sector B    │
│  • Breña › P2 › B.Rojo › Sec3 › Sector C        │
│                                                   │
│ ✓ Seleccionado:                                  │
│   Almacén Lince › Piso 1 › ... › Sector A    [x]│
└──────────────────────────────────────────────────┘
```

Al escribir, debajo del input aparece una lista de resultados (máx 8) con la **ruta completa resaltada**. Enter o click selecciona. Listo.

## Comportamiento

1. **Input único con autocomplete**
   - Busca solo en **sectores hoja** (lo único asignable) por su `path` completo.
   - Match por palabras sueltas en cualquier orden: "lince amarillo a" encuentra "Almacén Lince › Piso 1 › Bloque Amarillo › ... › Sector A".
   - Insensible a mayúsculas/acentos.
   - Resultados muestran ruta completa con las palabras coincidentes en **negrita**.
   - Teclado: ↑↓ navega, Enter selecciona, Esc limpia.

2. **Recientes (sin configurar nada)**
   - Las últimas 5 ubicaciones usadas por el usuario en altas previas, guardadas en `localStorage` por DNI.
   - Se muestran como chips clickeables debajo del input cuando está vacío.
   - 1 clic = ubicación seleccionada.

3. **Selección visible y editable**
   - Una vez elegido, se muestra la ruta completa con botón [x] para cambiar.
   - Al hacer clic en [x] vuelve al input vacío.

## Lo que se elimina

- El árbol con 5 niveles de expansión (`UbicacionTreeSelect`).
- Los clics para expandir cada nivel.
- El scroll vertical largo entre nodos.

## Detalles técnicos

- Componente nuevo: `src/components/inventory/alta/UbicacionQuickSelect.tsx` usando `Command` de shadcn (`cmdk`).
- Reutiliza `useUbicaciones()` que ya carga todos en memoria → búsqueda instantánea client-side.
- `useMemo` para precalcular `{ id, path, searchTokens }[]` solo de sectores (`tipo === 'sector'`).
- Match: normaliza con `String.prototype.normalize('NFD').replace(/[\u0300-\u036f]/g,'')` para acentos, split por espacios, `every(token => path.includes(token))`.
- Recientes: `localStorage` key `julissa:ubicaciones-recientes:{dni}`, array de `{id, path}` con cap de 5, dedupe.
- Al guardar el disfraz, hook `useCreateDisfraz` (o donde se confirme) pushea el sector usado a recientes.
- Reemplaza el uso de `UbicacionTreeSelect` en `DisfrazForm.tsx` paso 2. El árbol queda intacto en el módulo Ubicaciones (gestión), no se toca.

## Ganancia esperada

- **3 letras + Enter** = ubicación seleccionada (≈2 s).
- **1 clic en reciente** = caso más común al registrar lote (≈1 s).
- Antes: 4-5 clics de expansión + scroll (≈15-20 s).
