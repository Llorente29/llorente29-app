// «Añadir cargo» y «Trabajo extra» eligen el mes con la misma pieza, y el elegido llega a la base. Antes «Añadir cargo» mandaba null y la base
// cogía el primer mes sin nota emitida desde hoy: a final de mes, uno ya cargado.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { estadoCargo } from '@/modules/conta/crm/clientes/ficha/modeloCargoExtra'
import type { CalendarioCobro } from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'

const llamadas: { fn: string; args: Record<string, unknown> }[] = []
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/modules/conta/services/bd', () => ({
  hayBase: () => true, mensaje: (t: string) => t, tabla: () => { throw new Error('no se lee nada') },
  rpc: async (fn: string, args: Record<string, unknown>) => { llamadas.push({ fn, args }); return {} },
}))
const { anadirCargoExtra } = await import('@/modules/conta/crm/clientes/ficha/datosCargoExtra')
const { useMesDelCobro } = await import('@/modules/conta/crm/clientes/ficha/useMesDelCobro')
const { default: ElegirMes } = await import('@/modules/conta/crm/clientes/ficha/ElegirMes')
type Mes = ReturnType<typeof useMesDelCobro>

const SIN_NADA: CalendarioCobro = { diaPropio: null, diaEmpresa: 4, cargoDelMes: {}, notas: [], fuera: [], aprobados: [] }
function pinta(c: CalendarioCobro | null, desde = '2026-12', plazos = 1, qc = new QueryClient()): { html: string; mes: Mes; qc: QueryClient } {
  if (c) qc.setQueryData(['ficha-calendario-cobro', 'a', 'e', 'p', desde], c)
  let mes: Mes | null = null
  const Prueba = () => {
    mes = useMesDelCobro({ cuenta: 'a', empresa: 'e', partyId: 'p', abierto: true, medio: 'domiciliacion', plazos })
    return <ElegirMes mes={mes} plazos={plazos} />
  }
  const html = renderToStaticMarkup(<QueryClientProvider client={qc}><Prueba /></QueryClientProvider>)
  return { html, mes: mes!, qc }
}

describe('el mes en que entra un cargo', () => {
  beforeEach(() => { llamadas.length = 0; vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-24T19:00:00Z')) })
  afterEach(() => { vi.useRealTimers() })

  it('«Añadir cargo» manda a la base el mes elegido', async () => {
    await anadirCargoExtra('e', 'p', 'Cargo inventado', 2000, null, true, '2027-01')
    expect(llamadas).toEqual([{ fn: 'conta_cargo_extra_anadir', args: { p_company: 'e', p_party: 'p', p_concepto: 'Cargo inventado', p_base_cent: 2000, p_iva_pct: null, p_con_retencion: true, p_mes: '2027-01' } }])
  })
  it('el 24 de diciembre sale puesto enero; diciembre se ve, con su porqué, y no se puede elegir', () => {
    const { html, mes } = pinta(SIN_NADA)
    expect(mes.primerMes).toBe('2027-01')
    expect(mes.suyos.meses).toEqual([{ mes: '2027-01', cargoEl: '2027-01-04', porque: null }])
    expect(html).toMatch(/<option value="2026-12" disabled="">[^<]*su cargo ya ha pasado<\/option>/)
    expect(html).toContain('<option value="2027-01" selected="">')
    expect(mes.vale).toBe(true)
  })
  it('se salta el mes con la nota emitida y el mes en que está fuera', () => {
    const { mes } = pinta({ ...SIN_NADA, notas: [{ mes: '2027-01', numero: 'X-1', estado: 'emitido', decision: 'aprobado' }], fuera: ['2027-02'] })
    expect(mes.primerMes).toBe('2027-03')
  })
  it('avisa de que hay que volver a aprobar el mes ya aprobado', () => {
    expect(pinta({ ...SIN_NADA, aprobados: ['2027-01'] }).mes.reaprobar.map((m) => m.mes)).toEqual(['2027-01'])
    expect(pinta({ ...SIN_NADA, aprobados: ['2027-02'] }).mes.reaprobar).toEqual([])
  })
  it('si la ficha se quedó abierta y el mes ya no llega, lo dice antes de guardar', () => {
    const { mes } = pinta(SIN_NADA)
    expect(mes.yaNoVale()).toBeNull()
    vi.setSystemTime(new Date('2027-01-03T10:00:00Z'))
    expect(mes.yaNoVale()).toMatch(/ya no puede entrar \(ya no da tiempo a cargarlo\)\. Elige otro mes\./)
  })
  it('si falla volver a leer el calendario, no vale aunque quede el de antes', async () => {
    const { qc } = pinta(SIN_NADA)
    vi.useRealTimers()
    await qc.fetchQuery({ queryKey: ['ficha-calendario-cobro', 'a', 'e', 'p', '2026-12'], queryFn: () => Promise.reject(new Error('sin red')), retry: false, staleTime: 0 }).catch(() => {})
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-24T19:00:00Z'))
    const { html, mes } = pinta(null, '2026-12', 1, qc)
    expect(mes.calendario).toEqual(SIN_NADA)
    expect(mes.vale).toBe(false)
    expect(mes.yaNoVale()).toMatch(/^no se ha podido leer/)
    expect(html).toContain('sin red')
  })
  it('un cargo que espera visto bueno no se da por metido, aunque la nota de su mes ya esté emitida', () => {
    const x = { mes: '2027-01', esperaVisto: false, pausado: false }, emitida = new Set(['2027-01']), ninguna = new Set<string>()
    expect(estadoCargo(x, ninguna).texto).toBe('Por aprobar en la nota')
    expect(estadoCargo(x, emitida).texto).toBe('En una nota emitida')
    expect(estadoCargo({ ...x, esperaVisto: true }, emitida).texto).toBe('Espera visto bueno: no está en la nota')
    expect(estadoCargo({ ...x, pausado: true }, emitida).texto).toBe('En pausa: no está en la nota')
  })
  it('sin ningún mes libre no vale, y lo dice', () => {
    const { html, mes } = pinta({ ...SIN_NADA, fuera: Array.from({ length: 24 }, (_, i) => `${2026 + Math.floor((11 + i) / 12)}-${String(((11 + i) % 12) + 1).padStart(2, '0')}`) })
    expect(mes.primerMes).toBeNull(); expect(mes.vale).toBe(false)
    expect(html).toContain('No hay ningún mes libre')
  })
})
