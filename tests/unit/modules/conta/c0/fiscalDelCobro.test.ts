// C0 (Julio, 16/12: «las tarifas de la autónoma en base sin IVA») · Lo que se cobra = base + IVA − la retención de la ficha
// del cliente, en el cálculo único (reciboDelMes), en lo que lee la base (fiscalDe) y en la factura del cobro (facturaDelRecibo).
// Clientes, servicios e importes inventados (T11).
import { describe, expect, it } from 'vitest'
import { reciboDelMes, type Asignacion, type Catalogo, type FiscalDeCobro, type Precio } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { fiscalDe } from '../../../../../supabase/functions/_shared/cobro/datos'
import { lineasDelMes, type Recibo } from '../../../../../supabase/functions/_shared/cobro/recibo'
import { facturaDelRecibo } from '../../../../../supabase/functions/_shared/cobro/factura'

const E = 'autonoma'
const ASESORIA = { tipo: 'servicio', servicioId: 'asesoria' } as const
const LABORAL = { tipo: 'servicio', servicioId: 'laboral' } as const
const VIGILANCIA = { tipo: 'servicio', servicioId: 'vigilancia' } as const
const precio = (id: string, objetivo: Precio['objetivo'], cent: number, clienteId: string | null = null, porTrabajador = false): Precio =>
  ({ id, empresaId: E, objetivo, clienteId, desde: '2026-01', hasta: null,
    forma: porTrabajador ? { tipo: 'por_trabajador', importeCent: cent } : { tipo: 'fijo', periodo: 'mes', importeCent: cent } })
const fiscal = (preciosConIva: boolean, retienen: [string, number][] = [['retiene', 15]]): FiscalDeCobro => ({
  empresas: new Map([[E, { preciosConIva, ivaPct: 21, retienePorCliente: true }]]),
  retencionDe: new Map(retienen),
  serviciosSinRetencion: new Set(['vigilancia']),
})
const catalogo = (f?: FiscalDeCobro): Catalogo => ({
  servicios: [{ id: 'asesoria', empresaId: E, nombre: 'Asesoría' }, { id: 'laboral', empresaId: E, nombre: 'Gestión laboral' }, { id: 'vigilancia', empresaId: E, nombre: 'Vigilancia' }],
  niveles: [], paquetes: [],
  precios: [precio('p1', ASESORIA, 5000), precio('p2', LABORAL, 2000, null, true), precio('p3', VIGILANCIA, 1000)],
  ...(f ? { fiscal: f } : {}),
})
const asig = (id: string, cliente: string, objetivo: Asignacion['objetivo'], trabajadores?: number): Asignacion => ({
  id, clienteId: cliente, empresaId: E, objetivo, desde: '2026-01', hasta: null,
  ...(trabajadores ? { trabajadores: Array.from({ length: trabajadores }, (_, i) => ({ nombre: `Persona Prueba ${i + 1}`, desde: '2026-01', hasta: null })) } : {}),
})
const deCliente = (c: string) => [asig(`${c}-a`, c, ASESORIA), asig(`${c}-l`, c, LABORAL, 2), asig(`${c}-v`, c, VIGILANCIA)]

describe('C0 · tarifas sin IVA: lo que se cobra es base + IVA − retención', () => {
  it('cliente que retiene: 50 + 10,50 − 7,50 = 53; laboral 2 × 20 = 40 → 42,40; la vigilancia sin retención: 10 → 12,10', () => {
    const r = reciboDelMes(catalogo(fiscal(false)), deCliente('retiene'), 'retiene', E, '2027-01')
    expect(r.lineas.map((l) => l.importeCent)).toEqual([5300, 4240, 1210])
    expect(r.totalCent).toBe(10750)
    expect(r.fiscal).toEqual({ baseCent: 10000, ivaCent: 2100, retencionCent: 1350 })
    expect(r.lineas[2].fiscal).toEqual({ baseCent: 1000, ivaPct: 21, ivaCent: 210, retencionPct: 0, retencionCent: 0 })
    expect(r.lineas[0].cuenta).toBe('50,00 € al mes · base 50,00 € + 21 % de IVA − 15 % de retención')
  })
  it('cliente sin retención en su ficha: base + IVA (50 → 60,50)', () => {
    const r = reciboDelMes(catalogo(fiscal(false)), deCliente('particular'), 'particular', E, '2027-01')
    expect(r.lineas.map((l) => l.importeCent)).toEqual([6050, 4840, 1210])
    expect(r.fiscal?.retencionCent).toBe(0)
  })
  it('retención del 7 % (profesional de inicio)', () => {
    const r = reciboDelMes(catalogo(fiscal(false, [['nuevo', 7]])), [asig('n', 'nuevo', ASESORIA)], 'nuevo', E, '2027-01')
    expect(r.totalCent).toBe(5000 + 1050 - 350)
  })
  it('una empresa que no es persona física no retiene aunque el cliente lo tenga en su ficha', () => {
    const f = fiscal(false)
    const sociedad: FiscalDeCobro = { ...f, empresas: new Map([[E, { preciosConIva: false, ivaPct: 21, retienePorCliente: false }]]) }
    expect(reciboDelMes(catalogo(sociedad), [asig('a', 'retiene', ASESORIA)], 'retiene', E, '2027-01').totalCent).toBe(6050)
  })
  it('con precios con IVA (QBO) o sin lo fiscal, nada cambia: el precio es lo que se cobra', () => {
    for (const c of [catalogo(fiscal(true)), catalogo()]) {
      const r = reciboDelMes(c, deCliente('retiene'), 'retiene', E, '2027-01')
      expect(r.lineas.map((l) => l.importeCent)).toEqual([5000, 4000, 1000])
      expect(r.fiscal).toBeUndefined()
      expect(r.lineas[0].fiscal).toBeUndefined()
    }
  })
})

describe('C0 · fiscalDe: lo que devuelve conta_fiscal_del_cobro', () => {
  it('lee empresas, retenciones y servicios sin retención; vacío o sin empresas → null', () => {
    const f = fiscalDe({ empresas: [{ company_id: E, precios_con_iva: false, iva_pct: 21, retiene_por_cliente: true }],
      retienen: [{ party_id: 'retiene', pct: '15.00' }], servicios_sin_retencion: ['vigilancia'] })
    expect(f?.empresas.get(E)).toEqual({ preciosConIva: false, ivaPct: 21, retienePorCliente: true })
    expect(f?.retencionDe.get('retiene')).toBe(15)
    expect(f?.serviciosSinRetencion.has('vigilancia')).toBe(true)
    expect(fiscalDe({})).toBeNull()
    expect(fiscalDe(null)).toBeNull()
    expect(fiscalDe({ empresas: [{ company_id: E }] })?.empresas.get(E)?.preciosConIva).toBe(true)
  })
})

describe('C0 · la factura del cobro con el desglose de cada línea', () => {
  const reciboDe = (c: Catalogo, cliente: string, totalCent: number, lineas = lineasDelMes(c, deCliente(cliente), cliente, E, '2027-01')) =>
    ({ clave: 'k', mes: '2027-01', lineas, totalCent, anteriorCent: null, cambios: [], pideClic: false, parado: [] } as unknown as Recibo)
  const SIN_IVA = { ivaPct: 21, retencionPct: 0, preciosConIva: false }
  it('sin retención: base e IVA línea a línea; el total es lo que se cobra', () => {
    const fa = facturaDelRecibo(reciboDe(catalogo(fiscal(false)), 'particular', 12100), SIN_IVA)
    expect({ base: fa.baseCent, iva: fa.ivaCent, ret: fa.retencionCent, total: fa.totalCent }).toEqual({ base: 10000, iva: 2100, ret: 0, total: 12100 })
    expect(fa.lineas.map((l) => l.baseCent)).toEqual([5000, 4000, 1000])
    expect(fa.lineas[1]).toMatchObject({ cantidad: 2, precioCent: 2000 })
  })
  it('C5 · con la retención de la ficha: cada línea con la suya, redondeada en la línea, y el total es lo que se cobra', () => {
    const fa = facturaDelRecibo(reciboDe(catalogo(fiscal(false)), 'retiene', 10750), SIN_IVA)
    expect(fa.totalCent).toBe(10750)
    expect(fa.baseCent + fa.ivaCent - fa.retencionCent).toBe(10750)
    expect(fa.lineas.every((l) => l.retencionPct === 15 || l.retencionPct === 0)).toBe(true)
    expect(fa.lineas.reduce((t, l) => t + (l.retencionCent ?? 0), 0)).toBe(fa.retencionCent)
    expect(fa.lineas.every((l) => l.retencionCent === Math.round((l.baseCent * (l.retencionPct ?? 0)) / 100))).toBe(true)
    expect(fa.retencionCent).toBeGreaterThan(0)
  })
  it('C5 · una línea cuya retención no es el % de su base no se factura (nunca una factura distinta de lo cobrado)', () => {
    const c = catalogo(fiscal(false))
    const lineas = lineasDelMes(c, deCliente('retiene'), 'retiene', E, '2027-01')
    const l = lineas.find((x) => (x.fiscal?.retencionCent ?? 0) > 0)!
    l.fiscal = { ...l.fiscal!, retencionCent: l.fiscal!.retencionCent + 1 }
    expect(() => facturaDelRecibo(reciboDe(c, 'retiene', 10749, lineas), SIN_IVA)).toThrow(/no es el 15 %/)
  })
  it('líneas con desglose y sin él en el mismo recibo: no se factura (el IVA se sumaría dos veces)', () => {
    const c = catalogo(fiscal(false))
    const lineas = lineasDelMes(c, deCliente('particular'), 'particular', E, '2027-01')
    delete lineas[2].fiscal
    expect(() => facturaDelRecibo(reciboDe(c, 'particular', 12100, lineas), SIN_IVA)).toThrow(/mezcla/)
  })
})

describe('C0 · un servicio sin retención con precio propio (servicio#asignación) sigue sin retención', () => {
  it('la vigilancia con su propio importe no retiene', () => {
    const c = catalogo(fiscal(false))
    const propio = { tipo: 'servicio', servicioId: 'vigilancia#v1' } as const
    c.precios.push({ ...precio('p4', propio, 1000, 'retiene') })
    c.servicios.push({ id: 'vigilancia#v1', empresaId: E, nombre: 'Vigilancia' })
    const r = reciboDelMes(c, [asig('v1', 'retiene', propio)], 'retiene', E, '2027-01')
    expect(r.totalCent).toBe(1210)
  })
})
