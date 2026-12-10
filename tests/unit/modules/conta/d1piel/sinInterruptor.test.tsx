// tests/unit/modules/conta/d1piel/sinInterruptor.test.tsx
//
// D1 · Sin el interruptor, Sumied queda EXACTAMENTE como hoy: la cinta y el marco pintan byte a byte lo mismo con las
// piezas de la piel puestas que sin ellas. Con `?aspecto=nuevo`, la cinta va dentro de su caja plegable (plegada).

import { beforeEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import { Cinta } from '@/modules/conta/nucleo/Cinta'
import { MODULOS, cintaVisible } from '@/modules/conta/nucleo/mapa'
import type { Contexto } from '@/modules/conta/esqueleto/productos'
import { CintaSegunPiel, ConPiel } from '@/modules/conta/piel/Piel'
import { FueraDeLaPiel, _reiniciarParaPruebas } from '@/modules/conta/piel/useAspecto'

const ctx = { hosteleria: false, diez: false, interruptores: new Set<string>() } as unknown as Contexto
const pestanas = cintaVisible(MODULOS.find((m) => m.id === 'contabilidad')!, ctx, { produccion: true })
const cinta = <Cinta pestanas={pestanas} elegida={pestanas[0].id} elegir={() => {}} actual={null} contadores={{}} pulsar={() => {}} derecha={<span>derecha</span>} />
const en = (url: string, x: ReactNode) => renderToStaticMarkup(<MemoryRouter initialEntries={[url]}>{x}</MemoryRouter>)

describe('D1 · sin el interruptor, nada cambia', () => {
  // D6 · De fábrica es el nuevo: «sin el interruptor» es ahora la persona que ha elegido el aspecto anterior.
  beforeEach(() => _reiniciarParaPruebas('hoy'))
  it('la cinta, igual con CintaSegunPiel que sin ella', () => {
    expect(en('/conta', <CintaSegunPiel>{cinta}</CintaSegunPiel>)).toBe(en('/conta', cinta))
  })
  it('ConPiel no añade nada al marco', () => {
    const marco = <div className="cx cxm s-esqueleto s-marco k-nucleo">{cinta}</div>
    expect(en('/conta', <ConPiel>{marco}</ConPiel>)).toBe(en('/conta', marco))
  })
  it('con «?aspecto=hoy» tampoco', () => {
    expect(en('/conta?aspecto=hoy', <CintaSegunPiel>{cinta}</CintaSegunPiel>)).toBe(en('/conta?aspecto=hoy', cinta))
  })
})

describe('D1 · con el aspecto nuevo', () => {
  beforeEach(() => _reiniciarParaPruebas())
  it('D6 · en el marco de siempre (sin el núcleo, o el móvil), el aspecto de siempre aunque se pida el nuevo', () => {
    const fuera = (x: ReactNode) => <FueraDeLaPiel.Provider value={true}>{x}</FueraDeLaPiel.Provider>
    expect(en('/conta?aspecto=nuevo', fuera(<CintaSegunPiel>{cinta}</CintaSegunPiel>))).toBe(en('/conta?aspecto=nuevo', fuera(cinta)))
    expect(en('/conta', fuera(<CintaSegunPiel>{cinta}</CintaSegunPiel>))).toBe(en('/conta', fuera(cinta)))
  })
  it('D6 · sin haber elegido nada, de fábrica: la cinta plegable', () => {
    expect(en('/conta', <CintaSegunPiel>{cinta}</CintaSegunPiel>)).toMatch(/^<div class="pl-cinta" data-modo="plegada">/)
  })
  it('la cinta de siempre, dentro de su caja plegable, plegada al entrar, con «Mostrar cinta»', () => {
    const html = en('/conta?aspecto=nuevo', <CintaSegunPiel>{cinta}</CintaSegunPiel>)
    expect(html).toMatch(/^<div class="pl-cinta" data-modo="plegada">/)
    // Los id de las máscaras de los iconos (useId) cambian con la profundidad del árbol: fuera de eso, la misma cinta.
    const sinIds = (x: string) => x.replace(/km[^"#)]*?-\d/g, 'km')
    expect(sinIds(html)).toContain(sinIds(en('/conta?aspecto=nuevo', cinta)))
    expect(html).toContain('Mostrar cinta')
    expect(html).not.toContain('Dejar fija')
  })
})
