## Resumen Paso 4 — rediseño + listado de piezas por disfraz

Objetivo: que el Paso 4 muestre el detalle del/los disfraz(es) de forma ordenada y estética, incluyendo las **piezas** de cada disfraz para que se vean al momento de generar el contrato.

### Archivo único a modificar
`src/components/alquileres/AlquilerWizard.tsx` (bloque `step === 4`, líneas 716–751).

### Cambios

**1. Tres tarjetas semánticas en el Resumen**

- **Cliente:** nombre, DNI y celular (si existen).
- **Disfraces (N):** lista de "row cards" — una tarjeta por disfraz.
- **Fechas y pago:** Recoge → Devuelve, Total / A cuenta / Resta, medio de pago, Garantía PENDIENTE, aviso de Traslado si aplica.

Tipografía: títulos de tarjeta `text-xs uppercase tracking-wide text-muted-foreground`; spacing `space-y-3` entre tarjetas.

**2. Row card por disfraz con piezas**

Cada disfraz en su propio bloque (`border rounded-md p-3`), separados por gap:

```
┌──────────────────────────────────────────┐
│ ① DJ-000640                  S/ 80.00    │
│   JESSIE EQUIPO ROCKET                   │
│   Talla S · Lince P1  [⚠ Traslado]       │
│   ─────────────────────────────────────  │
│   Piezas (4):                            │
│   • Polera   • Pantalón                  │
│   • Guantes  • Gorro                     │
└──────────────────────────────────────────┘
```

- Badge numerado circular solo si hay >1 disfraz.
- Header: SKU mono pequeño + precio a la derecha; nombre en `font-medium`; metadata (talla · almacén) en `text-xs muted`.
- **Piezas:** se obtienen con un nuevo subcomponente `<PiezasResumen disfrazId={d.id} />` que usa el hook ya existente `usePiezas(disfrazId)`:
  - Render como chips/badges pequeños (`Badge variant="secondary"` con `nombre_pieza`).
  - Si `estado_pieza !== "ok"` el chip muestra color de alerta (dañado/perdido/en_reparacion → warning/destructive).
  - Encabezado: `Piezas (N):` en `text-xs muted`. Si no hay piezas registradas: `Sin piezas registradas` en `text-xs muted italic`.
  - Loading: skeleton de 3 chips para no romper layout.
- Contenedor de la lista de disfraces con `max-h-72 overflow-y-auto` por si hay muchos.

**3. Sección Fechas y pago**

- Grid `grid-cols-2 sm:grid-cols-4` con label arriba (xs muted) y valor abajo:
  - Recoge (dd/MM/yyyy) · Devuelve (dd/MM/yyyy) · Total · Resta.
- Línea secundaria: A cuenta · Medio de pago · Garantía PENDIENTE.
- Resta en `text-warning` si >0, `text-success` si 0.
- Aviso de Traslado interno (cuando `anyRequiereTraslado`) se mantiene como banner amarillo dentro de esta tarjeta.

**4. Sin cambios fuera de `step === 4`**

- No se toca lógica de creación, generación de contrato, totales ni PDF.
- HID/cámara, navegación entre pasos, borrador y footer del Dialog quedan idénticos.
- Funciona igual para 1 disfraz (modo finalize) y para N disfraces.

### Detalle técnico

- Nuevo subcomponente local dentro del mismo archivo:
  ```tsx
  function PiezasResumen({ disfrazId }: { disfrazId: string }) {
    const { data: piezas = [], isLoading } = usePiezas(disfrazId);
    // render chips...
  }
  ```
- Importar `usePiezas` desde `@/hooks/useDisfraces`.
- Color de chips por estado: `ok` → secondary; `dañado` / `en_reparacion` → `bg-warning/10 text-warning`; `perdido` → `bg-destructive/10 text-destructive`.

### No-regresión

- Cambios puramente presentacionales y de fetch de datos ya existentes (RLS y queries ya validados en otros módulos).
- Responsive verificado: móvil 1 col, ≥sm grid 4 cols para fechas.

¿OK para implementar?
