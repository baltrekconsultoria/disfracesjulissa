## Objetivo
Eliminar las flechas (spin buttons) de subir/bajar que aparecen en los campos numéricos del módulo de Alquileres, ya que inducen a error al usuario al digitar montos decimales.

## Alcance
Aplica a todos los `<input type="number">` de la aplicación, incluyendo los del wizard de Alquileres:
- Total (S/)
- A cuenta (S/)
- Garantía — Monto (S/)

## Implementación
Agregar reglas CSS globales en `src/index.css` dentro del layer base para ocultar los spin buttons nativos del navegador:

```css
/* Ocultar flechas de number inputs */
input[type="number"]::-webkit-inner-spin-button,
input[type="number"]::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}
input[type="number"] {
  -moz-appearance: textfield;
}
```

Esto cubre WebKit/Blink (Chrome, Edge, Safari) y Firefox sin afectar la funcionalidad de teclado ni la validación numérica.

## Archivos a modificar
- `src/index.css` — añadir las reglas CSS.

## Sin cambios en
- Hooks, componentes React ni lógica de negocio.
- Esquema de base de datos ni migraciones.