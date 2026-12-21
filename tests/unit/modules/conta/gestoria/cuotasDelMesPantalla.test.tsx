// CUO1 · La pantalla «Lo que se cobrará en {mes}» pintada con datos inventados (T11): las cuatro cifras, la fila que no cuadra con su botón,
// la que no tiene base exacta con su porqué, y el botón de igualar apagado para quien no es administradora.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { CuotasDelMes } from '@/modules/conta/gestoria/cuotas/CuotasDelMes'
import type { VistaAprobacion } from '@/modules/conta/gestoria/cuotas/datos'
import type { FilaCuota } from '@/modules/conta/gestoria/cuotas/cuotasDelMes'

const base = { fecha: '2027-01-04' as string | null, gcClienteId: 'CU1' as string | null, motivo: null as string | null, propioAntes: null as number | null, lineaId: 'l', gcId: 'SB', clienteId: 'p', nif: '00000001R', codigo: 'C-1', figura: 'Autónomo', baseCent: 1000 }
const filas: FilaCuota[] = [
  { ...base, clave: 'linea:1', cliente: 'Ana Inventada', concepto: 'Gestión', sumiedCent: 1210, gcCent: 1210, estado: 'cuadra', difCent: 0, igualar: { puede: false } },
  { ...base, clave: 'linea:2', cliente: 'Beto Inventado', concepto: 'Gestión', sumiedCent: 2420, gcCent: 2401, estado: 'no_cuadra', difCent: -19, igualar: { puede: true, baseCent: 1984 } },
  { ...base, clave: 'gc:SX', lineaId: null, clienteId: null, gcClienteId: 'CU9', cliente: 'Cliente Inventado GC', concepto: 'Gestión', baseCent: null, sumiedCent: null, gcCent: 8470, estado: 'sin_ficha', difCent: 8470, igualar: { puede: false } },
  { ...base, clave: 'linea:3', cliente: 'Carla Inventada', concepto: 'Gestión', sumiedCent: 2420, gcCent: 2400, estado: 'no_cuadra', difCent: -20, igualar: { puede: false, porque: 'Ninguna base da 24,00 € con un 21 % de IVA: lo decide la persona responsable.' } },
]
const vistaVacia: VistaAprobacion = { mes: '2027-01', hay_aprobadores: false, soy_aprobador: false, aprobadores: [], aprobacion: null, estados: {}, frenan: 0, cambios: [],
  para: { n: 2, n_cuotas: 2, total_cent: 3631, problemas: [], fuera: [], pausada: false, clientes: [] }, paraError: null }
const pintar = (puedeCambiar: boolean) => renderToStaticMarkup(
  <MemoryRouter>
    <CuotasDelMes filas={filas} mes="2027-01" empresa="Anny Inventada" puedeCambiar={puedeCambiar} rutaFicha={(c) => `/ficha/${c}`} rutaVolver="/volver" rutaRevisar="/revisar" rutaNuevoCliente="/nuevo" empresas={[{ id: 'e1', nombre: 'Anny Inventada' }, { id: 'e2', nombre: 'QBO Inventada' }]} empresaId="e1" alCambiarEmpresa={() => {}}
      alDescargar={() => 'Bajado'} alIgualar={async () => 'Igualadas'}
      aprobacion={vistaVacia} alAprobar={async () => 'Aprobadas'} aprobadores={{ soy_admin: false, aprobadores: [], candidatos: [] }}
      alPonerAprobador={async () => 'Puesta'} alQuitarAprobador={async () => 'Quitada'} alVerHistorial={async () => []} alCambiarMes={() => {}} fuera={[]} alDejarFuera={async () => 'Fuera'} alVolverAIncluir={async () => 'Incluido'} />
  </MemoryRouter>,
)

describe('CUO1 · pantalla', () => {
  it('dice UNA cifra a cobrar, un desglose que la suma, las filas y su porqué', () => {
    const h = pintar(true)
    expect(h).toContain('Lo previsto a cobrar y facturar en enero de 2027')
    expect(h).toContain('A cobrar en enero de 2027')
    expect(h).toMatch(/\d+ clientes? · 4 cargos/)
    expect(h).toContain('De dónde sale')
    // En su bloque de la página, no en el panel lateral fijo (g4-panel): se salía por la derecha.
    expect(h).toMatch(/<section class="g4-bloque" aria-label="Lo que se cobrará"/)
    expect(h).toContain('Total a cobrar')
    expect(h).toContain('sin ficha en Sumied')
    expect(h).toContain('QBO Inventada')
    expect(h).toContain('Sin aprobar')
    expect(h).toMatch(/\d+ de \d+ cuotas no cuadran con GoCardless/)
    expect(h).toContain('Ninguna base da 24,00')
    expect(h).toContain('Descargar el informe (Excel)')
    expect(h).toContain('Resumen en PDF')
    expect(h).toMatch(/<a[^>]*href="\/nuevo"[^>]*>Crear ficha<\/a>/)
    expect(h).toContain('04/01')
    expect(h).toContain('Igualar a GoCardless las 1 que no cuadran')
  })
  it('sin ser administradora, el botón de igualar está apagado y lo dice', () => {
    const h = pintar(false)
    expect(h).toMatch(/<button[^>]*disabled[^>]*>Igualar a GoCardless/)
    expect(h).toContain('Solo la persona administradora')
  })

  it('CUO2 · con lo aprobado enseña el candado, la que cambió en rojo y quién puede cambiarlas', () => {
    const vista: VistaAprobacion = { ...vistaVacia, hay_aprobadores: true, soy_aprobador: true, aprobadores: ['Julio'], frenan: 1,
      cambios: [{ cuando: '2026-12-23T09:00:00Z', quien: 'Julio', origen: 'persona', tabla: 'conta_linea', party_id: 'p', cliente: 'Ana Inventada', motivo: null }],
      aprobacion: { id: 'a', aprobada_at: '2026-12-22T09:00:00Z', por: 'Julio', n: 2, n_cuotas: 2, total_cent: 3631 }, estados: { p: 'cambiada' } }
    const h = renderToStaticMarkup(
      <MemoryRouter>
        <CuotasDelMes filas={filas} mes="2027-01" empresa="Anny Inventada" puedeCambiar rutaFicha={(c) => `/ficha/${c}`} rutaVolver="/volver" rutaRevisar="/revisar" rutaNuevoCliente="/nuevo" empresas={[]} empresaId="e1" alCambiarEmpresa={() => {}}
          alDescargar={() => 'Bajado'} alIgualar={async () => 'Igualadas'} aprobacion={vista} alAprobar={async () => 'Aprobadas'}
          aprobadores={{ soy_admin: true, aprobadores: [{ user_id: 'u', nombre: 'Julio', desde: '2026-12-22T08:00:00Z', por: null }], candidatos: [] }}
          alPonerAprobador={async () => 'Puesta'} alQuitarAprobador={async () => 'Quitada'} alVerHistorial={async () => []} alCambiarMes={() => {}} fuera={[]} alDejarFuera={async () => 'Fuera'} alVolverAIncluir={async () => 'Incluido'} />
      </MemoryRouter>,
    )
    expect(h).toContain('Cambiada tras aprobar')
    expect(h).toContain('1 cliente ya no coincide con lo aprobado')
    expect(h).toContain('1 cambio después de aprobar')
    expect(h).toContain('Solo lo cambian: Julio')
    expect(h).toContain('Volver a aprobar el cobro de')
    expect(h).toContain('type="month"')
    expect(h).toContain('Personas que aprueban cuotas')
  })

  it('PREV2 · deja fuera con motivo: marcas, botón por fila, y quien ya está fuera con su motivo y «Volver a incluir»', () => {
    const f: FilaCuota[] = [
      { ...base, clave: 'linea:1', clienteId: 'pa', cliente: 'Ana Inventada', concepto: 'Gestión', sumiedCent: 1210, gcCent: 1210, estado: 'cuadra', difCent: 0, igualar: { puede: false } },
      { ...base, clave: 'linea:2', clienteId: 'pb', cliente: 'Beto Inventado', concepto: 'Gestión', sumiedCent: 2420, gcCent: 2420, estado: 'cuadra', difCent: 0, igualar: { puede: false } },
    ]
    const pintarF = (puede: boolean) => renderToStaticMarkup(
      <MemoryRouter>
        <CuotasDelMes filas={f} mes="2027-01" empresa="QBO Inventada" puedeCambiar={puede} rutaFicha={(c) => `/ficha/${c}`} rutaVolver="/volver" rutaRevisar="/revisar" rutaNuevoCliente="/nuevo" empresas={[]} empresaId="e1" alCambiarEmpresa={() => {}}
          alDescargar={() => 'Bajado'} alIgualar={async () => 'Igualadas'} aprobacion={vistaVacia} alAprobar={async () => 'Aprobadas'} aprobadores={{ soy_admin: false, aprobadores: [], candidatos: [] }}
          alPonerAprobador={async () => 'Puesta'} alQuitarAprobador={async () => 'Quitada'} alVerHistorial={async () => []} alCambiarMes={() => {}}
          fuera={[{ partyId: 'pb', motivo: 'Pidió pausa', por: 'Julio', cuando: '2026-12-21T10:00:00Z' }]} alDejarFuera={async () => 'Fuera'} alVolverAIncluir={async () => 'Incluido'} />
      </MemoryRouter>,
    )
    const h = pintarF(true)
    expect(h).toContain('− Dejados fuera este mes')
    expect(h).toContain('Pidió pausa · Julio')
    expect(h).toMatch(/<button[^>]*>Volver a incluir<\/button>/)
    expect(h).toMatch(/<button[^>]*>Dejar fuera<\/button>/)
    expect(h).toContain('Marcar a Ana Inventada')
    expect(h).not.toContain('Marcar a Beto Inventado')
    expect(h).toContain('Dejar fuera este mes a los 0 marcados')
    const sin = pintarF(false)
    expect(sin).toMatch(/<button[^>]*disabled[^>]*>Dejar fuera<\/button>/)
    expect(sin).toMatch(/<button[^>]*disabled[^>]*>Volver a incluir<\/button>/)
  })
})
