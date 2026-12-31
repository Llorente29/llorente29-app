// PCO1 · «Próximo cobro»: la cifra del mes sin contar nada dos veces, el puente desde el mes anterior y lo que hay que resolver. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { diasDelCobro, filasExcel, filasVistas, mesConElQueSeAbre, proximoCobro, type CargoGc, type Entrada, type Nota } from '@/modules/conta/gestoria/proximo/modelo'
import type { FilaCuota, SuscripcionGc } from '@/modules/conta/gestoria/cuotas/cuotasDelMes'

const susc = (id: string, cli: string, importe: number, fecha = '2027-01-04', mas: Partial<SuscripcionGc> = {}): SuscripcionGc => ({ gcId: id, gcClienteId: cli, nombre: `Cuota ${id}`, importe, fecha, estado: 'active', intervalo: 'monthly', cada: 1, importeBase: importe, fin: null, ...mas })
const cargo = (id: string, cli: string, cent: number, fecha: string, suscripcionId: string | null = null, mas: Partial<CargoGc> = {}): CargoGc => ({ gcId: id, gcClienteId: cli, suscripcionId, fecha, cent, concepto: `Cargo ${id}`, estado: 'pending_submission', ...mas })
const cuota = (partyId: string, sumiedCent: number) => ({ clienteId: partyId, sumiedCent, estado: 'cuadra' }) as FilaCuota
const nota = (partyId: string, cobrarCent: number, mas: Partial<Nota> = {}): Nota => ({ partyId, cliente: `Nota ${partyId}`, mes: '2027-01', gcCobroId: null, cobrarCent, extras: [], estado: 'preparado', decision: 'aprobado', parado: [], ...mas })
const e = (x: Partial<Entrada>): Entrada => ({
  mes: '2027-01', cobraSumied: false, mesPreparado: false, cargos: [], susc: [], notas: [], cuotas: [], fuera: [], cambios: [],
  gcClientes: ['1', '2', '3'].map((n) => ({ gcId: `CU${n}`, nombre: `GC ${n}`, partyId: `p${n}` })), fichas: ['1', '2', '3'].map((n) => ({ partyId: `p${n}`, nombre: `Cliente ${n}`, nif: null, gcClienteId: `CU${n}` })), ...x,
})
const fila = (p: ReturnType<typeof proximoCobro>, id: string) => p.filas.find((f) => f.clave === id)!

describe('proximoCobro · la cifra', () => {
  it('suma las suscripciones que cobran en el mes y los cargos ya creados', () => {
    const p = proximoCobro(e({ susc: [susc('A', 'CU1', 100), susc('B', 'CU2', 50, '2027-02-04')], cargos: [cargo('X', 'CU2', 2500, '2027-01-08')], cuotas: [cuota('p1', 10000)] }))
    expect(p.totalCent).toBe(12500)
    expect(p.recibos).toBe(2)
    expect(diasDelCobro(p)).toBe('Del 4 de enero al 8 de enero')
  })
  it('no cuenta dos veces una suscripción que ya tiene su cargo del mes, ni resucita la que se canceló', () => {
    const s = [susc('A', 'CU1', 100), susc('B', 'CU2', 40)]
    const p = proximoCobro(e({ susc: s, cargos: [cargo('X', 'CU1', 10000, '2027-01-04', 'A'), cargo('Y', 'CU2', 4000, '2027-01-04', 'B', { estado: 'cancelled' })] }))
    expect(p.totalCent).toBe(10000)
  })
  it('sin cobrar desde Sumied, una nota preparada no suma: no se le va a cargar a nadie', () => {
    const p = proximoCobro(e({ susc: [susc('A', 'CU1', 100)], notas: [nota('p1', 10000), nota('p2', 7000)], cuotas: [cuota('p1', 10000)] }))
    expect(p.totalCent).toBe(10000)
    expect(p.porResolver).toHaveLength(0)
  })
  it('cobrando desde Sumied, una nota con su cargo ya leído se cuenta una vez y separa lo puntual', () => {
    const p = proximoCobro(e({ cobraSumied: true, mesPreparado: true, cargos: [cargo('N', 'CU1', 12000, '2027-01-05')], notas: [nota('p1', 12000, { gcCobroId: 'N', estado: 'enviado', extras: [{ concepto: 'Certificado', cent: 2000 }] })] }))
    expect(p.totalCent).toBe(12000)
    expect(p.sumiedCent).toBe(12000)
    expect(fila(p, 'p1')).toMatchObject({ cuotaCent: 10000, puntualCent: 2000, por: 'Sumied' })
  })
  it('suma la nota enviada cuyo cargo aún no se ha leído, y no la cancelada ni la que se dejó fuera', () => {
    const p = proximoCobro(e({ cobraSumied: true, mesPreparado: true, notas: [nota('p1', 9000, { gcCobroId: 'N', estado: 'enviado' }), nota('p2', 8000, { gcCobroId: 'M', estado: 'cancelado' }), nota('p3', 7000, { decision: 'este_mes_no' })] }))
    expect(p.totalCent).toBe(9000)
  })
  it('sin preparar el mes, usa la tarifa solo si cobra Sumied y nadie más le cobra', () => {
    const x = { cuotas: [cuota('p1', 5000), cuota('p2', 6000)], susc: [susc('A', 'CU1', 50)] }
    expect(proximoCobro(e({ ...x, cobraSumied: true })).totalCent).toBe(11000)
    expect(proximoCobro(e({ ...x, cobraSumied: true, mesPreparado: true })).totalCent).toBe(5000)
    const q = proximoCobro(e(x))
    expect(q.totalCent).toBe(5000)
    expect(q.noSeCobran).toEqual([{ partyId: 'p2', cliente: 'Cliente 2', cent: 6000, texto: 'Tiene una cuota de 60,00 € y no hay ningún cobro previsto.' }])
  })
})

describe('proximoCobro · por qué cambia', () => {
  const p = proximoCobro(e({
    susc: [susc('A', 'CU1', 110), susc('B', 'CU2', 30), susc('C', 'CU3', 20, '2027-01-04', { estado: 'cancelled' })],
    cargos: [cargo('1', 'CU1', 10000, '2026-12-04', 'A', { estado: 'paid_out' }), cargo('2', 'CU3', 2000, '2026-12-04', 'C', { estado: 'paid_out' }), cargo('3', 'CU1', 1500, '2026-12-10', null, { estado: 'paid_out', concepto: 'Certificado' })],
    cuotas: [cuota('p1', 11000), cuota('p2', 3000)], cambios: [{ partyId: 'p1', suscripcionId: 'A', cuando: '2026-12-15T10:00:00Z', quien: 'Ana Inventada' }],
  }))
  it('el puente suma exacto: antes + altas y bajas + cuotas + puntuales = ahora', () => {
    const v = Object.fromEntries(p.puente.map((x) => [x.clave, x.cent]))
    expect(v).toEqual({ antes: 13500, altas: 1000, cuotas: 1000, puntuales: -1500, ahora: 14000 })
    expect(v.antes! + v.altas! + v.cuotas! + v.puntuales!).toBe(v.ahora)
  })
  it('lo dice en palabras', () => {
    expect(fila(p, 'p1').motivo).toBe('«Cuota A» pasa de 100,00 € a 110,00 €. Lo cambió Ana Inventada el 15 de diciembre. En diciembre pagó además Certificado, 15,00 €.')
    expect(fila(p, 'p2').motivo).toBe('En diciembre no se le cobró. Cuota B.')
    expect(fila(p, 'p3').motivo).toBe('Este mes no se le cobra.')
  })
  it('los filtros ordenan y no esconden: «Todos» enseña a todos', () => {
    expect(filasVistas(p, 'todos', '')).toHaveLength(3)
    expect(filasVistas(p, 'altas', '')).toHaveLength(2)
    expect(filasVistas(p, 'todos', 'cliente 2')).toHaveLength(1)
    expect(filasExcel(p)).toHaveLength(4)
  })
})

describe('proximoCobro · por resolver', () => {
  const avisos = (x: Partial<Entrada>, id: string) => fila(proximoCobro(e(x)), id).avisos.map((a) => a.tipo)
  it('avisa del doble cobro y no suma los dos', () => {
    const x = { cobraSumied: true, mesPreparado: true, susc: [susc('A', 'CU1', 100)], notas: [nota('p1', 10000)], cuotas: [cuota('p1', 10000)] }
    expect(avisos(x, 'p1')).toEqual(['dos_veces'])
    expect(proximoCobro(e(x)).totalCent).toBe(10000)
  })
  it('con el cobro de Sumied ya creado y el cargo de la suscripción pausada aún vivo, suma los dos y avisa', () => {
    const x = { cobraSumied: true, mesPreparado: true, susc: [susc('A', 'CU1', 100, '2027-01-04', { estado: 'paused' })], cargos: [cargo('X', 'CU1', 10000, '2027-01-04', 'A')], cuotas: [cuota('p1', 10000)] }
    const mandada = nota('p1', 10000, { gcCobroId: 'N', estado: 'enviado' })
    for (const e2 of [{ ...x, notas: [mandada] }, { ...x, notas: [mandada], cargos: [...x.cargos, cargo('N', 'CU1', 10000, '2027-01-04')] }]) {
      expect(avisos(e2, 'p1')).toEqual(['dos_veces'])
      expect(proximoCobro(e(e2)).totalCent).toBe(20000)
    }
  })
  it('la suscripción pausada sin cargo no cuenta: solo cobra Sumied', () => {
    const p = proximoCobro(e({ cobraSumied: true, mesPreparado: true, susc: [susc('A', 'CU1', 100, '2027-01-04', { estado: 'paused' })], notas: [nota('p1', 10000)], cuotas: [cuota('p1', 10000)] }))
    expect(p).toMatchObject({ totalCent: 10000, sumiedCent: 10000, gocardlessCent: 0, porResolver: [] })
  })
  it('avisa de quien no tiene ficha, de lo parado, de lo dejado fuera que se cobra y de la tarifa distinta', () => {
    expect(avisos({ susc: [susc('A', 'CU9', 10)] }, 'gc:CU9')).toEqual(['sin_ficha'])
    expect(avisos({ cobraSumied: true, mesPreparado: true, notas: [nota('p1', 10000, { parado: ['sin mandato'] })] }, 'p1')).toEqual(['parado'])
    expect(avisos({ susc: [susc('A', 'CU1', 10)], cuotas: [cuota('p1', 1000)], fuera: [{ partyId: 'p1', motivo: 'vacaciones' }] }, 'p1')).toEqual(['fuera_pero_cobra'])
    expect(avisos({ susc: [susc('A', 'CU1', 10)], cuotas: [cuota('p1', 1200)] }, 'p1')).toEqual(['distinto'])
  })
})

describe('mesConElQueSeAbre', () => {
  it('con las suscripciones pausadas y enero preparado, el 31 de diciembre se abre en enero', () => {
    expect(mesConElQueSeAbre('2026-12-31', null, [{ mes: '2026-12', mandada: false }, { mes: '2027-01', mandada: false }])).toBe('2027-01')
  })
  it('manda lo que Sumied ya ha mandado; si no, las suscripciones; y si no hay nada, hoy', () => {
    expect(mesConElQueSeAbre('2026-12-31', '2027-02', [{ mes: '2027-01', mandada: true }])).toBe('2027-01')
    expect(mesConElQueSeAbre('2026-12-31', '2027-01', [{ mes: '2027-03', mandada: false }])).toBe('2027-01')
    expect(mesConElQueSeAbre('2026-12-31', null, [])).toBe('2026-12')
  })
})
