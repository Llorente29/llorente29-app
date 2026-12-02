// tests/unit/modules/conta/a01/conceptosYRetencion.test.ts
//
// A01 · «Facturar el mes» para la autónoma (persona física, con retención), decisiones de Julio del 01/12:
//   · 1 · sus conceptos (los de su Cegid), no los de QBO: gestoría → 00026, laboral → 0002, vigilancia → 0023,
//     Contasimple → 0012 en la SERIE 3, la asesoría de Rodripoint → 0032, recargo → 0013, renta/fiscalización → 0017;
//   · 2 · la retención por lo cobrado, línea a línea: × 1,06 exacto → con retención; × 1,21 exacto → sin; ninguno o los
//     dos → pendiente de revisar, con su motivo;
//   · y QBO, igual al céntimo: con su tabla de siempre, el plan no cambia.
// La población de noviembre: los importes cobrados de verdad por GoCardless (87 cobros, 5.471,80 €; medidos el 01/12 con
// SELECT en producción), con nombres y códigos inventados (T11).

import { describe, expect, it } from 'vitest'
import {
  baseConRetencion, conceptoAprobado, conceptoDeCodigo, cuerpoIncidencia, EMPRESA_AUTONOMA, planMandar, proponerConcepto, retencionDeLinea,
  retencionDistinta, retencionesDe2026, TABLA_AUTONOMA, TABLA_QBO, tablaDeEmpresa, type CobroParaMandar,
} from '../../../../../supabase/functions/_shared/cegidMandar'
import { armarCasos, conceptosParaElegir } from '../../../../../src/modules/conta/gestoria/r21/armar'

const cobro = (o: Partial<CobroParaMandar> & { gcId: string }): CobroParaMandar => ({
  estado: 'paid_out', fecha: '2026-11-05', importe: 63.6, concepto: 'GESTORIA MENSUAL', partyId: 'p1', nombre: 'Cliente Uno', codigoCegid: 101, ...o,
})

describe('A01 · la retención por lo cobrado (decisión 2)', () => {
  const con = { retencion: 'segun_cobro' as const }
  it('21,20 € → base 20 con retención (20 + 4,20 − 3,00)', () => {
    expect(baseConRetencion(2120, con)).toEqual({ ok: true, baseCent: 2000, ivaCent: 420, retencionCent: 300 })
  })
  it('24,20 € → base 20 sin retención', () => {
    expect(baseConRetencion(2420, con)).toEqual({ ok: true, baseCent: 2000, ivaCent: 420, retencionCent: 0 })
  })
  it('508,80 € → base 480 con retención (480 + 100,80 − 72,00, como su factura de Cegid)', () => {
    expect(baseConRetencion(50880, con)).toEqual({ ok: true, baseCent: 48000, ivaCent: 10080, retencionCent: 7200 })
  })
  it('un importe que no da ninguna base exacta → pendiente, con su motivo', () => {
    const r = baseConRetencion(2000, con)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toMatch(/no da una base exacta ni con la retención del 15 % ni sin ella/)
  })
  it('un importe que da base exacta con y sin retención (múltiplo de 128,26 €) → pendiente: no se adivina', () => {
    const r = baseConRetencion(12826, con)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.motivo).toMatch(/con la retención del 15 % y también sin ella/)
  })
  it('lo que nunca lleva retención (Contasimple, vigilancia) va al 21 % como siempre, aunque × 1,06 diera exacto', () => {
    expect(baseConRetencion(1210, { retencion: 'no' })).toEqual({ ok: true, baseCent: 1000, ivaCent: 210, retencionCent: 0 })
    expect(baseConRetencion(2120, { retencion: 'no' })).toEqual({ ok: true, baseCent: 1752, ivaCent: 368, retencionCent: 0 })
  })
  it('de una línea ya mandada, la retención sale de su base y su total; en QBO, 0', () => {
    expect(retencionDeLinea(2000, 2120)).toBe(300)
    expect(retencionDeLinea(2000, 2420)).toBe(0)
    expect(retencionDeLinea(5000, 6050)).toBe(0)
  })
  it('base + IVA − retención = lo cobrado, al céntimo, en todos los importes de 0,01 € a 2.000 € que dan base', () => {
    for (let t = 1; t <= 200000; t++) {
      const r = baseConRetencion(t, con)
      if (r.ok) expect(r.baseCent + r.ivaCent - r.retencionCent).toBe(t)
    }
  })
})

describe('A01 · los conceptos de cada empresa (decisión 1)', () => {
  it('la autónoma tiene su tabla; QBO (y cualquier otra), la de siempre', () => {
    expect(tablaDeEmpresa(EMPRESA_AUTONOMA)).toBe(TABLA_AUTONOMA)
    expect(tablaDeEmpresa('58e574ec-012a-4483-9f5b-3501cc023ba4')).toBe(TABLA_QBO)
    expect(tablaDeEmpresa(null)).toBe(TABLA_QBO)
  })
  it('sus nombres de GoCardless van a sus conceptos de Cegid', () => {
    const c = (n: string) => conceptoAprobado(n, TABLA_AUTONOMA)
    for (const n of ['GESTORIA MENSUAL', 'SERVICIOS MENSUALES', 'SERVICIOS GESTORIA', 'SERVICIO DE GESTORIA', 'GESTION FISCAL CONTABLE', 'SERVICIOS DE FACTURACION MENSUAL', 'GESTORIA MENSUAL EMPRESA UNO SL']) {
      expect(c(n)).toMatchObject({ codigo: '00026', serie: '1', retencion: 'segun_cobro' })
    }
    expect(c('GESTION LABORAL TRABAJADOR UNO')).toMatchObject({ codigo: '0002', serie: '1', retencion: 'segun_cobro' })
    expect(c('VIGILANCIA DE NOTIFICACIONES')).toMatchObject({ codigo: '0023', serie: '1', retencion: 'no' })
    expect(c('GESTION SOFTWARE CONTASIMPLE')).toMatchObject({ codigo: '0012', serie: '3', retencion: 'no' })
    expect(c('GESTORIA MENSUAL RODRIPOINT SL "OTRO NOMBRE"')).toMatchObject({ codigo: '0032', serie: '1' })
    expect(c('GESTION LABORAL RODRIPOINT SL (4 EMPLEADOS)')).toMatchObject({ codigo: '0002' })
  })
  it('los códigos chocan con los de QBO y no se confunden: en la autónoma el 0018 y el 0021 no son de su tabla', () => {
    expect(conceptoDeCodigo('0018', TABLA_QBO)?.nombre).toBe('Recargo por cobro devuelto')
    expect(conceptoDeCodigo('0018', TABLA_AUTONOMA)?.nombre).toBe('Concepto 0018')
    expect(conceptoDeCodigo('0013', TABLA_AUTONOMA)).toMatchObject({ nombre: 'Recargo por cobro devuelto', serie: '1' })
    expect(conceptoDeCodigo('0012', TABLA_AUTONOMA)?.serie).toBe('3')
    expect(conceptoDeCodigo('0012', TABLA_QBO)?.serie).toBe('1')
  })
  it('la propuesta para un cobro suelto: «Fiscalización IRPF 2025» → 0017; lo que no reconoce, ninguna (no el 0039 de QBO)', () => {
    expect(proponerConcepto('FISCALIZACION IRPF 2025 CLIENTE UNO', TABLA_AUTONOMA)?.codigo).toBe('0017')
    expect(proponerConcepto('RECARGO COBRO DEVUELTO', TABLA_AUTONOMA)?.codigo).toBe('0013')
    expect(proponerConcepto('ALGO RARO', TABLA_AUTONOMA)).toBeNull()
    expect(proponerConcepto('ALGO RARO').codigo).toBe('0039')
  })
  it('«Otro concepto» ofrece los de la empresa que se factura, con la serie de su tabla', () => {
    const l = conceptosParaElegir([{ codigo: '0012', descripcion: 'CONTASIMPLE' }, { codigo: '0018', descripcion: 'IMPUESTO A SOCIEDADES (M200)' }], [], TABLA_AUTONOMA)
    expect(l.find((x) => x.codigo === '0012')).toMatchObject({ serie: '3', nombre: 'CONTASIMPLE' })
    expect(l.find((x) => x.codigo === '0018')).toMatchObject({ serie: '1', nombre: 'IMPUESTO A SOCIEDADES (M200)' })
  })
  it('un cobro sin concepto y sin propuesta se elige con «Otro concepto» (no se queda sin botón)', () => {
    const plan = planMandar('2026-11', [cobro({ gcId: 'S1', concepto: null, suscripcionId: null, descripcion: 'ALGO RARO', importe: 12.1 })], new Set(), new Set(), TABLA_AUTONOMA)
    const casos = armarCasos({ mes: '2026-11', plan, cobrosGc: [], sinCodigo: [], sinNif: [], clientesCegid: [], planesBanco: [], facturasCegid: [], tabla: TABLA_AUTONOMA })
    expect(casos).toHaveLength(1)
    expect(casos[0].acciones.map((a) => a.texto)).toEqual(['Otro concepto', 'Dejar para después'])
  })
})

// Noviembre de la autónoma: concepto de GoCardless e importe de cada cobro cobrado (paid_out o confirmed), y cuántos.
const NOVIEMBRE: [string | null, number, number][] = [
  [null, 60.5, 1], ['GESTION FISCAL CONTABLE', 106, 1],
  ['GESTION LABORAL', 21.2, 14], ['GESTION LABORAL', 12.1, 8], ['GESTION LABORAL', 24.2, 5], ['GESTION LABORAL RODRIPOINT SL (4 EMPLEADOS)', 96.8, 1],
  ['GESTION SOFTWARE CONTASIMPLE', 36.3, 1],
  ['GESTORIA MENSUAL', 53, 2], ['GESTORIA MENSUAL', 63.6, 17], ['GESTORIA MENSUAL', 74.2, 10], ['GESTORIA MENSUAL', 84.8, 1], ['GESTORIA MENSUAL', 137.8, 1],
  ['GESTORIA MENSUAL EMPRESA UNO SL', 127.2, 2], ['GESTORIA MENSUAL EMPRESA DOS SL', 106, 1], ['GESTORIA MENSUAL EMPRESA TRES SL', 190.8, 1],
  ['GESTORIA MENSUAL RODRIPOINT SL', 508.8, 1],
  ['SERVICIO DE GESTORIA', 53, 1], ['SERVICIO DE GESTORIA', 74.2, 1], ['SERVICIOS DE FACTURACION MENSUAL', 242, 1],
  ['SERVICIOS GESTORIA', 53, 2], ['SERVICIOS GESTORIA', 74.2, 2], ['SERVICIOS GESTORIA', 127.2, 1],
  ['SERVICIOS MENSUALES', 53, 5], ['SERVICIOS MENSUALES', 74.2, 2], ['SERVICIOS MENSUALES', 233.2, 1],
  ['VIGILANCIA DE NOTIFICACIONES', 12.1, 4],
]

describe('A01 · noviembre de la autónoma, con sus importes de verdad', () => {
  let n = 0
  const cobros = NOVIEMBRE.flatMap(([concepto, importe, veces]) => Array.from({ length: veces }, () => {
    n += 1
    return cobro({ gcId: `NOV${n}`, concepto, importe, suscripcionId: concepto ? `SUS${n}` : null, descripcion: concepto ? null : 'FISCALIZACION IRPF 2025 CLIENTE UNO',
      elegido: concepto ? null : '0017', partyId: `p${n}`, codigoCegid: 1000 + n })
  }))
  const plan = planMandar('2026-11', cobros, new Set(), new Set(), TABLA_AUTONOMA)
  const lineas = [...plan.vueltas['1'].listos, ...plan.vueltas['3'].listos].flatMap((k) => k.lineas)
  it('son los 87 cobros y 5.471,80 €, y salen todos: ninguno dudoso', () => {
    expect(cobros).toHaveLength(87)
    expect(cobros.reduce((t, c) => t + Math.round(c.importe * 100), 0)).toBe(547180)
    expect(plan.noSalen).toEqual([])
    expect(lineas).toHaveLength(87)
  })
  it('base 5.080,00 + IVA 1.066,80 − retención 675,00 = 5.471,80 €, al céntimo', () => {
    const base = lineas.reduce((t, l) => t + l.baseCent, 0), total = lineas.reduce((t, l) => t + l.totalCent, 0)
    const ret = lineas.reduce((t, l) => t + (l.retencionCent ?? 0), 0)
    expect(base).toBe(508000)
    expect(ret).toBe(67500)
    expect(total - base + ret).toBe(106680)
    expect(total).toBe(547180)
  })
  it('Contasimple va en la serie 3; lo demás, en la 1', () => {
    expect(plan.vueltas['3'].lineas).toBe(1)
    expect(plan.vueltas['3'].listos[0].lineas[0].concepto.codigo).toBe('0012')
    expect(plan.vueltas['1'].lineas).toBe(86)
  })
  it('la incidencia de una línea con retención lo dice; la de una sin retención, no', () => {
    const conR = lineas.find((l) => l.totalCent === 2120)!, sinR = lineas.find((l) => l.totalCent === 2420)!
    expect(cuerpoIncidencia(1, conR, '2026-11')).toMatchObject({ importe: 20, total: 20, llevaRetencion: true, concepto: '0002' })
    expect(cuerpoIncidencia(1, sinR, '2026-11')).toMatchObject({ importe: 20, total: 20, llevaRetencion: false })
  })
})

describe('A01 · QBO no cambia ni un céntimo', () => {
  const qbo = [
    cobro({ gcId: 'Q1', concepto: 'GESTORIA MENSUAL', importe: 60.5 }), cobro({ gcId: 'Q2', concepto: 'GESTION LABORAL UNO', importe: 21.2 }),
    cobro({ gcId: 'Q3', concepto: 'CONTASIMPLE', importe: 36.3, codigoCegid: 102 }), cobro({ gcId: 'Q4', concepto: 'VIGILANCIA DE NOTIFICACIONES', importe: 12.1 }),
    cobro({ gcId: 'Q5', concepto: null, suscripcionId: null, descripcion: 'RENTA 2025', importe: 72.6 }), cobro({ gcId: 'Q6', concepto: 'GESTORIA MENSUAL', importe: 20 }),
    cobro({ gcId: 'Q7', concepto: 'OFICINA VIRTUAL MENSUAL', importe: 18.15, codigoCegid: 103 }), cobro({ gcId: 'Q8', concepto: 'RODRIPOINT GESTORIA MENSUAL', importe: 63.6 }),
  ]
  it('el plan con la tabla de siempre es el de antes (sin tabla) y ninguna línea lleva retención', () => {
    const antes = planMandar('2026-11', qbo, new Set())
    expect(planMandar('2026-11', qbo, new Set(), new Set(), tablaDeEmpresa('58e574ec-012a-4483-9f5b-3501cc023ba4'))).toEqual(antes)
    const ls = [...antes.vueltas['1'].listos, ...antes.vueltas['3'].listos].flatMap((k) => k.lineas)
    expect(ls.every((l) => l.retencionCent === undefined)).toBe(true)
    expect(ls.find((l) => l.gcId === 'Q2')).toMatchObject({ baseCent: 1752, totalCent: 2120 })
    expect(ls.find((l) => l.gcId === 'Q8')?.concepto.codigo).toBe('00001')
    expect(cuerpoIncidencia(101, ls[0], '2026-11').llevaRetencion).toBe(false)
  })
})

describe('A01 → A07 · 2026 sale como el resto de 2026, servicio a servicio (Julio, 01/12 y 02/12)', () => {
  // Las líneas: [concepto, base en euros, con retención, texto]. Una línea de solo texto (base 0) no cuenta.
  const factura = (codigo: number, fecha: number, cliente: number, lineas: [string, number, boolean, string?][]) =>
    ({ ejercicio: 2026, serie: '1', codigo, fecha, cliente, lineas: lineas.map(([c, b, r, t]) => ({ codigoConcepto: c, total: b, llevaRetencion: r, tituloConcepto: t ?? `Línea ${c}` })) })
  const antes = retencionesDe2026([
    factura(100, 20260310, 7, [['0002', 10, false, 'GESTION LABORAL TRABAJADOR UNO']]),
    factura(200, 20261016, 7, [['0002', 20, true, 'GESTION LABORAL TRABAJADOR DOS'], ['00026', 100, true], ['', 0, false, 'PAGO 16.10']]),
    factura(150, 20260601, 8, [['0002', 10, false, 'GESTION LABORAL OCHO']]),
    // Un mismo concepto para dos servicios: la asesoría con retención (220 €) y la facturación sin ella (la última).
    factura(300, 20260901, 5, [['00026', 220, true, 'SERVICIOS MENSUALES']]), factura(310, 20261001, 5, [['00026', 30, false, 'Servicio de Facturación']]),
    { ...factura(1, 20251201, 9, [['0002', 20, true]]), ejercicio: 2025 },
  ])
  it('guarda todas las líneas de 2026 de cada cliente y concepto, sin las de solo texto ni las de otro año', () => {
    expect(antes.get('7|0002')?.map((l) => [l.baseCent, l.con, l.factura])).toEqual([[1000, false, '1/100'], [2000, true, '1/200']])
    expect(antes.get('5|00026')?.length).toBe(2)
    expect(antes.has('7|')).toBe(false)
    expect(antes.has('9|0002')).toBe(false)
  })
  it('si una línea de 2026 tiene la misma base y la misma retención que da lo cobrado, no es caso (aunque la última sea otra)', () => {
    // 12,10 € = 10 € sin retención (como el trabajador UNO); 233,20 € = 220 € con retención (aunque la última del 00026 fue sin ella).
    expect(retencionDistinta(antes, 7, '0002', false, '2026-11', 1000, 'GESTION LABORAL TRABAJADOR NUEVO')).toBeNull()
    expect(retencionDistinta(antes, 5, '00026', true, '2026-11', 22000, 'SERVICIOS MENSUALES')).toBeNull()
  })
  it('con el mismo texto (el mismo trabajador) y otra retención, es caso: dice con qué factura se compara', () => {
    const r = retencionDistinta(antes, 7, '0002', false, '2026-11', 1500, 'GESTION LABORAL (TRABAJADOR DOS)')
    expect(r?.antes.factura).toBe('1/200')
    expect(r?.frase).toBe('Lo cobrado sale sin retención, y en 2026 «GESTION LABORAL TRABAJADOR DOS» se le facturó con retención (factura 1/200).')
  })
  it('sin nada que se parezca, como antes: la última línea del concepto', () => {
    expect(retencionDistinta(antes, 8, '0002', true, '2026-11', 4000, 'OTRA COSA')?.frase).toMatch(/el concepto 0002 se le facturó sin retención \(factura 1\/150\)/)
    expect(retencionDistinta(antes, 99, '0002', true, '2026-11', 4000, 'OTRA COSA')).toBeNull()
  })
  it('en 2027 no se mira (los cambios de criterio se proponen para 2027)', () => {
    expect(retencionDistinta(antes, 8, '0002', true, '2027-01', 4000, 'OTRA COSA')).toBeNull()
  })
  it('en el plan: el aviso lleva cómo sale con lo cobrado, y «Está bien así» con esa base lo deja salir', () => {
    const cobros = [
      cobro({ gcId: 'R1', concepto: 'GESTION LABORAL OCHO', importe: 21.2, codigoCegid: 8 }),
      cobro({ gcId: 'R2', concepto: 'GESTION LABORAL TRABAJADOR UNO', importe: 12.1, codigoCegid: 7 }),
      cobro({ gcId: 'R4', concepto: 'GESTION LABORAL CUATRO', importe: 21.2, codigoCegid: 99 }),
    ]
    const p = planMandar('2026-11', cobros, new Set(), new Set(), TABLA_AUTONOMA, antes)
    expect(p.noSalen.map((x) => [x.gcId, x.porque])).toEqual([['R1', 'retencion_distinta']])
    expect(p.noSalen[0].retencion).toEqual({ con: true, baseCent: 2000, ivaCent: 420, retencionCent: 300 })
    expect(p.vueltas['1'].lineas).toBe(2)
    const ok = planMandar('2026-11', cobros, new Set(), new Set(), TABLA_AUTONOMA, antes, new Map([['R1', { con: true, baseCent: 2000 }]]))
    expect(ok.noSalen).toEqual([])
    expect(ok.vueltas['1'].lineas).toBe(3)
    // Aceptado con otra base (lo cobrado cambió): vuelve el aviso.
    expect(planMandar('2026-11', cobros, new Set(), new Set(), TABLA_AUTONOMA, antes, new Map([['R1', { con: true, baseCent: 1000 }]])).noSalen.length).toBe(1)
  })
})
