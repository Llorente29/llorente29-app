// tests/unit/modules/conta/e5a/ventanaSeries.test.tsx
//
// E5a · La ventana «Series de asientos» (maqueta E5, estado 4), pintada con datos inventados: la barra (guardar, borrar,
// nueva y listado), la rejilla con «Asientos 2026», la línea de edición y la de las teclas. Con CAPTURA_E5A=<fichero>,
// además escribe el HTML (para la captura del PR).

import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { VistaSeries } from '@/modules/conta/nucleo/definiciones/SeriesAsientos'
import { AVISO_NUEVA, porQueNoSeBorra, type FilaSerie } from '@/modules/conta/lib/seriesAsiento'

const SERIES: FilaSerie[] = [
  { codigo: 1, descripcion: 'Facturas expedidas', asientos: 1284, deSiempre: true, conAsientos: true },
  { codigo: 2, descripcion: 'Facturas recibidas', asientos: 418, deSiempre: true, conAsientos: true },
  { codigo: 3, descripcion: 'Tesorería', asientos: 2031, deSiempre: true, conAsientos: true },
  { codigo: 4, descripcion: 'General', asientos: 96, deSiempre: true, conAsientos: true },
  { codigo: 9, descripcion: 'Asientos automáticos', asientos: 2, deSiempre: true, conAsientos: true },
]
const nada = () => {}
const pinta = (extra: Partial<Parameters<typeof VistaSeries>[0]> = {}) => renderToStaticMarkup(
  <VistaSeries series={SERIES} ejercicio="2026" fila={SERIES[1]} escrito="Facturas recibidas" aviso={null} error={null}
    puedeGuardar={false} noSeBorra={porQueNoSeBorra(SERIES[1])} trabajando={false}
    alEscribir={nada} alElegir={nada} alEditar={nada} alGuardar={nada} alBorrar={nada} alNueva={nada} {...extra} />,
)

describe('E5a · la ventana «Series de asientos»', () => {
  const html = pinta()
  if (process.env.CAPTURA_E5A) writeFileSync(process.env.CAPTURA_E5A, html)

  it('la rejilla de ERP10 (Código, Descripción) y la columna de Sumied, con el año', () => {
    expect(html).toMatch(/<th[^>]*>Código<\/th><th[^>]*>Descripción<\/th><th[^>]*>Asientos 2026<\/th>/)
    for (const s of SERIES) expect(html).toContain(`>${s.descripcion}<`)
    expect(html).toContain('>1.284<')
    expect(html).toMatch(/<tr aria-selected="true"[^>]*data-fila="2"/)
  })
  it('la barra: guardar apagado sin cambios, borrar apagado con su porqué, nueva con su aviso, listado apagado', () => {
    expect(html).toMatch(/<button[^>]*title="Guardar \(F2\)"[^>]*disabled=""/)
    expect(html).toContain('title="Borrar la serie: Una serie con asientos no se puede borrar; solo cambiarle el nombre."')
    expect(html).toContain(`title="Nueva serie: ${AVISO_NUEVA} (Ctrl+N)"`)
    expect(html).toMatch(/data-boton="listado"[^>]*>|disabled=""[^>]*data-boton="listado"/)
  })
  it('la línea de edición (código gris, descripción) y la de las teclas con las series que hay', () => {
    expect(html).toMatch(/data-solo-lectura="si"><input[^>]*readOnly=""[^>]*value="2"/)
    expect(html).toContain('value="Facturas recibidas"')
    expect(html).toContain('Definiciones › Series de asientos · 5 series')
  })
  it('con un cambio, guardar se enciende; lo que pasa sale a la derecha de la barra', () => {
    const otra = pinta({ puedeGuardar: true, escrito: 'Compras', aviso: { tono: 'bien', texto: 'Guardado: la serie 2 se llama «Compras» (antes «Facturas recibidas»).' } })
    expect(otra).toMatch(/<button[^>]*data-destacado="si"[^>]*title="Guardar \(F2\)"(?![^>]*disabled)/)
    expect(otra).toContain('role="status">Guardado: la serie 2 se llama «Compras»')
  })
})
