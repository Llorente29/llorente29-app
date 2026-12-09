// tests/unit/modules/conta/d2c/sinInterruptor.test.tsx
//
// D2c · Sin el interruptor «aspecto nuevo», el asiento general, el libro diario y la Gestión de extractos bancarios
// pintan EXACTAMENTE lo de hoy: el marcado de cada pantalla es el mismo que el guardado antes de pasarlas a la piel
// (las instantáneas de __snapshots__ se sacaron con el código de antes del cambio). Con `?aspecto=nuevo`, la piel.

import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'

vi.mock('@/modules/conta/cuenta/contratoCuenta', () => ({
  useCuentaConta: () => ({ accountId: 'acc', cargando: false, userId: 'u1', userName: 'Julio', esAdmin: true, soloContabilidad: true, logoCuenta: null, esDemo: false }),
}))
vi.mock('@/modules/conta/empresa/contexto', () => ({
  useEmpresas: () => ({ activa: { id: 'e1', nombre: 'EMPRESA EJEMPLO S.L.' }, empresas: [], inactivas: [], elegir: () => {}, cargando: false }),
}))

const { AsientoGeneral } = await import('@/modules/conta/nucleo/asiento/AsientoGeneral')
const { default: LibroDiarioPage } = await import('@/modules/conta/libro/LibroDiarioPage')
const { default: PantallaConciliar } = await import('@/modules/conta/nucleo/conciliar/PantallaConciliar')
const { _reiniciarParaPruebas } = await import('@/modules/conta/piel/useAspecto')

// D6 · De fábrica es el nuevo: estas pruebas son del aspecto ANTERIOR, que la persona ha elegido expresamente.
const en = (url: string, x: ReactNode) => { _reiniciarParaPruebas('hoy'); return renderToStaticMarkup(<MemoryRouter initialEntries={[url]}>{x}</MemoryRouter>) }
const PANTALLAS: [string, () => ReactNode][] = [
  ['asiento general (nuevo)', () => <AsientoGeneral />],
  ['asiento general (uno guardado)', () => <AsientoGeneral entryId="a1" />],
  ['libro diario', () => <LibroDiarioPage />],
  ['gestión de extractos bancarios', () => <PantallaConciliar />],
]

describe('D2c · sin el interruptor, las tres pantallas como hoy', () => {
  // El marcado ya leído (las pantallas con sus datos) se comparó en el banco de capturas, byte a byte, con el de antes del
  // cambio (f2c/arnes/dom.py); aquí, lo que se pinta antes de leer, que es lo que se puede pintar sin navegador.
  it.each(PANTALLAS)('%s: el marcado de antes del cambio', (_n, p) => {
    expect(en('/conta/libros/diario', p())).toMatchSnapshot()
    expect(en('/conta/libros/diario?aspecto=hoy', p())).toBe(en('/conta/libros/diario', p()))
  })
})

describe('D2c · con el aspecto nuevo', () => {
  it('la Gestión de extractos bancarios lleva los iconos de la piel y la línea de las teclas', () => {
    const html = en('/conta/libros/diario?aspecto=nuevo', <PantallaConciliar />)
    expect(html).not.toContain('⚙ Reglas')
    expect(html).toContain('lucide-settings2')
    expect(html).toContain('class="pl-teclas"')
  })
  it('el libro diario, la cabecera de la lista', () => {
    const html = en('/conta/libros/diario?aspecto=nuevo', <LibroDiarioPage />)
    expect(html).toContain('class="pl-lista-cabeza"')
    expect(html).toContain('cxd-pagina cxd-en-marco cxdp')
    expect(html).not.toContain('Acciones del libro diario')
  })
})
