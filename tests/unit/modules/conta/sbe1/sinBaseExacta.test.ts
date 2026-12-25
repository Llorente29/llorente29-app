// tests/unit/modules/conta/sbe1/sinBaseExacta.test.ts
//
// SBE1 (25/12) · Un cobro de GoCardless de QBO que no sale con ninguna base de céntimos al 21 % (72,40 €) se factura como lo calcula
// Cegid: 1 × 59,8347 → base 59,83 + IVA 12,57 = 72,40. Lo cobrado no cambia nunca, y ninguna línea que ya cuadraba cambia.
// Clientes y textos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { armarRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { loteAEmitir } from '@/modules/conta/gestoria/r23/emitir'
import { baseConRetencion, baseDelCobro, cifrasDelCobro, conceptoDeCodigo, cuerpoIncidencia, FRASE_JUNTAS_NO, planMandar, TABLA_AUTONOMA, TABLA_QBO,
  type CobroParaMandar } from '../../../../../supabase/functions/_shared/cegidMandar'
import { cifrasDeLineas, lineaSinBaseExacta } from '../../../../../supabase/functions/_shared/factura/partirCobro'
import { apuntesGc, type Apunte } from '../../../../../supabase/functions/_shared/f3/apuntar'
import { precioQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const MES = '2027-01'
const gc = (x: Partial<CobroParaMandar> & { gcId: string; importe: number }): CobroParaMandar => ({ estado: 'confirmed', fecha: '2027-01-04', concepto: 'GESTORIA MENSUAL',
  suscripcionId: 'SB1', descripcion: null, elegido: null, partyId: 'p1', nombre: 'Cliente Inventado', codigoCegid: 9275, ...x })
const apuntar = (cs: CobroParaMandar[], tabla = TABLA_QBO) => apuntesGc(MES, cs, tabla, new Map(), new Map())
/** Lo apuntado, como lo lee la revisión (leer.ts), y su factura. */
const revisar = (as: Apunte[], suplidos: unknown[] = []) => armarRevision({ mes: MES, serie: '1', clientes: [{ codigo: 9275, nombre: 'Cliente Inventado', nif: '00000000T' }], anteriores: [], suplidos: suplidos as never,
  conceptos: [{ codigo: '00001', descripcion: 'GESTORIA MENSUAL', porIva: 21, conRetencion: false }, { codigo: '0008', descripcion: 'GESTION LABORAL', porIva: 21, conRetencion: false }],
  mandado: as.filter((a) => a.entra).flatMap((a) => a.lineas.map((l): LineaMandada => ({ gcCobroId: l.clave, cliente: a.cliente!, serie: l.serie, estado: 'mandada', origen: null, fecha: '2027-01-04',
    concepto: l.concepto, texto: l.texto, base: l.baseCent / 100, total: l.totalCent / 100, ...(l.precio != null ? { cantidad: l.cantidad, precio: l.precio, retencionCent: l.retencionCent } : {}) }))) })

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
  it('si con otro cobro del cliente no diera lo cobrado, sale solo el que cuadra, igual que hoy', () => {
    const cs = [gc({ gcId: 'PM1', importe: 72.4 }), gc({ gcId: 'PM2', importe: 72.4 }), gc({ gcId: 'PM3', importe: 36.3 })]
    const as = apuntar(cs)
    expect(as.map((a) => [a.clave, a.entra, a.motivo])).toEqual([['PM1', false, FRASE_JUNTAS_NO], ['PM2', false, FRASE_JUNTAS_NO], ['PM3', true, null]])
    expect(as[2].lineas[0]).toMatchObject({ baseCent: 3000, totalCent: 3630, precio: null, cantidad: null })
    const p = planMandar(MES, cs, new Set())
    expect(p.vueltas['1'].cent).toBe(3630)
    expect(p.vueltas['1'].cent + p.noSalen.reduce((t, n) => t + n.totalCent, 0)).toBe(18110)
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
