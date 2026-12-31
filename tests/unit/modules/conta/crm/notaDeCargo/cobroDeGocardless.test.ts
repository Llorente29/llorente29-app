// PCF1 · El próximo cobro de la ficha cuando lo cobra GoCardless: solo sus cargos, con el importe que se le va a cobrar.
// El caso es el de verdad (31/12): dos cuotas de otras empresas del grupo colgaban de una ficha y enseñaba 822,80 € en vez de
// 363,00 €. Datos inventados (T11): «Persona Prueba …».
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { conLoDeGocardless, proximoDeGocardless, avisosDeGocardless, type CargoGc } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/cobroDeGocardless'
import type { ProximoCobro, SuscripcionViva } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/modeloNota'
import { E, P, pantalla } from './comun'

const base: Record<string, Record<string, unknown>[]> = {}
vi.mock('@/modules/conta/services/bd', () => {
  const tabla = (t: string) => {
    let filas = base[t] ?? []
    const q: Record<string, unknown> = {}
    const filtro = (f: (x: Record<string, unknown>) => boolean) => { filas = filas.filter(f); return q }
    Object.assign(q, {
      select: () => q, order: () => q, limit: () => q,
      eq: (c: string, v: unknown) => filtro((x) => !(c in x) || x[c] === v), neq: (c: string, v: unknown) => filtro((x) => x[c] !== v),
      in: (c: string, v: unknown[]) => filtro((x) => v.includes(x[c])), gte: (c: string, v: string) => filtro((x) => String(x[c]) >= v),
      is: (c: string, v: unknown) => filtro((x) => (x[c] ?? null) === v), not: (c: string) => filtro((x) => (x[c] ?? null) !== null),
      then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: filas, error: null }).then(ok),
    })
    return q
  }
  return { tabla, rpc: vi.fn(), mensaje: (a: string) => a }
})
let laPantalla = pantalla()
vi.mock('@/modules/conta/gestoria/g04/datos', () => ({ leerClientes: async () => laPantalla }))
const { leerNotaDeCargo } = await import('@/modules/conta/crm/clientes/ficha/notaDeCargo/datosNota')

const sub = (gc: string, cliente: string, importe: number, o: Record<string, unknown> = {}) => ({ company_id: E, gc_id: gc, gc_cliente_id: cliente, nombre: 'Cuota de prueba', importe, intervalo: 'monthly', cada: 1, estado: 'active', inicio: '2026-11-04', proximo_cobro_fecha: '2027-02-04', proximo_cobro_importe: importe, ...o })
const cargo = (id: string, mandato: string, s: string | null, importe: number, o: Record<string, unknown> = {}) => ({ company_id: E, gc_id: id, mandato_gc_id: mandato, suscripcion_gc_id: s, fecha: '2027-01-04', importe, descripcion: 'Cargo de prueba', estado: 'pending_submission', ...o })
const linea = (id: string, party: string, s: string, importe: number, o: Record<string, unknown> = {}) => ({ id: `linea:${id}`, tipo: 'cuota', cliente_id: party, empresa_id: E, servicio_id: 'gestoria', desde: '2026-11-01', hasta: null, importe_propio: importe, suscripcion_gc_id: s, ...o })
const leer = (party: string, hoy = '2026-12-31') => leerNotaDeCargo(new QueryClient(), 'cuenta', party, hoy, new Map([[E, 'Empresa Prueba']]))
const prox = (p: ProximoCobro) => { if (!p.hay) throw new Error(p.porque); return p.nota }

beforeEach(() => {
  for (const k of Object.keys(base)) delete base[k]
  laPantalla = pantalla()
  // Dos empresas del grupo: P.gc (CU_A) y P.normal (CU_B). En Sumied, la cuota de la segunda cuelga de la primera.
  laPantalla.clientes = laPantalla.clientes.map((c) => (c.cliente_id === P.gc ? { ...c, cliente_en_gocardless: 'CU_A' } : c.cliente_id === P.normal ? { ...c, cliente_en_gocardless: 'CU_B' } : c))
  laPantalla.asignaciones = [linea('a1', P.gc, 'SB_A', 217.8), linea('b1', P.gc, 'SB_B', 242),
    linea('a2', P.gc, 'SB_A2', 24.2, { servicio_id: 'laboral', empleado_nombre: 'Persona Prueba Uno' }), linea('a3', P.gc, 'SB_A3', 24.2, { servicio_id: 'laboral', empleado_nombre: 'Persona Prueba Dos' })]
  base.conta_gc_cliente = [{ company_id: E, gc_id: 'CU_A', party_id: P.gc }, { company_id: E, gc_id: 'CU_B', party_id: P.normal }]
  base.conta_cobro_cliente = [{ company_id: E, party_id: P.gc, gc_cliente_id: 'CU_A' }, { company_id: E, party_id: P.normal, gc_cliente_id: 'CU_B' }]
  base.conta_gc_mandato = [{ company_id: E, gc_id: 'MD_A', gc_cliente_id: 'CU_A' }, { company_id: E, gc_id: 'MD_B', gc_cliente_id: 'CU_B' }]
  base.conta_gc_suscripcion = [sub('SB_A', 'CU_A', 217.8), sub('SB_A2', 'CU_A', 24.2), sub('SB_A3', 'CU_A', 24.2), sub('SB_B', 'CU_B', 242)]
  base.conta_gc_cobro = [cargo('PM1', 'MD_A', 'SB_A', 217.8), cargo('PM2', 'MD_A', 'SB_A2', 24.2), cargo('PM3', 'MD_A', 'SB_A3', 24.2), cargo('PM4', 'MD_B', 'SB_B', 242)]
  base.conta_cobro_gocardless = [{ company_id: E, cobro_real: false }]
  base.conta_gestoria_ajustes = [{ company_id: E, precios_con_iva: true, iva_pct: 21, retencion_pct: 0, dia_aviso: 2, dia_cargo: 4 }]
})

describe('PCF1 · la ficha de una empresa que cobra con GoCardless', () => {
  it('enseña solo lo de esa empresa, aunque cuelguen de ella cuotas de otra del grupo', async () => {
    const d = await leer(P.gc)
    const n = prox(d.porEmpresa[0]!.proximo)
    expect(n.cifras?.total).toBe('266,20 €')
    expect(n.lineas.map((l) => [l.texto, l.cuenta, l.importe, l.trabajadores.length])).toEqual([['Gestoría mensual', 'Cuota de prueba', '217,80 €', 0], ['Gestión laboral', '2 × 24,20 €', '48,40 €', 2]])
    expect(n.cargoCreado).toBe(true)
    expect(d.cifraProximo).toEqual({ valor: '4 ene · 266,20 €', sub: 'Lo cobra GoCardless' })
  })
  it('y la otra empresa enseña lo suyo, aunque en Sumied no tenga la cuota', async () => {
    const e = (await leer(P.normal)).porEmpresa[0]!
    expect(prox(e.proximo).cifras?.total).toBe('242,00 €')
  })
  it('ningún «Riesgo de doble cobro»: solo que las cuotas de Sumied no dicen lo mismo', async () => {
    const e = (await leer(P.gc)).porEmpresa[0]!
    expect(e.avisos.map((a) => a.id)).toEqual(['distinto'])
    expect(e.avisos[0]!.texto).toContain('GoCardless le cobra 266,20 € de cuotas, y eso es lo que pagará. En Sumied están apuntadas por 508,20 €')
    laPantalla.asignaciones = laPantalla.asignaciones.map((a) => (a.id === 'linea:b1' ? { ...a, cliente_id: P.normal } : a))
    expect((await leer(P.gc)).porEmpresa[0]!.avisos).toEqual([])
    expect((await leer(P.normal)).porEmpresa[0]!.avisos).toEqual([])
  })
  it('un cargo suelto también se le cobra: suma, y no es una diferencia de cuotas', async () => {
    base.conta_gc_cobro!.push(cargo('PM5', 'MD_B', null, 48.4, { descripcion: 'Cambio de prueba' }))
    // El mismo trabajo, apuntado también en Sumied: no es una diferencia de cuotas.
    laPantalla.asignaciones = [linea('b1', P.normal, 'SB_B', 242), { id: 'linea:x', tipo: 'suelto', cliente_id: P.normal, empresa_id: E, servicio_id: 'renta', detalle: 'Cambio', importe_propio: 48.4, desde: '2027-01-01', hasta: '2027-01-01' }]
    const e = (await leer(P.normal)).porEmpresa[0]!
    expect(prox(e.proximo).cifras?.total).toBe('290,40 €')
    expect(prox(e.proximo).lineas.map((l) => [l.texto, l.origen])).toEqual([['Gestoría mensual', 'cuota'], ['Cambio de prueba', 'suelto']])
    expect(e.avisos).toEqual([])
  })
  it('una nota de prueba sin cargo no se la cobra a nadie: manda GoCardless', async () => {
    base.conta_recibo = [{ company_id: E, party_id: P.normal, mes: '2027-01', numero: null, estado: 'preparado', lineas: [], total_cent: 99900, cobrar_cent: 99900, gc_cobro_id: null }]
    const e = (await leer(P.normal)).porEmpresa[0]!
    expect(prox(e.proximo).cifras?.total).toBe('242,00 €')
    expect(e.avisos.map((a) => a.id)).not.toContain('doble')
  })
  it('dejado fuera del mes en Sumied, GoCardless le cobra igual: lo dice en rojo', async () => {
    base.conta_cobro_fuera_mes = [{ company_id: E, party_id: P.gc, mes: '2027-01', motivo: 'prueba', vuelto_at: null }]
    expect((await leer(P.gc)).porEmpresa[0]!.avisos.map((a) => a.id)).toContain('fuera')
  })
  it('pasado el día 4, el próximo es el de febrero; sin cargos ni suscripciones, lo dice', async () => {
    expect(prox((await leer(P.gc, '2027-01-05')).porEmpresa[0]!.proximo).cargo).toEqual({ fecha: '2027-02-04', texto: '4 de febrero' })
    base.conta_gc_suscripcion = []; base.conta_gc_cobro = []
    expect((await leer(P.gc)).porEmpresa[0]!.proximo).toMatchObject({ hay: false, titulo: 'Sin cargo', porque: 'GoCardless no tiene ningún cargo para él. Según su tarifa serían 508,20 €.' })
  })
})

describe('PCF1 · la ficha de una empresa que cobra desde Sumied', () => {
  const nota = (o: Record<string, unknown> = {}) => ({ company_id: E, party_id: P.normal, mes: '2027-01', numero: 'NC-1', estado: 'enviado', total_cent: 10000, cobrar_cent: 10000, gc_cobro_id: 'PM_N', cargo_el: '2027-01-04',
    lineas: [{ asignacionId: 'linea:b1', servicioId: 'gestoria', texto: 'Gestoría mensual', importeCent: 10000, cuenta: '', trabajadores: null }], factura: { baseCent: 8264, ivaCent: 1736, totalCent: 10000 }, ...o })
  beforeEach(() => {
    base.conta_cobro_gocardless = [{ company_id: E, cobro_real: true }]
    base.conta_gc_suscripcion = []
    base.conta_recibo = [nota()]
    base.conta_gc_cobro = [cargo('PM_N', 'MD_B', null, 100)]
  })
  const suya = async (hoy?: string) => (await leer(P.normal, hoy)).porEmpresa[0]!
  it('el cargo de su nota no se cuenta dos veces, y sin nada más la nota sale igual que siempre', async () => {
    const e = await suya()
    expect([prox(e.proximo).cifras, e.avisos]).toEqual([{ base: '82,64 €', iva: '17,36 €', retencion: null, total: '100,00 €', totalCent: 10000 }, []])
  })
  it('un suelto: el mismo día suma; otro día se dice aparte; antes de la nota de febrero, es el próximo', async () => {
    base.conta_gc_cobro!.push(cargo('PM_S', 'MD_B', null, 48.4))
    expect(prox((await suya()).proximo).cifras?.total).toBe('148,40 €')
    base.conta_gc_cobro![1]!.fecha = '2027-01-08'
    const n = prox((await suya()).proximo)
    expect([n.cifras?.total, n.cambios.at(-1)?.texto]).toEqual(['100,00 €', 'Además, el 8 de enero se le cobrarán 48,40 €: Cargo de prueba.'])
    base.conta_recibo!.push(nota({ mes: '2027-02', numero: null, estado: 'preparado', gc_cobro_id: null, cargo_el: '2027-02-04' }))
    const f = prox((await suya('2027-01-05')).proximo)
    expect([f.cargo.fecha, f.cifras?.total, f.cambios.at(-1)?.texto]).toEqual(['2027-01-08', '48,40 €', 'Y el 4 de febrero, su nota de febrero de 2027: 100,00 €.'])
  })
  it('el cargo que dejó creado su suscripción al pausarla: suma y avisa en rojo de los dos cobros', async () => {
    base.conta_gc_cobro!.push(cargo('PM_V', 'MD_B', 'SB_B', 100))
    const e = await suya()
    expect([prox(e.proximo).cifras?.total, e.avisos.map((a) => [a.id, a.tono])]).toEqual(['200,00 €', [['doble', 'rojo']]])
  })
  it('una nota devuelta que se vuelve a pasar es un cobro más; la de otra ficha con el mismo mandato, no', async () => {
    base.conta_recibo!.push(nota({ mes: '2026-12', gc_cobro_id: 'PM_DIC' }), nota({ party_id: P.gc, gc_cobro_id: 'PM_OTRA' }))
    base.conta_gc_cobro!.push(cargo('PM_DIC', 'MD_B', null, 70), cargo('PM_OTRA', 'MD_B', null, 500))
    expect(prox((await suya()).proximo).cifras?.total).toBe('170,00 €')
  })
  it('cancelada o dejada fuera del mes: nunca «Se le cobrará»', async () => {
    base.conta_gc_cobro = []
    base.conta_recibo = [nota({ estado: 'cancelado' })]
    expect((await suya()).proximo).toMatchObject({ hay: false, titulo: 'Cancelado' })
    base.conta_recibo = [nota({ estado: 'preparado', decision: 'este_mes_no', gc_cobro_id: null })]
    expect((await suya()).proximo).toMatchObject({ hay: false, titulo: 'No se cobra' })
  })
})

describe('PCF1 · piezas', () => {
  const c = (o: Partial<CargoGc> = {}): CargoGc => ({ gcId: 'PM', suscripcionId: null, fecha: '2027-01-04', cent: 1000, concepto: 'Suelto', estado: 'pending_submission', ...o })
  const s = (o: Partial<SuscripcionViva> = {}): SuscripcionViva => ({ gc_id: 'SB', nombre: 'Cuota', importe: 20, intervalo: 'monthly', cada: 1, estado: 'active', inicio: null, proximo_cobro_fecha: '2027-01-04', ...o })
  const e = (cargos: CargoGc[], subs: SuscripcionViva[] = []) => ({ hoy: '2026-12-31', empresaId: E, cargos, subs, queEs: new Map() })
  it('la suscripción cuyo cargo ya está creado (o cancelado) no se cuenta otra vez', () => {
    expect(prox(proximoDeGocardless(e([c({ suscripcionId: 'SB', cent: 2000 })], [s()]))!).cifras?.total).toBe('20,00 €')
    expect(prox(proximoDeGocardless(e([c({ suscripcionId: 'SB', estado: 'cancelled' })], [s()]))!).cargo.fecha).toBe('2027-02-04')
  })
  it('la lectura es de ayer y el cargo ya pasó: una mensual vuelve a cobrar el mes siguiente; una anual, no se sabe', () => {
    const hoy = (x: SuscripcionViva) => proximoDeGocardless({ ...e([], [x]), hoy: '2027-01-05' })
    expect(prox(hoy(s())!).cargo.fecha).toBe('2027-02-04')
    expect(hoy(s({ fin: '2027-01-31' }))).toBeNull()
    expect(hoy(s({ intervalo: 'yearly' }))).toBeNull()
  })
  it('lo de otro día del mismo mes se dice aparte', () => {
    const n = prox(proximoDeGocardless(e([c()], [s({ proximo_cobro_fecha: '2027-01-25' })]))!)
    expect([n.cifras?.total, n.cambios[0]?.texto]).toEqual(['10,00 €', 'Además, el 25 de enero se le cobrarán 20,00 €: Cuota.'])
  })
  it('dos cobros de verdad: la suscripción y un cargo de una nota de Sumied', () => {
    const x = e([c({ suscripcionId: 'SB', cent: 2000 })], [s()])
    const nota = { mes: '2027-01', gc_cobro_id: 'PM9', estado: 'enviado', cobrar_cent: 2100, total_cent: 2100 }
    expect(avisosDeGocardless({ ...x, proximo: proximoDeGocardless(x)!, notas: [nota as never], sumiedCent: 2000, fuera: null }).map((a) => a.id)).toEqual(['doble'])
  })
  it('cobra Sumied: a la nota se le suma el cargo suelto; sin nota, sale solo el suelto', () => {
    const p = { hay: true, nota: { cargo: { fecha: '2027-01-04', texto: '4 de enero' }, numero: 'NC-1', cambios: [], lineas: [{ texto: 'Gestoría' }], cifras: { total: '62,00 €', totalCent: 6200 } } } as unknown as ProximoCobro
    const n = prox(conLoDeGocardless(p, e([c()])))
    expect([n.cifras?.total, n.lineas.map((l) => l.importe)]).toEqual(['72,00 €', ['62,00 €', '10,00 €']])
    const sin = { hay: false, empresaId: E, mes: '2027-01', mesTexto: 'enero de 2027', titulo: 'De baja', porque: 'x' } as ProximoCobro
    expect(prox(conLoDeGocardless(sin, e([c()]))).cifras?.total).toBe('10,00 €')
    expect(conLoDeGocardless(sin, e([]))).toBe(sin)
  })
})
