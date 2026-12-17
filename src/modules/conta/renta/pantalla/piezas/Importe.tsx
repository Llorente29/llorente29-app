// src/modules/conta/renta/pantalla/piezas/Importe.tsx
//
// Renta · R2 · Un importe con los céntimos más pequeños y el color de su sentido (diseno_premium.md §3.3).
// El texto es siempre el valor final (lector de pantalla, e2e y capturas): la entrada solo sube y aparece (§6).
import { euros, partesEuros, sentido } from '../formato'

export type TallaImporte = 'fila' | 'tarjeta' | 'heroe'

export function Importe({ cents, talla = 'fila', color = true }: { cents: number; talla?: TallaImporte; color?: boolean }) {
  const p = partesEuros(cents)
  const s = sentido(cents)
  return (
    <span className={`renta-imp renta-imp-${talla}${color ? ` renta-imp-${s}` : ''}`} aria-label={euros(Math.abs(cents))}>
      <span aria-hidden>{p.entero}<small>,{p.centimos}</small><small className="renta-imp-eur"> €</small></span>
    </span>
  )
}
