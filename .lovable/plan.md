## Problema
En el paso "Identificación" del Alta de Disfraz, el campo **Subcategorías** abre un popover muy alto (max-h 60vh + lista larga) que cubre casi toda la pantalla del modal. Además, las subcategorías ya seleccionadas se apilan dentro del trigger como badges, lo que hace que el botón crezca verticalmente y empuje el resto del formulario.

## Objetivo
Mejorar la presentación del MultiSelect de Subcategorías para que:
1. El trigger se mantenga **compacto** (altura fija de una línea, mostrando un resumen tipo "3 seleccionadas").
2. El popover sea **más bajo** y no tape el resto del formulario dentro del modal.
3. Las **subcategorías elegidas** se muestren como chips removibles **debajo** del select, no dentro del trigger.
4. Mantener búsqueda, selección múltiple y botón limpiar.

## Cambios

### 1. `src/components/ui/multi-select.tsx`
- Nuevo prop opcional `summaryMode?: "chips" | "count"` (default `"chips"`, como hoy).
- Cuando `summaryMode === "count"`:
  - El trigger muestra una sola línea: `"N seleccionadas"` o el placeholder si vacío.
  - Altura del trigger fija (`h-10`, sin `min-h` ni wrap).
- Reducir `max-h-[60vh]` de la lista interna a `max-h-[240px]` para que el popover no domine el modal.
- Añadir `collisionPadding={12}` y `sideOffset={4}` al `PopoverContent` para que respete bordes del Dialog.

### 2. `src/components/inventory/DisfrazForm.tsx` — paso Identificación
Reemplazar el bloque actual del MultiSelect de Subcategorías por:

```tsx
<div>
  <Label>Subcategorías</Label>
  <MultiSelect
    summaryMode="count"
    options={subOptions}
    value={form.subcategorias}
    onChange={(v) => set("subcategorias", v)}
    placeholder={subOptions.length === 0 ? "Sin opciones disponibles" : "Seleccionar..."}
    emptyText="Sin opciones disponibles"
  />
  {form.subcategorias.length > 0 && (
    <div className="flex flex-wrap gap-1 mt-2">
      {form.subcategorias.map((s) => (
        <Badge key={s} variant="secondary" className="gap-1 pr-1 text-xs">
          {s}
          <button
            type="button"
            onClick={() => set("subcategorias", form.subcategorias.filter((v) => v !== s))}
            className="ml-0.5 rounded-sm hover:bg-muted-foreground/20 p-0.5"
            aria-label={`Quitar ${s}`}
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      ))}
    </div>
  )}
</div>
```

(Importar `X` de `lucide-react` y `Badge` ya está importado.)

## Lo que NO cambia
- Lógica de guardado, payload, BD, validaciones ni los demás pasos del wizard.
- Comportamiento del MultiSelect en otros lugares (siguen usando `summaryMode="chips"` por defecto).
- Filtros del listado de Inventario.

## Resultado visual
- Trigger Subcategorías: una sola línea con "Seleccionar..." o "3 seleccionadas".
- Popover: ~240px de alto con buscador y lista scrollable, no tapa el resto del formulario.
- Chips de seleccionadas se muestran como una tira ordenada debajo del campo, removibles con la "x".
