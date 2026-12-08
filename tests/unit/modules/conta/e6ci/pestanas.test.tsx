// tests/unit/modules/conta/e6ci/pestanas.test.tsx
//
// E6ci · Las pestañas «Comparar años» e «Impuestos» pintadas (sin leer: las partes que no leen nada).

import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { aInformeCliente } from '@/modules/conta/lib/informeCliente'
import { impuestosDelAnalisis } from '@/modules/conta/lib/analisisImpuestos'
import { mesesParaElegir } from '@/modules/conta/lib/analisis'
import { informeOctubre, informeOctubreAnterior } from './datos'
import { calendarioFoodint, ivaFoodint, presentadosFoodint, retencionesFoodint } from './datosImpuestos'

vi.mock('@/modules/conta/nucleo/ventanas/contexto', () => ({ useEstadoDeVentana: () => undefined }))
const { PantallaAnalisis } = await import('@/modules/conta/analisis/AnalisisPage')
const { CompararAnios } = await import('@/modules/conta/analisis/CompararAnios')
const { ImpuestosAnalisis } = await import('@/modules/conta/analisis/ImpuestosAnalisis')

const nada = () => undefined
const tab = (h: string, n: string) => new RegExp(`<button[^>]*role="tab"[^>]*>${n}</button>`).exec(h)?.[0] ?? ''

describe('E6ci · las pestañas', () => {
  it('«Impuestos» y «Comparar años» ya no están apagadas; al abrirlas, leen y el pie dice dónde se está', () => {
    for (const p of ['comparar', 'impuestos'] as const) {
      const h = renderToStaticMarkup(
        <MemoryRouter>
          <PantallaAnalisis conEmpresa leido={{ datos: aInformeCliente(informeOctubre()), error: null, recargar: nada }} mes="2026-10" meses={mesesParaElegir('2026-12-08')} ponerMes={nada}
            pestana={p} ponerPestana={nada} eje="local" ponerEje={nada} vista="oficial" ponerVista={nada} nombreEje={() => 'Local'} />
        </MemoryRouter>,
      )
      expect(tab(h, 'Impuestos')).not.toContain('disabled')
      expect(tab(h, 'Comparar años')).not.toContain('disabled')
      expect(h).toContain(p === 'comparar' ? 'Listados › Analítica › Análisis · Comparar años' : 'Listados › Analítica › Análisis · Impuestos')
      expect(h).toContain('role="status"')
      // #1051: el PDF y el Excel son el informe del mes, el mismo en todas las pestañas: no salen apagados.
      expect(h).not.toContain('aria-label="PDF (Aún no está en Sumied)"')
      expect(h).toContain('se baja el informe en PDF')
    }
  })

  it('Comparar años: la tabla de la maqueta con los tres años y la variación; el resultado de la base', () => {
    const h = renderToStaticMarkup(<MemoryRouter><CompararAnios inf={aInformeCliente(informeOctubre())} anterior={aInformeCliente(informeOctubreAnterior())} /></MemoryRouter>)
    for (const t of ['Enero – octubre', '<th scope="col">2024</th>', '<th scope="col">2026 vs 2025</th>', 'Margen bruto', 'EBITDA', 'Materia prima % ventas', 'Personal % ventas']) expect(h).toContain(t)
    expect(h).toContain('−39.158')
    expect(h).toContain('−5.411')
    expect(h).toContain('1.617')
    expect(h).toContain('Ingresos mes a mes<small>2025 claro · 2026 oscuro</small>')
    expect(h).toMatch(/title="Abrir el mayor de ventas de 2026"/)
  })

  it('Impuestos: las cuatro cifras y la lista con su PDF', () => {
    const datos = impuestosDelAnalisis({ mes: '2026-11', calendario: calendarioFoodint(), presentados: presentadosFoodint(), iva: { ok: true, datos: ivaFoodint() },
      retenciones: { '2026|4T': { ok: true, datos: retencionesFoodint() } }, resultadoAntesDeImpuestos: -39158.17 })
    const h = renderToStaticMarkup(<ImpuestosAnalisis datos={datos} />)
    for (const t of ['IVA del trimestre (estimado)', '−730,47', 'Retenciones (estimado)', '1.647,03', 'Sociedades del año (estimado)', 'Pagos a cuenta hechos', '563,05', '202 de abril']) expect(h).toContain(t)
    expect(h).toContain('<td>303 IVA</td>')
    expect(h).toContain('−730,47 (est.)')
    expect((h.match(/>PDF</g) ?? []).length).toBe(3)
    expect(h).toContain('Las estimaciones salen de la contabilidad a hoy')
  })
})
