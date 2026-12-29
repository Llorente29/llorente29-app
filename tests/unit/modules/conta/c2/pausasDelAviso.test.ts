// PAU1 (24/12) · A quién se le explica la pausa (conta-cobro-aviso/pausas.ts) y quién autoriza el envío (autoriza.ts), con una base de
// mentira que filtra de verdad por lo que se le pide. Datos inventados.
import { describe, expect, it } from 'vitest'
import { deudaDelAviso, sePausaAhora, suscripcionesQueSePausan } from '../../../../../supabase/functions/conta-cobro-aviso/pausas'
import { componerAvisoDeCargo, type DatosAviso } from '../../../../../supabase/functions/_shared/cobro/avisoDeCargo'
import { puedeAutorizar } from '../../../../../supabase/functions/conta-cobro-aviso/autoriza'

type Fila = Record<string, unknown>
function base(tablas: Record<string, Fila[]>, rota?: string) {
  return {
    from(tabla: string) {
      let filas = tablas[tabla] ?? []
      const contesta = () => (tabla === rota ? { data: null, error: { message: 'sin conexión' } } : { data: filas, error: null })
      const q = {
        select: (cols: string) => { const alias = /(\w+):(\w+)/.exec(cols); if (alias) filas = filas.map((f) => ({ ...f, [alias[1]]: f[alias[2]] })); return q },
        eq: (c: string, v: unknown) => { filas = filas.filter((f) => f[c] === v); return q },
        in: (c: string, v: unknown[]) => { filas = filas.filter((f) => v.includes(f[c])); return q },
        lt: (c: string, v: string) => { filas = filas.filter((f) => String(f[c]) < v); return q },
        not: (c: string) => { filas = filas.filter((f) => f[c] != null); return q },
        order: () => q,
        limit: (n: number) => { filas = filas.slice(0, n); return q },
        range: (a: number, b: number) => { filas = filas.slice(a, b + 1); return q },
        maybeSingle: async () => { const r = contesta(); return { data: r.data?.[0] ?? null, error: r.error } },
        then: (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(contesta()).then(ok, mal),
      }
      return q
    },
  }
}
let n = 0
const sub = (cliente: string, o: Fila = {}) => ({ company_id: 'E1', gc_id: `SB${++n}`, gc_cliente_id: cliente, estado: 'active', intervalo: 'monthly', cada: 1, proximo_cobro_fecha: '2027-01-04', inicio: null, ...o })
const tablas = (o: Record<string, Fila[]> = {}) => ({
  conta_recibo: [],
  conta_gc_suscripcion: [sub('CU1'), sub('CU2'), sub('CU2'), sub('CU3', { estado: 'paused' }), sub('CU4', { intervalo: 'yearly', proximo_cobro_fecha: '2027-02-04' }), sub('CU5', { company_id: 'E2' }), sub('CU6')],
  conta_cobro_cliente: ['1', '2', '3', '4', '5'].map((n) => ({ company_id: 'E1', party_id: `P${n}`, gc_cliente_id: `CU${n}` })),
  conta_gc_cliente: [{ company_id: 'E1', party_id: 'P7', gc_id: 'CU6' }],
  ...o,
})
const TODOS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P7', 'P8']

describe('PAU1 · a quién se le explica la pausa', () => {
  it('con una activa, con varias y con la ficha casada; ni pausada, ni anual de otro mes, ni la de otra empresa, ni sin suscripción', async () => {
    const m = await suscripcionesQueSePausan(base(tablas()), 'E1', '2027-01', TODOS)
    expect([...m.keys()].sort()).toEqual(['P1', 'P2', 'P7'])
    expect([m.get('P1')!.length, m.get('P2')!.length]).toEqual([1, 2])
  })
  it('los meses siguientes, a quien ya cobró Sumied no se le repite; a quien se pausa más tarde, sí se le explica', async () => {
    const conEnero = tablas({ conta_recibo: [{ party_id: 'P1', company_id: 'E1', mes: '2027-01', numero: 'NC-2027-00001', gc_cobro_id: 'PM1', entorno: 'real' }] })
    expect([...(await suscripcionesQueSePausan(base(conEnero), 'E1', '2027-02', TODOS)).keys()].sort()).toEqual(['P2', 'P4', 'P7'])
    // El mismo mes, por partes: el cargo de enero no quita la explicación de enero.
    expect((await suscripcionesQueSePausan(base(conEnero), 'E1', '2027-01', TODOS)).size).toBe(3)
  })
  it('un recibo de diciembre sin nota, uno de pruebas o el de otra empresa no cuentan como mes ya cobrado', async () => {
    const r = { party_id: 'P1', company_id: 'E1', mes: '2026-12', numero: 'NC-2026-00001', gc_cobro_id: 'PM0', entorno: 'real' }
    const t = tablas({ conta_recibo: [{ ...r, numero: null }, { ...r, entorno: 'pruebas' }, { ...r, company_id: 'E2' }] })
    expect((await suscripcionesQueSePausan(base(t), 'E1', '2027-01', TODOS)).has('P1')).toBe(true)
  })
  it('más de mil suscripciones: se leen todas', async () => {
    const t = tablas({ conta_gc_suscripcion: [...Array.from({ length: 1000 }, (_, i) => sub(`X${i}`)), sub('CU1')] })
    expect([...(await suscripcionesQueSePausan(base(t), 'E1', '2027-01', TODOS)).keys()]).toEqual(['P1'])
  })
  it('si no se puede leer, falla: no sale un aviso sin la explicación', async () => {
    for (const t of ['conta_recibo', 'conta_gc_suscripcion', 'conta_cobro_cliente', 'conta_gc_cliente'])
      await expect(suscripcionesQueSePausan(base(tablas(), t), 'E1', '2027-01', TODOS)).rejects.toThrow(/No se han podido leer/)
  })
})

describe('PAU1 · qué suscripción se pausa ahora', () => {
  const s = { estado: 'active', intervalo: 'monthly', cada: 1, proximo: '2027-01-04', inicio: null }
  it('la mensual activa, siempre; la anual o trimestral, solo el mes en que cobra; pausada o cancelada, no', () => {
    expect(sePausaAhora(s, '2027-01')).toBe(true)
    expect(sePausaAhora({ ...s, proximo: '2027-02-04' }, '2027-01')).toBe(true) // GoCardless ya creó el cargo de enero
    expect(sePausaAhora({ ...s, estado: 'paused' }, '2027-01')).toBe(false)
    expect(sePausaAhora({ ...s, estado: 'cancelled' }, '2027-01')).toBe(false)
    expect(sePausaAhora({ ...s, intervalo: 'yearly', proximo: '2027-02-04' }, '2027-01')).toBe(false)
    expect(sePausaAhora({ ...s, intervalo: 'yearly', proximo: '2027-01-04' }, '2027-01')).toBe(true)
    expect(sePausaAhora({ ...s, cada: 3, proximo: '2027-04-04' }, '2027-01')).toBe(true) // ya creó el de enero
    expect(sePausaAhora({ ...s, cada: 3, proximo: '2027-03-04' }, '2027-01')).toBe(false)
  })
})

// PAU2 (29/12) · Julio: «este es un correo de avisar del cambio de gocardless, ¿qué tiene que ver los recobros?»
describe('PAU2 · el aviso del cambio no habla de recobros', () => {
  const base: DatosAviso = {
    empresa: 'Despacho Demo', firma: 'Ana Demo', actividad: null, telefonos: null, correoContacto: null, direccion: null, color: '#17324A', logo: null,
    lugar: 'Madrid', hoy: '2026-12-29', numero: 'NC-2027-00041', mes: '2027-01', cliente: { nombre: 'Ana Prueba Ruiz', nif: null, atencion: null, primerNombre: null },
    trato: 'tu', lineas: [{ texto: 'Gestoría mensual', cantidad: 1, precioCent: 5300, importeCent: 5300 }], fiscal: null, totalCent: 5300, cargoEl: '2027-01-04',
    cuentaFinal: '00', pendientes: [], recargo: null,
    pago: { domiciliacion: true, transferencia: false, iban: null, titular: 'Despacho Demo', tarjeta: false, bizum: false, enlace: null },
  }
  const debe = [{ concepto: 'Cuota por servicios de noviembre 2026', situacion: 'Recibo devuelto el 10/12', importeCent: 5300 }]
  const recargo = { n: 1, importeCent: 200 }
  it('a quien debe le llega el mismo correo que a quien no debe', () => {
    for (const trato of ['tu', 'vosotros'] as const) {
      const c = componerAvisoDeCargo({ ...base, trato, sePausa: true, ...deudaDelAviso(true, debe, recargo) })
      expect(c).toEqual(componerAvisoDeCargo({ ...base, trato, sePausa: true, ...deudaDelAviso(true, [], null) }))
      expect(c.asunto).toBe('Aviso de cargo de enero 2027 · NC-2027-00041 · 53,00 €')
      for (const parte of [c.asunto, c.texto, c.html]) expect(parte).not.toMatch(/pendiente|recargo|devuel|por esta nota|total de este aviso/i)
    }
  })
  it('los meses siguientes, sin cambio que contar, la deuda sale como siempre', () => {
    expect(componerAvisoDeCargo({ ...base, ...deudaDelAviso(false, debe, recargo) }).asunto).toContain('(y 55,00 € pendientes)')
  })
})

describe('PAU1 · quién autoriza un correo a clientes', () => {
  const t = { platform_admins: [{ user_id: 'julio', active: true }, { user_id: 'antiguo', active: false }] }
  it('solo un administrador de la plataforma en activo; si no se puede comprobar, nadie', async () => {
    expect(await puedeAutorizar(base(t), 'julio')).toBe(true)
    expect(await puedeAutorizar(base(t), 'antiguo')).toBe(false)
    expect(await puedeAutorizar(base(t), 'otra')).toBe(false)
    expect(await puedeAutorizar(base(t, 'platform_admins'), 'julio')).toBe(false)
  })
})
