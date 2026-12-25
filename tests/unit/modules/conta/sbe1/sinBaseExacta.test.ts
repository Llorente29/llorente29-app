// tests/unit/modules/conta/sbe1/sinBaseExacta.test.ts
//
// SBE1 (25/12) · Un cobro de GoCardless de QBO que no sale con ninguna base de céntimos al 21 % (72,40 €) se factura como lo calcula
// Cegid: 1 × 59,8347 → base 59,83 + IVA 12,57 = 72,40. Lo cobrado no cambia nunca, y ninguna línea que ya cuadraba cambia.
// Clientes y textos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { armarRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { loteAEmitir } from '@/modules/conta/gestoria/r23/emitir'
import { baseConRetencion, baseDelCobro, cifrasDelCobro, conceptoDeCodigo, cuerpoIncidencia, planMandar, TABLA_AUTONOMA, TABLA_QBO,
  type CobroParaMandar } from '../../../../../supabase/functions/_shared/cegidMandar'
import { cifrasDeLineas, lineaSinBaseExacta, precioQueCuadra } from '../../../../../supabase/functions/_shared/factura/partirCobro'
import { apuntesGc, type Apunte } from '../../../../../supabase/functions/_shared/f3/apuntar'
import { precioQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const MES = '2027-01'
const gc = (x: Partial<CobroParaMandar> & { gcId: string; importe: number }): CobroParaMandar => ({ estado: 'confirmed', fecha: '2027-01-04', concepto: 'GESTORIA MENSUAL',
  suscripcionId: 'SB1', descripcion: null, elegido: null, partyId: 'p1', nombre: 'Cliente Inventado', codigoCegid: 9275, ...x })
const apuntar = (cs: CobroParaMandar[], tabla = TABLA_QBO) => apuntesGc(MES, cs, tabla, new Map(), new Map())
/** Lo apuntado, como lo lee la revisión (leer.ts), y su factura. */
const revisar = (as: Apunte[], suplidos: unknown[] = [], mas: LineaMandada[] = [], correcciones: unknown[] = []) => armarRevision({ mes: MES, serie: '1', clientes: [{ codigo: 9275, nombre: 'Cliente Inventado', nif: '00000000T' }], anteriores: [], suplidos: suplidos as never, correcciones: correcciones as never,
  conceptos: [{ codigo: '00001', descripcion: 'GESTORIA MENSUAL', porIva: 21, conRetencion: false }, { codigo: '0008', descripcion: 'GESTION LABORAL', porIva: 21, conRetencion: false }],
  mandado: as.filter((a) => a.entra).flatMap((a) => a.lineas.map((l): LineaMandada => ({ gcCobroId: l.clave, cliente: a.cliente!, serie: l.serie, estado: 'mandada', origen: null, fecha: '2027-01-04',
    concepto: l.concepto, texto: l.texto, base: l.baseCent / 100, total: l.totalCent / 100, ...(l.precio != null ? { cantidad: l.cantidad, precio: l.precio, retencionCent: l.retencionCent } : {}) }))).concat(mas) })
const linea = (x: Partial<LineaMandada>): LineaMandada => ({ gcCobroId: 'x', cliente: 9275, serie: '1', estado: 'mandada', origen: null, fecha: '2027-01-10', concepto: '00001', texto: 'GESTORIA MENSUAL', base: 0, total: 0, ...x })
const corrige = (clave: string, tipo: string, datos: unknown) => ({ serie: '1', cliente: 9275, clave, tipo, datos, quien: null, at: '2027-01-05T00:00:00Z', deshechoAt: null })
/** Lo que comprueba conta_qbo_emitir con una línea de 4 decimales: base = la suma sin redondear, redondeada; IVA = su 21 %. El total, si cumple. */
const comoLaBase = (f: ReturnType<typeof loteAEmitir>['facturas'][number]) => {
  const exacta = f.lineas.reduce((t, l) => t + BigInt(Math.round((l.precio ?? l.base_cent / 100) * 10_000)), 0n)
  const base = f.lineas.reduce((t, l) => t + l.base_cent, 0), iva = f.lineas.reduce((t, l) => t + l.iva_cent, 0)
  expect([Number((exacta + 50n) / 100n), Number((exacta * 21n + 5_000n) / 10_000n)]).toEqual([base, iva])
  return base + iva
}

describe('SBE1 · la cuenta', () => {
  it('72,40 € = 1 × 59,8347: 59,83 + 12,57; y los dos que ya facturó Sumied así (100,00 y 86,80), con su mismo precio', () => {
    expect(baseDelCobro(7240)).toBeNull()
    expect(lineaSinBaseExacta(7240)).toEqual({ precio: 59.8347, baseCent: 5983, ivaCent: 1257 })
    expect(lineaSinBaseExacta(10000)).toEqual({ precio: 82.6446, baseCent: 8264, ivaCent: 1736 })
    expect(lineaSinBaseExacta(8680)).toEqual({ precio: 71.7355, baseCent: 7174, ivaCent: 1506 })
  })
  it('de 0,02 € a 3.000 €: lo que tenía base sale idéntico; lo que no, da lo cobrado al céntimo con la misma cuenta que «Repartir»', () => {
    const c = conceptoDeCodigo('00001', TABLA_QBO)!
    const malos: number[] = []
    let sin = 0
    for (let t = 2; t <= 300_000; t++) {
      const r = cifrasDelCobro(t, c, TABLA_QBO), b = baseDelCobro(t)
      if (b !== null) { if (!r.ok || 'precio' in r || r.baseCent !== b || r.ivaCent !== t - b) malos.push(t); continue }
      sin++
      if (!r.ok || !('precio' in r)) { malos.push(t); continue }
      const k = cifrasDeLineas([{ concepto: '00001', texto: null, cantidad: 1, precio: r.precio, retencion: false }], false)
      if (!k.ok || k.totalCent !== t || k.baseCent !== r.baseCent || k.ivaCent !== r.ivaCent || r.baseCent + r.ivaCent !== t) malos.push(t)
    }
    expect(malos).toEqual([])
    expect(sin).toBeGreaterThan(50_000)
  }, 30_000)
  it('la autónoma (retención) y Contasimple (serie 3), como estaban', () => {
    const a = conceptoDeCodigo('00026', TABLA_AUTONOMA)!, v = conceptoDeCodigo('0023', TABLA_AUTONOMA)!, s = conceptoDeCodigo('0016', TABLA_QBO)!
    for (const t of [7240, 6360, 1000, 1210]) {
      expect(cifrasDelCobro(t, a, TABLA_AUTONOMA)).toEqual(baseConRetencion(t, a))
      expect(cifrasDelCobro(t, v, TABLA_AUTONOMA)).toEqual(baseConRetencion(t, v))
    }
    expect(cifrasDelCobro(7240, s, TABLA_QBO).ok).toBe(false)
  })
})

describe('SBE1 · del cobro a la factura', () => {
  it('72,40 €: apunte, revisión, PDF y emisión dan 59,83 + 12,57 = 72,40, y a Cegid iría 59,8347', () => {
    const as = apuntar([gc({ gcId: 'PM1', importe: 72.4 })])
    expect(as[0]).toMatchObject({ entra: true, motivo: null, totalCent: 7240 })
    expect(as[0].lineas[0]).toMatchObject({ baseCent: 5983, totalCent: 7240, cantidad: 1, precio: 59.8347, retencionCent: 0 })
    const r = revisar(as)
    expect(r.noCuadran).toEqual([])
    const f = r.facturas[0]
    expect([f.baseCent, f.ivaCent, f.totalCent]).toEqual([5983, 1257, 7240])
    const fila = f.filas[0].fila
    expect(fila).toMatchObject({ tipo: 'linea', cantidad: 1, importeCent: 5983 })
    if (fila.tipo === 'linea') expect(precioQbo(fila.precioCent)).toBe('59,8347 €')
    const e = loteAEmitir(r.facturas)
    expect(e.fuera).toEqual([])
    expect(e.facturas[0]).toMatchObject({ total_cent: 7240, lineas: [{ base_cent: 5983, iva_cent: 1257, cantidad: 1, precio: 59.8347 }] })
    const l = planMandar(MES, [gc({ gcId: 'PM1', importe: 72.4 })], new Set()).vueltas['1'].listos[0].lineas[0]
    expect(cuerpoIncidencia(9275, l, MES)).toMatchObject({ importe: 59.8347, unidades: 1, total: 59.83 })
  })
  it('una de gestión laboral (24,00 €) con otras del cliente: el trabajador lleva su precio y la factura da lo cobrado', () => {
    const r = revisar(apuntar([gc({ gcId: 'PM1', importe: 121 }), gc({ gcId: 'PM2', importe: 24.2, concepto: 'GESTION LABORAL ANA PRUEBA EJEMPLO' }),
      gc({ gcId: 'PM3', importe: 24, concepto: 'GESTION LABORAL LUIS PRUEBA EJEMPLO' })]))
    expect(r.noCuadran).toEqual([])
    const e = loteAEmitir(r.facturas)
    expect(e.fuera).toEqual([])
    expect(e.facturas[0].total_cent).toBe(16920)
    expect(e.facturas[0].lineas.map((l) => [l.base_cent, l.iva_cent, l.precio])).toEqual([[10000, 2100, undefined], [2000, 420, undefined], [1983, 417, 19.8347]])
  })
  it('con otros cobros del cliente (de otro día o del banco), sale todo junto y da lo cobrado: solo se ajusta el precio de esa línea', () => {
    // 59,8347 + 41,32 daría 122,39: con 59,8351 da 101,16 + 21,24 = 122,40.
    expect(precioQueCuadra(59.8347, [413_200_000n], 12240)).toBe(59.8351)
    for (const [importes, total] of [[[72.4, 50], 12240], [[72.4, 72.4, 36.3], 18110], [[72.4, 50, 40], 16240]] as const) {
      const r = revisar(apuntar(importes.map((importe, i) => gc({ gcId: `PM${i}`, importe }))))
      expect([r.noCuadran, r.totalCent, r.facturas[0].totalCent]).toEqual([[], total, total])
      const e = loteAEmitir(r.facturas)
      expect(e.fuera).toEqual([])
      expect(comoLaBase(e.facturas[0])).toBe(total)
    }
    const banco = linea({ gcCobroId: 'mov:1', origen: 'mov:1', base: 41.32, total: 50 })
    const r = revisar(apuntar([gc({ gcId: 'PM1', importe: 72.4 })]), [], [banco])
    expect(r.noCuadran).toEqual([])
    expect(loteAEmitir(r.facturas).facturas[0].lineas.find((l) => l.precio == null)).toMatchObject({ base_cent: 4132, iva_cent: 868 })
  })
  it('«No se factura» en uno de los otros no descuadra lo que queda', () => {
    const cs = [gc({ gcId: 'PM1', importe: 72.4 }), gc({ gcId: 'PM2', importe: 50 }), gc({ gcId: 'PM3', importe: 40 })]
    const r = revisar(apuntar(cs), [], [], [corrige('PM3', 'no_se_factura', { motivo: 'no_es_cliente', frase: 'Prueba' })])
    expect(r.noCuadran).toEqual([])
    expect(comoLaBase(loteAEmitir(r.facturas).facturas[0])).toBe(12240)
  })
  it('laboral repartida en dos trabajadores: el último lleva los decimales', () => {
    const cs = [gc({ gcId: 'PM1', importe: 72.4, concepto: 'GESTION LABORAL ANA PRUEBA EJEMPLO' }), gc({ gcId: 'PM2', importe: 36.3 })]
    const r = revisar(apuntar(cs), [], [], [corrige('PM1', 'servicio', { trabajadores: [{ nombre: 'Ana Prueba', cent: 3000 }, { nombre: 'Luis Prueba', cent: 2983 }] })])
    expect(r.noCuadran).toEqual([])
    const f = loteAEmitir(r.facturas).facturas[0]
    expect(comoLaBase(f)).toBe(10870)
    expect(f.lineas.map((l) => l.precio)).toEqual([undefined, undefined, 29.8347])
  })
  it('una laboral partida del banco (A09) sale como siempre: con su base de céntimos', () => {
    const r = revisar([], [], [linea({ gcCobroId: 'mov:1:l1', origen: 'mov:1', concepto: '0008', texto: 'GESTION LABORAL ANA PRUEBA EJEMPLO', base: 10.12, total: 12.25, cantidad: 1, precio: 10.1238, retencionCent: 0 }),
      linea({ gcCobroId: 'mov:2', origen: 'mov:2', base: 41.32, total: 50 })])
    const f = loteAEmitir(r.facturas).facturas[0]
    expect([f.total_cent, f.lineas.map((l) => [l.base_cent, l.precio])]).toEqual([6225, [[4132, undefined], [1012, undefined]]])
  })
  it('importes grandes con medio céntimo en el precio (2.478,80 €: 2048,595), y varios sin base juntos, también salen', () => {
    for (const importes of [[2478.8], [2478.8, 121], [79.2, 150.3, 157.1], [79.2, 150.3, 157.1, 121]]) {
      const r = revisar(apuntar(importes.map((importe, i) => gc({ gcId: `PM${i}`, importe }))))
      expect(r.noCuadran).toEqual([])
      expect(comoLaBase(loteAEmitir(r.facturas).facturas[0])).toBe(Math.round(importes.reduce((t, x) => t + x * 100, 0)))
    }
  })
  it('si ni ajustando su precio diera lo cobrado, sale aparte, dicho, y lo demás se factura como hoy', () => {
    const otras = [linea({ gcCobroId: 'mov:1:l1', origen: 'mov:1', base: 20.84, total: 25.22, cantidad: 2, precio: 10.4195, retencionCent: 0 }), linea({ gcCobroId: 'PM2', base: 78.35, total: 94.8 })]
    const r = revisar(apuntar([gc({ gcId: 'PM1', importe: 126.1 })]), [], otras)
    expect(r.noCuadran).toEqual([expect.objectContaining({ mandadoCent: 12610, porque: expect.stringContaining('sale sin este cobro') })])
    expect(r.totalCent).toBe(24612)
    expect(loteAEmitir(r.facturas)).toEqual(loteAEmitir(revisar([], [], otras).facturas))
    // Y se dice en «Fuera de esta emisión» y en el parte de la emisión sola.
    expect(loteAEmitir(r.facturas, r.noCuadran).fuera).toEqual([expect.objectContaining({ cliente: 9275, total_cent: 12610 })])
    // Aunque el total diera lo cobrado: si las bases no suman (42,98 + 27,24 y sin redondear 70,21), la base no lo emitiría.
    const b = revisar(apuntar([gc({ gcId: 'PM1', importe: 52 })]), [], [linea({ gcCobroId: 'mov:1:l1', origen: 'mov:1', base: 27.24, total: 32.96, cantidad: 1, precio: 27.2376, retencionCent: 0 })])
    expect(b.noCuadran.map((x) => x.mandadoCent).concat(b.facturas.map((f) => f.totalCent)).reduce((t, x) => t + x, 0)).toBe(8496)
    expect(loteAEmitir(b.facturas).facturas).toHaveLength(1)
  })
  it('con un suplido marcado, el resto lleva su propia base', () => {
    const as = apuntar([gc({ gcId: 'PM1', importe: 72.4 })])
    const f = revisar(as, [{ serie: '1', cliente: 9275, clave: 'PM1', cent: 1190, frase: 'Notaría', quien: null, at: null }])
    const b = f.facturas[0]
    expect(b.suplidos).toHaveLength(1)
    expect([b.baseCent, b.ivaCent, b.totalCent]).toEqual([5000, 1050, 7240])
    expect(loteAEmitir(f.facturas).facturas[0].lineas.every((l) => l.precio == null)).toBe(true)
    expect(f.noCuadran).toEqual([])
  })
})
