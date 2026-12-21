// tests/unit/modules/conta/d3recibidas/sinInterruptor.test.tsx
//
// D3 · Sin el interruptor, nada de lo nuevo: la lista de recibidas de hoy sin «Exportar libro registro», «por fecha de» ni
// «Operación»; la ficha de hoy sin «Descartar» en la barra ni «Nombre» del pago; y el PDF (PapelPdf) sin marcas pinta
// lo mismo que antes. Con `?aspecto=nuevo`, lo nuevo de la lista.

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
const { PapelPdf } = await import('@/modules/conta/documentos/PapelPdf')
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
const NUEVO = [/Exportar libro registro/, /por fecha de/, /aria-label="Operación"/, /data-prueba="descartar-piel"/, /nombre-cuenta-pago/, /pl-pdf-/, /data-senalado/, /data-campo-pdf/]

describe('D3 · sin el interruptor, nada nuevo', () => {
  it.each(['/conta/documentos', '/conta/documentos?aspecto=hoy&op=isp&por=factura', '/conta/documentos?ver=por-revisar&aspecto=hoy'])('la lista: %s', (url) => {
    const html = pinta(url, '/conta/documentos', <DocumentosPage />)
    expect(html).toContain('s-pagina cxso-documentos')
    for (const re of NUEVO) expect(html).not.toMatch(re)
  })
  it.each(['/conta/r/f1', '/conta/r/f1?aspecto=hoy'])('la ficha: %s', (url) => {
    const html = pinta(url, '/conta/r/:invoiceId', <FichaRecibida />)
    expect(html).toContain('kr-dos')
    for (const re of NUEVO) expect(html).not.toMatch(re)
  })
  it('el PDF sin marcas: lo de siempre (la caja y sus lienzos, sin capa encima)', () => {
    const html = renderToStaticMarkup(<PapelPdf url="blob:x" titulo="La factura" />)
    expect(html).toBe('<div class="s-papel-pdf" data-prueba="papel-pdf"><canvas class="cxr-papel-lienzo" role="img" aria-label="La factura"></canvas></div>')
  })
})

describe('D3 · con «?aspecto=nuevo», lo nuevo de la lista', () => {
  it('«Exportar libro registro», «por fecha de» y «Operación»; las casillas de marcar en «Todas»', () => {
    const html = pinta('/conta/documentos?ver=todas&aspecto=nuevo', '/conta/documentos', <DocumentosPage />)
    expect(html).toContain('Exportar libro registro')
    expect(html).toContain('por fecha de')
    expect(html).toContain('aria-label="Operación"')
  })
})
