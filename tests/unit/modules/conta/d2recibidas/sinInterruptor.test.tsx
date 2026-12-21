// tests/unit/modules/conta/d2recibidas/sinInterruptor.test.tsx
//
// D2 · Sin el interruptor, la lista de recibidas y su ficha pintan lo de hoy: ni una pieza de la piel (.pl-*), ni los
// colores de lo leído (data-viene), ni la bandeja, ni la caja del asiento nuevo, ni el PDF de la piel; la ficha con su
// ventana de ERP10 de hoy (kr-dos, «Datos factura», «Visualización del asiento»). Con `?aspecto=nuevo` y en una ventana
// del núcleo, lo nuevo. (La comparación byte a byte con la de antes, con datos, va en las capturas del PR.)

import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'

// 21/12 · Sin la cinta verde (en ella, siempre la nueva: cinta360/gamaCinta.test.ts y d2expedidas).
vi.mock('@/modules/conta/cinta360/useVaEnLaCinta', () => ({ useVaEnLaCinta: () => 'hoy' }))
vi.mock('@/modules/conta/cuenta/contratoCuenta', () => ({ useCuentaConta: () => ({ accountId: 'demo', userName: 'Ana', userId: 'u1', cargando: false }) }))
vi.mock('@/modules/conta/empresa/contexto', async (orig) => ({
  ...(await orig<object>()),
  useEmpresas: () => ({ activa: { id: 'e1', nombre: 'Empresa Ejemplo S.L.' }, empresas: [], inactivas: [], elegir: () => {}, cargando: false }),
}))
vi.mock('@/modules/conta/cuenta/useProductoSolo', () => ({ useProductoSolo: () => false }))

const { PestanaContexto } = await import('@/modules/conta/diseno/plantillas')
const { default: DocumentosPage } = await import('@/modules/conta/documentos/DocumentosPage')
const { default: FichaRecibida } = await import('@/modules/conta/nucleo/recibida/FichaRecibida')
const { _reiniciarParaPruebas } = await import('@/modules/conta/piel/useAspecto')

const pestana = { id: 'x', activa: true, ponerNombre: () => {}, ponerCambios: () => {}, esDeEstaPestana: () => true, cerrar: () => {} }
// D6 · De fábrica es el nuevo: estas pruebas son del aspecto ANTERIOR, que la persona ha elegido expresamente
// (y «?aspecto=nuevo» sigue mandando sobre lo elegido).
function pinta(url: string, ruta: string, x: ReactNode) {
  _reiniciarParaPruebas('hoy')
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[url]}><PestanaContexto.Provider value={pestana}><Routes><Route path={ruta} element={x} /></Routes></PestanaContexto.Provider></MemoryRouter>,
  )
}
const NUEVO = [/["\s]pl-[a-z]/, /data-viene=/, /data-hueco=/, /--krp-/, /Bandeja/, /El asiento que se genera/, /Contabilizar y siguiente/]

describe('D2 · sin el interruptor, la lista de recibidas es la de hoy', () => {
  it.each(['/conta/documentos', '/conta/documentos?aspecto=hoy', '/conta/documentos?ver=por-revisar&aspecto=hoy'])('%s', (url) => {
    const html = pinta(url, '/conta/documentos', <DocumentosPage />)
    expect(html).toContain('s-pagina cxso-documentos')
    for (const re of NUEVO) expect(html).not.toMatch(re)
  })
  it('con «?aspecto=nuevo», la lista de la piel', () => {
    const html = pinta('/conta/documentos?aspecto=nuevo', '/conta/documentos', <DocumentosPage />)
    expect(html).toContain('data-prueba="lista-recibidas-piel"')
    expect(html).toContain('Contabilizadas')
    expect(html).toContain('Pendientes de pago')
    expect(html).not.toContain('s-pagina cxso-documentos')
  })
})

describe('D2 · sin el interruptor, la ficha de recibida es la de hoy', () => {
  it.each(['/conta/r/f1', '/conta/r/f1?aspecto=hoy'])('leída: %s', (url) => {
    const html = pinta(url, '/conta/r/:invoiceId', <FichaRecibida />)
    expect(html).toContain('kr-dos')
    for (const re of NUEVO) expect(html).not.toMatch(re)
  })
  it('a mano, igual', () => {
    const html = pinta('/conta/nueva?aspecto=hoy', '/conta/nueva', <FichaRecibida aMano />)
    expect(html).toContain('kr-dos')
    expect(html).toContain('Datos factura')
    expect(html).toContain('Visualización del asiento')
    for (const re of NUEVO) expect(html).not.toMatch(re)
  })
  it('con «?aspecto=nuevo»: la ficha y el PDF de la piel, la bandeja y las teclas; a mano, «Contabilizar y nueva»', () => {
    const html = pinta('/conta/nueva?aspecto=nuevo', '/conta/nueva', <FichaRecibida aMano />)
    expect(html).toContain('pl-con-pdf')
    expect(html).toContain('pl-teclas')
    expect(html).toContain('Contabilizar y nueva')
    expect(html).toContain('El asiento que se genera')
    expect(html).not.toContain('kr-dos')
  })
})
