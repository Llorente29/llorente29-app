// R19 · paso 1 · Sumied igual a GoCardless (conta-gocardless-leer/igualar.ts). Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { baseDeLoCobrado, fraseNoIgualada, mesDeBaja, planIgualar, type LineaParaIgualar, type SuscripcionParaIgualar } from '../../../../../supabase/functions/conta-gocardless-leer/igualar'
import type { Tarifa } from '../../../../../supabase/functions/conta-gocardless-leer/comparacion'

const E = 'emp-1'
const HOY = '2026-11-25'
const MES = '2026-12'
const linea = (id: string, partyId: string, suscripcionId: string, x: Partial<LineaParaIgualar> = {}): LineaParaIgualar => ({
  id, partyId, emisor: E, servicio: 'srv-gestoria', nombreServicio: 'Gestoría mensual', detalle: null, empleado: null, importePropioCent: null,
  periodo: 'mes', desde: '2026-01', hasta: null, suscripcionId, ...x,
})
const susc = (id: string, cliente: string, importeCent: number, x: Partial<SuscripcionParaIgualar> = {}): SuscripcionParaIgualar => ({
  id, clienteGcId: cliente, nombreCliente: `Cliente ${cliente}`, nombre: 'GESTORIA MENSUAL', importeCent, estado: 'active', fin: null, periodo: 'mes', cobraEnElMes: true, ...x,
})
const tarifas: Tarifa[] = [{ emisor: E, servicio: 'srv-gestoria', clienteId: null, importeCent: 6050, periodo: 'mes', desde: '2026-01', hasta: null }]

describe('R19 · Sumied igual a GoCardless', () => {
  it('atado y con el mismo importe: no cambia nada', () => {
    const r = planIgualar(E, HOY, MES, [linea('l1', 'p1', 's1')], tarifas, [susc('s1', 'c1', 6050)], new Map([['c1', 'p1']]), new Set())
    expect(r).toEqual({ cambios: [], pendientes: [] })
  })
  it('atado y GoCardless cobra otro importe: la línea lleva el de GoCardless', () => {
    const r = planIgualar(E, HOY, MES, [linea('l1', 'p1', 's1')], tarifas, [susc('s1', 'c1', 7260)], new Map([['c1', 'p1']]), new Set())
    expect(r.cambios).toEqual([{ lineaId: 'l1', partyId: 'p1', que: 'importe', linea: 'Gestoría mensual', importePropioCent: 7260, gocardlessCent: 7260, antes: { hasta: null, importePropioCent: null, alMesCent: 6050 },
      porque: '«Gestoría mensual»: Sumied 60,50 € y GoCardless cobra 72,60 € al mes: se pone el de GoCardless.' }])
  })
  it('atado y GoCardless ya no la cobra: la baja, el día 1 del último mes que se cobra entero (la regla de Sumied)', () => {
    const r = planIgualar(E, HOY, MES, [linea('l1', 'p1', 's1'), linea('l2', 'p1', 's2'), linea('l3', 'p1', 's3')], tarifas,
      [susc('s1', 'c1', 6050, { estado: 'cancelled' }), susc('s2', 'c1', 6050, { estado: 'finished', fin: '2027-01-01' }), susc('s3', 'c1', 6050, { estado: 'cancelled', fin: '2026-12-15' })],
      new Map([['c1', 'p1']]), new Set())
    expect(r.cambios.map((c) => [c.lineaId, c.que, c.hasta])).toEqual([['l1', 'baja', '2026-11-01'], ['l2', 'baja', '2026-12-01'], ['l3', 'baja', '2026-12-01']])
    // Cumple el CHECK de conta_linea: día 1 y no antes de «desde».
    for (const c of r.cambios) { expect(c.hasta!.slice(8)).toBe('01'); expect(c.hasta!.slice(0, 7) >= '2026-01').toBe(true) }
    expect(r.cambios[0].porque).toBe('GoCardless ya no cobra «GESTORIA MENSUAL» (cancelada): «Gestoría mensual» se cobra entera noviembre de 2026 y ya no desde el mes siguiente.')
  })
  it('la baja caería antes del alta de la línea: no se fuerza, va a «Pendiente de revisar»', () => {
    const r = planIgualar(E, HOY, MES, [linea('l1', 'p1', 's1', { desde: '2026-12' })], tarifas, [susc('s1', 'c1', 6050, { estado: 'cancelled' })], new Map([['c1', 'p1']]), new Set())
    expect(r.cambios).toEqual([])
    expect(r.pendientes.map((p) => [p.tipo, p.porque_codigo, p.party_id])).toEqual([['totales_distintos', 'baja_antes_del_alta', 'p1']])
    expect(r.pendientes[0].porque).toBe('GoCardless ya no cobra «GESTORIA MENSUAL», pero «Gestoría mensual» empieza en diciembre de 2026 y la baja sería en noviembre de 2026: Sumied no la da de baja antes de su alta. Revísala.')
  })
  it('el mes de la baja: el del día anterior al fin de GoCardless; sin fin, el de hoy', () => {
    expect([mesDeBaja(null, '2026-11-25'), mesDeBaja('2026-12-01', '2026-11-25'), mesDeBaja('2026-12-04', '2026-11-25'), mesDeBaja('2027-01-01', '2026-11-25')])
      .toEqual(['2026-11-01', '2026-11-01', '2026-12-01', '2026-12-01'])
  })
  it('lo que no se ha podido igualar se dice en palabras, con el cliente y la línea; nunca el texto de la base', () => {
    const c = { lineaId: 'l1', partyId: 'p1', que: 'baja' as const, linea: 'Gestoría mensual', hasta: '2026-11-01', antes: { hasta: null, importePropioCent: null, alMesCent: 6050 }, porque: 'x' }
    const f = fraseNoIgualada(c, 'Cliente de prueba, S.L.', 'new row for relation "conta_linea" violates check constraint "conta_linea_check"')
    expect(f).toBe('No se ha podido dar de baja en noviembre de 2026 «Gestoría mensual» de Cliente de prueba, S.L.: la fecha de baja tiene que ser el día 1 de un mes y no antes de su alta. Lo demás se ha igualado; esta, revísala a mano.')
    expect(f).not.toMatch(/relation|constraint|violates/)
  })
  it('una línea ya de baja (antes o en el mes de la baja) no se vuelve a tocar', () => {
    for (const hasta of ['2026-10', '2026-11']) {
      const r = planIgualar(E, HOY, MES, [linea('l1', 'p1', 's1', { hasta })], tarifas, [susc('s1', 'c1', 6050, { estado: 'cancelled' })], new Map([['c1', 'p1']]), new Set())
      expect(r.cambios).toEqual([])
    }
  })
  it('lo no atado no se adivina: a «Pendiente de revisar», sin tocar la línea', () => {
    const r = planIgualar(E, HOY, MES, [linea('l1', 'p1', 's1'), linea('l2', 'p2', 's2')], tarifas,
      [susc('s1', 'c1', 9999), susc('s2', 'c2', 9999, { estado: 'cancelled' })], new Map([['c2', 'p9']]), new Set())
    expect(r.cambios).toEqual([])
    expect(r.pendientes.map((p) => [p.tipo, p.party_id, p.gc_cliente_id])).toEqual([['linea_sin_atar', 'p1', 'c1'], ['linea_en_otra_ficha', 'p2', 'c2'], ['gc_sin_atar', null, 'c1']])
    expect(r.pendientes[0].porque).toBe('«Gestoría mensual» sale de lo que GoCardless cobra a Cliente c1, que no está atado a ninguna ficha: Sumied no la cambia hasta que se ate.')
  })
  it('un cliente de GoCardless sin atar y que cobra en el mes: una sola línea con lo que cobra; si ya sale como «sin ficha», no se repite', () => {
    const ss = [susc('s1', 'c1', 6050), susc('s2', 'c1', 1200, { periodo: 'anio' }), susc('s3', 'c3', 6050), susc('s4', 'c4', 6050, { cobraEnElMes: false })]
    const r = planIgualar(E, HOY, MES, [], tarifas, ss, new Map(), new Set(['c3']))
    expect(r.pendientes.map((p) => [p.tipo, p.gc_cliente_id])).toEqual([['gc_sin_atar', 'c1']])
    expect(r.pendientes[0].porque).toBe('GoCardless cobra a Cliente c1 61,50 € al mes (2 suscripciones) y no está atado a ninguna ficha: no cuenta en Sumied hasta que se ate.')
  })
  it('una anual se compara en su periodo, y una de otro periodo no se toca', () => {
    const anual = linea('l1', 'p1', 's1', { periodo: 'anio', importePropioCent: 60000 })
    expect(planIgualar(E, HOY, MES, [anual], tarifas, [susc('s1', 'c1', 60000, { periodo: 'anio' })], new Map([['c1', 'p1']]), new Set()).cambios).toEqual([])
    expect(planIgualar(E, HOY, MES, [anual], tarifas, [susc('s1', 'c1', 5000, { periodo: 'mes' })], new Map([['c1', 'p1']]), new Set()).cambios).toEqual([])
  })
})

// IGQ1 · Empresa con tarifas SIN IVA (C0, caso de la autónoma): el precio es la base y GoCardless cobra base + IVA − retención.
// El 17/12 la lectura comparaba 10,00 € de base con 10,60 € de GoCardless y escribía 10,60 € encima de la base.
describe('IGQ1 · en la misma vara con precios en base', () => {
  const P = 'p1'
  const fiscal = (x: { preciosConIva?: boolean; retiene?: boolean; ret?: number; sinRet?: string[] } = {}) => ({
    empresas: new Map([[E, { preciosConIva: x.preciosConIva ?? false, ivaPct: 21, retienePorCliente: x.retiene ?? true }]]),
    retencionDe: new Map(x.ret === undefined ? [[P, 15]] : x.ret ? [[P, x.ret]] : []),
    serviciosSinRetencion: new Set(x.sinRet ?? []),
  })
  const enBase: Tarifa[] = [{ emisor: E, servicio: 'srv-gestoria', clienteId: null, importeCent: 1000, periodo: 'mes', desde: '2026-01', hasta: null }]
  const atado = new Map([['c1', P]])

  it('base 10,00 € con 15 % de retención y GoCardless 10,60 €: cuadra, no cambia nada', () => {
    expect(planIgualar(E, HOY, MES, [linea('l1', P, 's1')], enBase, [susc('s1', 'c1', 1060)], atado, new Set(), fiscal())).toEqual({ cambios: [], pendientes: [] })
  })
  it('base 10,00 € sin retención y GoCardless 12,10 €: cuadra', () => {
    expect(planIgualar(E, HOY, MES, [linea('l1', P, 's1')], enBase, [susc('s1', 'c1', 1210)], atado, new Set(), fiscal({ ret: 0 }))).toEqual({ cambios: [], pendientes: [] })
  })
  it('servicio sin retención (vigilancia): base 10,00 € + IVA = 12,10 € aunque el cliente retenga', () => {
    expect(planIgualar(E, HOY, MES, [linea('l1', P, 's1')], enBase, [susc('s1', 'c1', 1210)], atado, new Set(), fiscal({ sinRet: ['srv-gestoria'] }))).toEqual({ cambios: [], pendientes: [] })
  })
  it('importe propio en base (20,00 € → 21,20 €) y anual en su periodo (120,00 € → 127,20 €): cuadran', () => {
    const r = planIgualar(E, HOY, MES, [linea('l1', P, 's1', { importePropioCent: 2000 }), linea('l2', P, 's2', { importePropioCent: 12000, periodo: 'anio' })], enBase,
      [susc('s1', 'c1', 2120), susc('s2', 'c1', 12720, { periodo: 'anio' })], atado, new Set(), fiscal())
    expect(r).toEqual({ cambios: [], pendientes: [] })
  })
  it('no cuadra en la misma vara: manda GoCardless, guardado como su BASE exacta', () => {
    // GoCardless 12,72 € a un cliente con retención: base 12,00 € (12,00 + 2,52 − 1,80 = 12,72).
    const r = planIgualar(E, HOY, MES, [linea('l1', P, 's1')], enBase, [susc('s1', 'c1', 1272)], atado, new Set(), fiscal())
    expect(r.pendientes).toEqual([])
    expect(r.cambios).toEqual([{ lineaId: 'l1', partyId: P, que: 'importe', linea: 'Gestoría mensual', importePropioCent: 1200, gocardlessCent: 1272,
      antes: { hasta: null, importePropioCent: null, alMesCent: 1000 },
      porque: '«Gestoría mensual»: Sumied cobraría 10,60 € (base 10,00 €) y GoCardless cobra 12,72 € al mes: se pone la base 12,00 €, que con 21 % de IVA − 15 % de retención da lo de GoCardless.' }])
  })
  it('el caso del 17/12: nunca escribe lo cobrado como base (la base nueva, con IVA y retención, da justo GoCardless)', () => {
    for (const gc of [1060, 1210, 2120, 6065, 999]) {
      const r = planIgualar(E, HOY, MES, [linea('l1', P, 's1')], enBase, [susc('s1', 'c1', gc)], atado, new Set(), fiscal())
      for (const c of r.cambios) {
        const b = c.importePropioCent!
        expect(b + Math.round(b * 21 / 100) - Math.round(b * 15 / 100)).toBe(gc)
        expect(b).not.toBe(gc)
      }
    }
  })
  it('base hacia atrás con los dos redondeos: 12,10 € con 15 % → 11,41 € (no 11,42 €, que da 12,11 €)', () => {
    expect(baseDeLoCobrado(1210, 21, 15)).toBe(1141)
    expect(baseDeLoCobrado(1060, 21, 15)).toBe(1000)
    expect(baseDeLoCobrado(1210, 21, 0)).toBe(1000)
  })
  it('ninguna base da la cifra al céntimo: no toca la línea, va a «Pendiente de revisar»', () => {
    const casos = Array.from({ length: 400 }, (_, k) => 900 + k).filter((gc) => baseDeLoCobrado(gc, 21, 15) === null)
    expect(casos.length).toBeGreaterThan(0)
    const gc = casos[0]
    const r = planIgualar(E, HOY, MES, [linea('l1', P, 's1')], enBase, [susc('s1', 'c1', gc)], atado, new Set(), fiscal())
    expect(r.cambios).toEqual([])
    expect(r.pendientes.map((p) => [p.porque_codigo, p.datos.gocardless_cent])).toEqual([['importe_distinto_en_base', gc]])
  })
  it('sin precio en una empresa en base: pone la base de lo que cobra GoCardless, no lo cobrado', () => {
    const r = planIgualar(E, HOY, MES, [linea('l1', P, 's1')], [], [susc('s1', 'c1', 1060)], atado, new Set(), fiscal())
    expect(r.cambios.map((c) => [c.que, c.importePropioCent])).toEqual([['importe', 1000]])
  })
  it('la baja sigue igual con precios en base', () => {
    const r = planIgualar(E, HOY, MES, [linea('l1', P, 's1')], enBase, [susc('s1', 'c1', 1060, { estado: 'cancelled' })], atado, new Set(), fiscal())
    expect(r.cambios.map((c) => [c.que, c.hasta])).toEqual([['baja', '2026-11-01']])
  })
  it('IGQ1b · Sumied ya lleva el cobro de la empresa: no toca ninguna cuota (ni importe ni baja), lo avisa', () => {
    const r = planIgualar(E, HOY, MES, [linea('l1', P, 's1'), linea('l2', P, 's2')], enBase,
      [susc('s1', 'c1', 1272), susc('s2', 'c1', 1060, { estado: 'cancelled' })], atado, new Set(), fiscal(), true)
    expect(r.cambios).toEqual([])
    expect(r.pendientes.map((p) => [p.porque_codigo, p.datos.linea, p.datos.que])).toEqual([['cobra_sumied_distinto', 'l1', 'importe'], ['cobra_sumied_distinto', 'l2', 'baja']])
    expect(r.pendientes[0].porque).toBe('«Gestoría mensual»: GoCardless cobra 12,72 € y Sumied cobra otra cifra. Sumied ya lleva el cobro de esta empresa y no cambia una cuota aprobada: revísala.')
  })
  it('IGQ1b · Sumied ya lleva el cobro y todo cuadra: ni cambios ni avisos', () => {
    expect(planIgualar(E, HOY, MES, [linea('l1', P, 's1')], enBase, [susc('s1', 'c1', 1060)], atado, new Set(), fiscal(), true)).toEqual({ cambios: [], pendientes: [] })
  })
  it('empresa con precios con IVA (la sociedad): como siempre, pone el de GoCardless', () => {
    const r = planIgualar(E, HOY, MES, [linea('l1', P, 's1')], enBase, [susc('s1', 'c1', 1210)], atado, new Set(), fiscal({ preciosConIva: true }))
    expect(r.cambios.map((c) => [c.que, c.importePropioCent])).toEqual([['importe', 1210]])
  })
})
