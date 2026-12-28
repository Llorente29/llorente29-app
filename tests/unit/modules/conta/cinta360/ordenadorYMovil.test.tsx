// tests/unit/modules/conta/cinta360/ordenadorYMovil.test.tsx
//
// Qué enseña cada pantalla en el ordenador y en el móvil. Desde el 28/12 no hay aspecto que elegir: lo decide el ancho
// (useIsMobile). La lista de recibidas y el libro diario son la misma pantalla con dos formas; la ficha de la recibida, el
// asiento y el conciliador solo se abren en el ordenador (en el móvil, cada XSegun pone la suya).

import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'

const pantalla = vi.hoisted(() => ({ movil: false }))
vi.mock('@/shell/useIsMobile', () => ({ useIsMobile: () => pantalla.movil }))
vi.mock('@/modules/conta/cuenta/contratoCuenta', () => ({ useCuentaConta: () => ({ accountId: 'demo', userName: 'Ana', userId: 'u1', cargando: false }) }))
vi.mock('@/modules/conta/empresa/contexto', async (orig) => ({
  ...(await orig<object>()),
  useEmpresas: () => ({ activa: { id: 'e1', nombre: 'Empresa Ejemplo S.L.' }, empresas: [], inactivas: [], elegir: () => {}, cargando: false }),
}))
vi.mock('@/modules/conta/cuenta/useProductoSolo', () => ({ useProductoSolo: () => false }))

const { default: DocumentosPage } = await import('@/modules/conta/documentos/DocumentosPage')
const { default: LibroDiarioPage } = await import('@/modules/conta/libro/LibroDiarioPage')
const { default: FichaRecibida } = await import('@/modules/conta/nucleo/recibida/FichaRecibida')
const { default: RecibidaSegun } = await import('@/modules/conta/nucleo/recibida/RecibidaSegun')
const { default: PantallaConciliar } = await import('@/modules/conta/nucleo/conciliar/PantallaConciliar')
const { AsientoGeneral } = await import('@/modules/conta/nucleo/asiento/AsientoGeneral')
const { PapelPdf } = await import('@/modules/conta/documentos/PapelPdf')

const pinta = (x: ReactNode, url = '/x', ruta = '/x') => renderToStaticMarkup(<MemoryRouter initialEntries={[url]}><Routes><Route path={ruta} element={x} /></Routes></MemoryRouter>)
afterEach(() => { pantalla.movil = false })

describe('la lista de facturas recibidas', () => {
  it('en el ordenador: sus pestañas, «Exportar libro registro», «por fecha de» y «Operación»', () => {
    const html = pinta(<DocumentosPage />, '/x?ver=todas')
    for (const t of ['data-prueba="lista-recibidas-piel"', 'Contabilizadas', 'Pendientes de pago', 'Exportar libro registro', 'por fecha de', 'aria-label="Operación"']) expect(html).toContain(t)
    expect(html).not.toContain('s-pagina cxso-documentos')
  })
  it('en el móvil, la suya: ni una pieza de la del ordenador', () => {
    pantalla.movil = true
    const html = pinta(<DocumentosPage />)
    expect(html).toContain('s-pagina cxso-documentos')
    for (const re of [/["\s]pl-[a-z]/, /Exportar libro registro/, /por fecha de/, /aria-label="Operación"/]) expect(html).not.toMatch(re)
  })
})

describe('la ficha de la recibida', () => {
  it('a mano: el PDF al lado, las teclas, «Contabilizar y nueva» y el asiento que se genera', () => {
    const html = pinta(<FichaRecibida aMano />)
    for (const t of ['pl-con-pdf', 'pl-teclas', 'Contabilizar y nueva', 'El asiento que se genera']) expect(html).toContain(t)
  })
  it('en el móvil se abre la de móvil; en el ordenador, la ficha', () => {
    expect(pinta(<RecibidaSegun aMano hoy={<p>la de móvil</p>} />)).toContain('data-prueba="nucleo-en-cinta"')
    pantalla.movil = true
    expect(pinta(<RecibidaSegun aMano hoy={<p>la de móvil</p>} />)).toBe('<p>la de móvil</p>')
  })
  it('el PDF sin marcas: la caja y sus lienzos, sin capa encima', () => {
    expect(renderToStaticMarkup(<PapelPdf url="blob:x" titulo="La factura" />))
      .toBe('<div class="s-papel-pdf" data-prueba="papel-pdf"><canvas class="cxr-papel-lienzo" role="img" aria-label="La factura"></canvas></div>')
  })
})

describe('el libro diario, el asiento y el conciliador', () => {
  it('el libro diario, con la cabecera de la lista en el ordenador y sin ella en el móvil', () => {
    const html = pinta(<LibroDiarioPage />)
    expect(html).toContain('class="pl-lista-cabeza"')
    expect(html).toContain('cxd-pagina cxd-en-marco cxdp')
    pantalla.movil = true
    expect(pinta(<LibroDiarioPage />)).not.toContain('pl-lista-cabeza')
  })
  it('el conciliador lleva los iconos y la línea de las teclas', () => {
    const html = pinta(<PantallaConciliar />)
    expect(html).toContain('lucide-settings2')
    expect(html).toContain('class="pl-teclas"')
  })
  it('el asiento, mientras se abre, lo dice', () => expect(pinta(<AsientoGeneral />)).toContain('Abriendo el asiento…'))
})
