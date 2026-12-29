// tests/unit/modules/conta/sus5/listaPrevista.test.tsx
//
// SUS5 · La lista que se ve antes de encender el recobro automático: lo que sale y lo que no suman los que deben (regla 9).

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ListaPrevista } from '@/modules/conta/ventas/AvisosSolos'
import type { PrevistoSolo } from '@/modules/conta/services/cobrosService'

const c = (x: Partial<PrevistoSolo>): PrevistoSolo => ({ recibo: 'r-1', cliente: 'Cliente de Ejemplo', importe_cent: 5500, mes: '2027-01', tipo: 'aviso', n: 1, motivo: null, ...x })
const texto = (l: PrevistoSolo[]) => renderToStaticMarkup(<ListaPrevista clientes={l} el="2027-01-12" />).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('la lista de antes de encender', () => {
  it('dice cuántos deben, a cuántos les sale y a cuántos no, y las cifras suman', () => {
    const t = texto([c({}), c({ recibo: 'r-2', tipo: 'suspension', n: 4, importe_cent: 10000 }), c({ recibo: 'r-3', importe_cent: 2000, motivo: 'Los avisos de este cliente están en pausa.' })])
    expect(t).toContain('3 clientes deben 175,00 €')
    expect(t).toContain('les saldría a 2 (155,00 €) y a 1 no (20,00 €)')
    expect(t).toContain('suspensión, 100,00 €')
    expect(t).toContain('20,00 €: Los avisos de este cliente están en pausa.')
  })
  it('sin nadie a quien le toque, lo dice', () => {
    expect(texto([c({ motivo: 'Ya no debe nada.' })])).toContain('Mañana, 12/01/2027, a las 9:00 no le saldría nada a nadie')
    expect(texto([])).toContain('ningún cliente debe nada')
  })
})
