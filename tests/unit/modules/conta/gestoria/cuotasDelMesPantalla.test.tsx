// CUO1 · La pantalla «Lo que se cobrará en {mes}» pintada con datos inventados (T11): las cuatro cifras, la fila que no cuadra con su botón,
// la que no tiene base exacta con su porqué, y el botón de igualar apagado para quien no es administradora.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { CuotasDelMes } from '@/modules/conta/gestoria/cuotas/CuotasDelMes'
import type { FilaCuota } from '@/modules/conta/gestoria/cuotas/cuotasDelMes'

const base = { propioAntes: null as number | null, lineaId: 'l', gcId: 'SB', clienteId: 'p', nif: '00000001R', codigo: 'C-1', figura: 'Autónomo', baseCent: 1000 }
const filas: FilaCuota[] = [
  { ...base, clave: 'linea:1', cliente: 'Ana Inventada', concepto: 'Gestión', sumiedCent: 1210, gcCent: 1210, estado: 'cuadra', difCent: 0, igualar: { puede: false } },
  { ...base, clave: 'linea:2', cliente: 'Beto Inventado', concepto: 'Gestión', sumiedCent: 2420, gcCent: 2401, estado: 'no_cuadra', difCent: -19, igualar: { puede: true, baseCent: 1984 } },
  { ...base, clave: 'linea:3', cliente: 'Carla Inventada', concepto: 'Gestión', sumiedCent: 2420, gcCent: 2400, estado: 'no_cuadra', difCent: -20, igualar: { puede: false, porque: 'Ninguna base da 24,00 € con un 21 % de IVA: lo decide la persona responsable.' } },
]
const pintar = (puedeCambiar: boolean) => renderToStaticMarkup(
  <MemoryRouter>
    <CuotasDelMes filas={filas} mes="2027-01" empresa="Anny Inventada" puedeCambiar={puedeCambiar} rutaFicha={(c) => `/ficha/${c}`} rutaVolver="/volver" rutaRevisar="/revisar"
      alDescargar={() => 'Bajado'} alIgualar={async () => 'Igualadas'} />
  </MemoryRouter>,
)

describe('CUO1 · pantalla', () => {
  it('dice las cuatro cifras, las filas y su porqué', () => {
    const h = pintar(true)
    expect(h).toContain('Lo que se cobrará en enero de 2027')
    expect(h).toContain('GoCardless del mes')
    expect(h).toContain('Aprobado')
    expect(h).toContain('0 de 3')
    expect(h).toContain('2 de 3 cuotas distintas')
    expect(h).toContain('Ninguna base da 24,00')
    expect(h).toContain('Descargar el informe (Excel)')
    expect(h).toContain('Igualar a GoCardless las 1 que no cuadran')
  })
  it('sin ser administradora, el botón de igualar está apagado y lo dice', () => {
    const h = pintar(false)
    expect(h).toMatch(/<button[^>]*disabled[^>]*>Igualar a GoCardless/)
    expect(h).toContain('Solo la persona administradora')
  })
})
