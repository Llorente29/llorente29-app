// tests/conta/erp10/soloLaPrueba.test.tsx
//
// R16c · Dar por buena la de prueba no iguala el mes: con cuentas aún con diferencia, el paso 3 decía «Igualado: no queda nada
// por mirar» (Frango, 23/12: 55 cuentas con diferencia). Datos inventados (T11).

import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { Comparacion, Comprobar, CuentaComparada } from '@/modules/conta/erp10/comparar'
import { ComprobarErp10 } from '@/modules/conta/libros/ComprobarErp10'

const nada = vi.fn()
const base: Comprobar = {
  fecha: '2026-10-31', ejercicio: { desde: '2026-01-01', hasta: '2026-12-31' }, desde: '2026-10-01', codigo: '0007', largo: 8, saldos: [], asientos: [], lotes: [],
  igualado: { mes: '2026-10-01', fichero: 'ERP10', fechaSaldos: '2026-10-31', quien: 'Persona Inventada', cuando: '2026-12-23T13:43:46Z' },
}
const cuenta = (bloquea: boolean): CuentaComparada => ({
  cuenta: '70500000', nombre: 'Ventas', sumied: 10000, erp10: bloquea ? 0 : 10000, diferencia: bloquea ? -10000 : 0, grupo: bloquea ? 'no_igual' : 'igual', partidas: [], bloquea, soloEnErp10: false,
})
const ver = (bloquea: boolean) => {
  const x = cuenta(bloquea)
  const comparacion: Comparacion = { cuentas: [x], noIgual: bloquea ? [x] : [], noSale: [], igual: bloquea ? [] : [x], totales: { sumied: 10000, erp10: x.erp10, diferencia: x.diferencia }, igualable: !bloquea }
  return renderToStaticMarkup(
    <MemoryRouter>
      <ComprobarErp10 subido={{ nombre: 'ERP10', fecha: '2026-10-31', avisos: [] }} base={base} comparacion={comparacion} error={null} elegida={null} elegir={nada} subir={nada} aMano={nada} volver={nada} ocupado={false} mes="2026-10-01" />
    </MemoryRouter>,
  )
}

describe('el paso 3 después de dar por buena la de prueba', () => {
  it('con cuentas con diferencia: la prueba, buena; el mes, no igualado', () => {
    const t = ver(true)
    expect(t).toContain('La prueba está dada por buena.')
    expect(t).toContain('Por qué no queda igual')
    expect(t).not.toContain('no queda nada por mirar')
    expect(t).not.toContain('Igualado el')
  })
  it('sin nada por mirar: igualado, como siempre', () => {
    const t = ver(false)
    expect(t).toContain('Igualado: no queda nada por mirar.')
    expect(t).not.toContain('La prueba está dada por buena.')
  })
})
