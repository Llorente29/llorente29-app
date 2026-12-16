// tests/conta/f3/loCobrado.test.ts
//
// F3 · PR 1 · El paso 1 «Lo cobrado» (src/modules/conta/gestoria/f3/loCobrado.ts). Los casos salen de la forma de los datos de
// QBO de noviembre y diciembre de 2026, medidos con SELECT el 12/12 en producción (cuenta y empresa de QBO, regla 9), y aquí
// van con datos inventados y a escala (T11):
//   · noviembre: los 273 cobros de GoCardless pagados están todos en una factura emitida (20.052,74 €) → todo «Facturado»;
//   · diciembre: 291 pagados sin factura todavía (22.255,49 €), mandados a las facturas → «Listo para emitir»; los 6
//     «confirmed» ya cuentan como cobrado (como en el cuadre de hoy) y, sin decidir, van a «Falta decidir»;
//   · el banco: 27 «facturar», 7 «paga una factura que ya existe», 4 simplificadas, 1 suplido y 1 «no es un cobro».
// Y las reglas: Cobrado = Facturado + Listo + Falta decidir al céntimo; Cobrado es el de cuadreVias sin lo apartado; la suma de
// cada panel es su cifra; lo que no cuadra sale con su diferencia y bloquea emitir.
import { describe, expect, it } from 'vitest'
import { loCobrado, porQueNoEmitir, textoLeido, type EntradaLoCobrado } from '../../../src/modules/conta/gestoria/f3/loCobrado'
import { cuadreVias, type CobroBanco, type PlanCobro } from '../../../supabase/functions/_shared/cegidBanco'
import type { CobroParaMandar } from '../../../supabase/functions/_shared/cegidMandar'

// eslint-disable-next-line no-restricted-syntax -- céntimos enteros de la prueba, nunca null
const euros = (c: number) => `${(c / 100).toFixed(2).replace('.', ',')} €`
const gc = (n: number, importe: number, estado = 'paid_out', fecha = '2026-12-04'): CobroParaMandar => ({
  gcId: `PM${String(n).padStart(4, '0')}`, estado, fecha, importe, concepto: 'GESTORIA MENSUAL', partyId: `p${n}`, nombre: `Cliente Ejemplo ${n}`, codigoCegid: 100 + n })
const banco = (clave: string, importe: number, o: Partial<PlanCobro> & { tipo?: 'banco' | 'tarjeta' } = {}): PlanCobro => {
  const cobro: CobroBanco = { clave, tipo: o.tipo ?? 'banco', movementId: clave.slice(4), fecha: '2026-12-09', importe, via: o.tipo === 'tarjeta' ? 'tarjeta' : 'transferencia',
    estado: 'pendiente', texto: `TRANSFERENCIA ${clave}`, codigo: 900, recibos: [], decision: null }
  return { cobro, estado: 'listo', cliente: 900, lineas: [], porque: '', pagaFacturaCent: 0, noCobroCent: 0, suplidoRecibidoCent: 0, simplificadaCent: 0, ...o }
}
const entrada = (x: Partial<EntradaLoCobrado>): EntradaLoCobrado => ({ mes: '2026-12', gc: [], planes: [], mandadas: [], noSeFactura: new Map(), facturados: new Set(),
  porMandarGc: new Set(), serie3: new Set(), ...x })
const cuadra = (r: ReturnType<typeof loCobrado>) => [...r.filas, r.total].every((f) => f.cobradoCent === f.facturado.cent + f.listo.cent + f.falta.cent)

describe('F3 · noviembre de QBO: todo lo cobrado por GoCardless ya está facturado', () => {
  const cobros = Array.from({ length: 12 }, (_, i) => gc(i + 1, i % 3 ? 60.5 : 121, 'paid_out', '2026-11-04'))
  const e = entrada({ mes: '2026-11', gc: cobros, mandadas: cobros.map((c) => ({ clave: c.gcId, cliente: c.codigoCegid!, totalCent: Math.round(c.importe * 100) })),
    facturados: new Set(cobros.map((c) => c.gcId)) })
  const r = loCobrado(e)
  it('una fila (GoCardless), todo en «Facturado», cuadra', () => {
    expect(r.filas.map((f) => f.via)).toEqual(['GoCardless'])
    expect(r.total.cobradoCent).toBe(12 * 6050 + 4 * 6050)
    expect(r.total.facturado.cent).toBe(r.total.cobradoCent)
    expect(r.total.listo.cent).toBe(0)
    expect(r.total.falta.cent).toBe(0)
    expect(r.cuadra).toBe(true)
    expect(porQueNoEmitir(r, euros)).toBeNull()
  })
  it('Cobrado es el de cuadreVias, al céntimo', () => {
    expect(r.total.cobradoCent).toBe(cuadreVias(e.mes, e.gc, e.planes, e.mandadas).total.cobradoCent)
  })
})

describe('F3 · diciembre de QBO: mandado y sin factura todavía', () => {
  const pagados = Array.from({ length: 9 }, (_, i) => gc(i + 1, 76.48))
  const confirmados = [gc(50, 80.67, 'confirmed')]
  const devuelto = gc(60, 42.35, 'charged_back')
  const porMandar = gc(70, 121)
  const sinDecidir = gc(80, 30.25)
  const repartido = gc(90, 200)
  const todos = [...pagados, ...confirmados, devuelto, porMandar, sinDecidir, repartido]
  const mandadas = [...pagados.map((c) => ({ clave: c.gcId, cliente: c.codigoCegid!, totalCent: 7648 })),
    { clave: repartido.gcId, cliente: 190, totalCent: 12000 }, { clave: `${repartido.gcId}:reparto`, cliente: 191, totalCent: 8000 }]
  const r = loCobrado(entrada({ gc: todos, mandadas, facturados: new Set([pagados[0].gcId]), porMandarGc: new Set([porMandar.gcId]) }))
  const f = r.filas[0]
  it('lo confirmado es cobrado y lo devuelto no (como el cuadre de hoy)', () => {
    expect(f.cobradoCent).toBe(9 * 7648 + 8067 + 12100 + 3025 + 20000)
  })
  it('uno ya facturado, el resto listo (mandado o por añadir), uno por decidir', () => {
    expect(f.facturado.cent).toBe(7648)
    expect(f.listo.cent).toBe(8 * 7648 + 12100 + 20000)
    expect(f.falta.cent).toBe(8067 + 3025)
    expect(f.falta.cobros.map((x) => x.clave)).toEqual([confirmados[0].gcId, sinDecidir.gcId])
    expect(cuadra(r)).toBe(true)
  })
  it('un cobro repartido entre dos clientes cuenta como un cobro, con sus dos partes en el panel', () => {
    expect(f.listo.cobros.filter((x) => x.clave.startsWith(repartido.gcId)).map((x) => x.cent)).toEqual([12000, 8000])
    expect(f.cobros).toBe(9 + 1 + 1 + 1 + 1)
  })
  it('la suma de cada panel es su cifra', () => {
    for (const col of ['facturado', 'listo', 'falta'] as const) expect(f[col].cobros.reduce((s, x) => s + x.cent, 0)).toBe(f[col].cent)
  })
})

describe('F3 · el banco y el datáfono, con las decisiones de QBO', () => {
  const planes = [
    banco('mov:a1', 242),
    banco('mov:a2', 145.2, { estado: 'paga_factura', pagaFacturaCent: 14520, cobro: { ...banco('mov:a2', 145.2).cobro, decision: { decision: 'paga_factura', concepto: null, cliente: 900, texto: null, quien: null, at: null, factura: '2026/1/0362' } as never } }),
    banco('mov:a3', 1500, { estado: 'no_es_cobro', noCobroCent: 150000, cliente: null }),
    banco('mov:a4', 300, { estado: 'suplido_recibido', suplidoRecibidoCent: 30000 }),
    banco('mov:a5', 36.3, { estado: 'para_julio' }),
    banco('tpv:b1', 51.6, { tipo: 'tarjeta', estado: 'simplificada', simplificadaCent: 5160 }),
  ]
  const mandadas = [{ clave: 'mov:a1', cliente: 900, totalCent: 24200 }]
  const e = entrada({ planes, mandadas, facturados: new Set(['mov:a1']) })
  const r = loCobrado(e)
  const tr = r.filas.find((f) => f.via === 'Transferencia')!
  const tj = r.filas.find((f) => f.via === 'Tarjeta')!
  it('«No es un cobro» y el suplido no cuentan en Cobrado: van a «Apartado»', () => {
    expect(tr.cobradoCent).toBe(24200 + 14520 + 3630)
    expect(r.apartado.map((a) => [a.clave, a.porque, a.cent])).toEqual([['mov:a3', 'no_es_cliente', 150000], ['mov:a4', 'suplido', 30000]])
    expect(r.apartado.find((a) => a.clave === 'mov:a4')!.deshacer).toEqual({ que: 'suplido_banco', clave: 'mov:a4' })
  })
  it('lo que paga una factura de antes es «Facturado» con su ↩; lo emitido también', () => {
    expect(tr.facturado.cent).toBe(24200 + 14520)
    expect(tr.deAntes).toBe(1)
    expect(tr.facturado.cobros.find((x) => x.deAntes)!.deAntes).toBe('2026/1/0362')
  })
  it('sin decidir → «Falta decidir»; la simplificada → «Listo para emitir»', () => {
    expect(tr.falta.cent).toBe(3630)
    expect(tj.listo.cent).toBe(5160)
    expect(cuadra(r)).toBe(true)
  })
  it('Cobrado = el de cuadreVias menos lo apartado', () => {
    const cv = cuadreVias(e.mes, e.gc, e.planes, e.mandadas)
    expect(r.total.cobradoCent).toBe(cv.total.cobradoCent - cv.total.noCobroCent - cv.total.suplidoRecibidoCent)
  })
})

describe('F3 · una línea con «No es de un cliente» va al apartado y se deshace con su corrección', () => {
  const c = gc(1, 121)
  const r = loCobrado(entrada({ gc: [c], mandadas: [{ clave: c.gcId, cliente: 101, totalCent: 12100 }], noSeFactura: new Map([[c.gcId, 'no_es_cliente' as const]]) }))
  it('fuera de Cobrado, en el apartado, con «Deshacer» de la corrección', () => {
    expect(r.total.cobradoCent).toBe(0)
    expect(r.apartado).toEqual([expect.objectContaining({ clave: c.gcId, cent: 12100, deshacer: { que: 'correccion', cliente: 101, clave: c.gcId } })])
    expect(r.cuadra).toBe(true)
  })
})

describe('F3 · lo que no cuadra se dice, con su diferencia, y bloquea emitir', () => {
  const c = gc(1, 121)
  // Lo mandado no es lo cobrado (un caso que el cuadre de hoy ya da como «sin explicar»).
  const r = loCobrado(entrada({ gc: [c], mandadas: [{ clave: c.gcId, cliente: 101, totalCent: 8250 }] }))
  it('la fila sale con la diferencia y el porqué', () => {
    expect(r.cuadra).toBe(false)
    expect(r.filas[0].diferenciaCent).toBe(3850)
    expect(porQueNoEmitir(r, euros)).toBe('GoCardless no cuadra por 38,50 €. Hasta que cuadre no se puede emitir.')
  })
})

describe('F3 · «Leído hoy a las HH:MM», en hora de Madrid', () => {
  it('hoy, otro día y sin leer', () => {
    const ahora = new Date('2026-12-12T09:00:00Z')
    expect(textoLeido('2026-12-12T03:19:00Z', ahora)).toBe('Leído hoy a las 04:19')
    expect(textoLeido('2026-12-10T22:30:00Z', ahora)).toBe('Leído el 10/12 a las 23:30')
    expect(textoLeido(null, ahora)).toBe('Aún no se ha leído')
  })
})

describe('F3 · un suplido recibido (Julio, 30/11): apartado hasta que su trámite se factura', () => {
  const sup = banco('mov:s1', 300, { estado: 'suplido_recibido', suplidoRecibidoCent: 30000 })
  it('sin factura: en «Suplidos recibidos», fuera de las tres columnas', () => {
    const r = loCobrado(entrada({ planes: [sup] }))
    expect(r.total.cobradoCent).toBe(0)
    expect(r.apartado).toEqual([expect.objectContaining({ clave: 'mov:s1', porque: 'suplido', cent: 30000 })])
    expect(r.cuadra).toBe(true)
  })
  it('con la factura de su trámite emitida: pasa a «Facturado» y vuelve a lo cobrado', () => {
    const r = loCobrado(entrada({ planes: [sup], facturados: new Set(['mov:s1']) }))
    expect(r.apartado).toEqual([])
    expect(r.total.cobradoCent).toBe(30000)
    expect(r.total.facturado.cent).toBe(30000)
    expect(r.cuadra).toBe(true)
  })
})

describe('Un cobro de la serie 3 que ya tiene factura es «Facturado», no «Listo para emitir»', () => {
  const c = gc(1, 36.3)
  const r = loCobrado(entrada({ gc: [c], serie3: new Set([c.gcId]), facturados: new Set([c.gcId]) }))
  it('va a Facturado y cuadra', () => {
    expect(r.total.facturado.cent).toBe(3630)
    expect(r.total.listo.cent).toBe(0)
    expect(cuadra(r)).toBe(true)
  })
  it('sin factura todavía sigue siendo «Listo para emitir»', () => {
    const s = loCobrado(entrada({ gc: [c], serie3: new Set([c.gcId]) }))
    expect(s.total.listo.cent).toBe(3630)
  })
})
