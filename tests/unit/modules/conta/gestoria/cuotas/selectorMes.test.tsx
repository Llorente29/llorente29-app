import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SelectorMes } from '@/modules/conta/gestoria/cuotas/SelectorMes'

describe('El selector del mes de «Lo previsto del mes»', () => {
  it('pone el mes y las flechas dicen a cuál llevan, también al cambiar de año', () => {
    const h = renderToStaticMarkup(<SelectorMes mes="2027-01" alCambiar={() => {}} />)
    expect(h).toContain('value="2027-01"')
    expect(h).toContain('aria-label="Ir a diciembre de 2026"')
    expect(h).toContain('aria-label="Ir a febrero de 2027"')
  })
})
