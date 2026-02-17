

## Rediseño de Paleta de Colores - Disfraces Julissa

### Analisis del Logo
Del logo se extraen estos colores clave:
- **Rojo-Naranja vibrante** (la letra "j"): aproximadamente `hsl(10, 92%, 55%)`
- **Naranja calido** (parte del gradiente): `hsl(30, 95%, 55%)`
- **Amarillo festivo**: `hsl(45, 95%, 60%)`
- **Turquesa/Cian** (parte superior del gradiente): `hsl(175, 70%, 48%)`

### Principios de Armonia Visual
- **Color primario**: Rojo-naranja del logo (energico, festivo, identidad de marca)
- **Color de acento**: Turquesa/cian del gradiente (complementario, frescura)
- **Fondos**: Neutros calidos con un toque cremoso para suavizar la intensidad
- **Sidebar**: Tono oscuro neutro-calido con detalles en rojo-naranja
- **Estados semanticos**: Se mantienen verde (exito), amarillo (advertencia), azul (info), rojo (destructivo)

### Paleta Propuesta (Modo Claro)

| Variable | Actual (burgundy) | Nuevo (rojo-naranja) | Razon |
|---|---|---|---|
| `--primary` | `350 65% 38%` | `10 85% 52%` | Rojo-naranja del logo como color principal |
| `--primary-foreground` | `30 25% 97%` | `0 0% 100%` | Blanco puro para contraste sobre rojo |
| `--accent` | `25 80% 52%` | `175 65% 45%` | Turquesa del gradiente del logo |
| `--accent-foreground` | `30 25% 97%` | `0 0% 100%` | Blanco sobre turquesa |
| `--background` | `30 25% 97%` | `35 30% 97%` | Crema muy sutil, mas calido |
| `--ring` | `350 65% 38%` | `10 85% 52%` | Mismo que primary |
| `--sidebar-primary` | `350 65% 55%` | `10 85% 55%` | Rojo-naranja para el sidebar |
| `--sidebar-ring` | `350 65% 55%` | `10 85% 55%` | Consistente con sidebar-primary |

### Paleta Modo Oscuro
Los mismos ajustes de tono aplicados al modo oscuro, elevando ligeramente la luminosidad del primary para mantener visibilidad sobre fondos oscuros.

### Archivos a modificar

**`src/index.css`** (unico archivo)
- Actualizar todas las variables CSS en `:root` (modo claro)
- Actualizar todas las variables CSS en `.dark` (modo oscuro)
- Mantener las mismas variables semanticas (success, warning, info, destructive)
- No se tocan fuentes ni estructura

### Resultado esperado
- La app se sentira alineada con la marca Disfraces Julissa
- Los botones principales seran rojo-naranja (identidad del logo)
- Los acentos turquesa daran frescura y contraste armonioso
- El sidebar oscuro con detalles rojo-naranja mantendra profesionalismo
- Los fondos cremosos suavizaran la interfaz sin perder calidez

### Detalle tecnico completo de variables

**Modo Claro (:root)**
```text
--background:          35 30% 97%
--foreground:          15 15% 15%
--card:                35 25% 99%
--card-foreground:     15 15% 15%
--popover:             35 25% 99%
--popover-foreground:  15 15% 15%
--primary:             10 85% 52%
--primary-foreground:  0 0% 100%
--secondary:           35 18% 92%
--secondary-foreground: 15 15% 20%
--muted:               35 14% 94%
--muted-foreground:    15 8% 46%
--accent:              175 65% 45%
--accent-foreground:   0 0% 100%
--destructive:         0 72% 51%
--destructive-foreground: 0 0% 100%
--border:              35 18% 88%
--input:               35 18% 88%
--ring:                10 85% 52%
--sidebar-background:  15 18% 14%
--sidebar-foreground:  35 15% 85%
--sidebar-primary:     10 85% 55%
--sidebar-primary-foreground: 0 0% 100%
--sidebar-accent:      15 15% 20%
--sidebar-accent-foreground: 35 15% 90%
--sidebar-border:      15 12% 22%
--sidebar-ring:        10 85% 55%
```

**Modo Oscuro (.dark)**
```text
--background:          15 18% 10%
--foreground:          35 15% 90%
--card:                15 16% 14%
--card-foreground:     35 15% 90%
--popover:             15 16% 14%
--popover-foreground:  35 15% 90%
--primary:             10 85% 55%
--primary-foreground:  0 0% 100%
--secondary:           15 12% 20%
--secondary-foreground: 35 15% 85%
--muted:               15 10% 18%
--muted-foreground:    35 10% 55%
--accent:              175 65% 45%
--accent-foreground:   0 0% 100%
--destructive:         0 62.8% 30.6%
--destructive-foreground: 0 0% 100%
--border:              15 12% 22%
--input:               15 12% 22%
--ring:                10 85% 55%
--sidebar-background:  15 20% 8%
--sidebar-foreground:  35 15% 85%
--sidebar-primary:     10 85% 55%
--sidebar-primary-foreground: 0 0% 100%
--sidebar-accent:      15 15% 15%
--sidebar-accent-foreground: 35 15% 90%
--sidebar-border:      15 12% 16%
--sidebar-ring:        10 85% 55%
```
