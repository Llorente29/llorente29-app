import { describe, expect, it } from 'vitest'
import { agruparTrabajos, cargoCaducado, cargoDelMes, cobrarNota, devueltoCent, mesesDelTrabajo, mesesDesde, mesesElegibles, pasosDeCobro, pideVistoBueno, primerMesLibre, repartoPlazos, textoPlazo, totalConIvaCent, type CalendarioCobro, type OperacionesCobro, type PlazoFila } from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'

const plazo = (o: Partial<PlazoFila>): PlazoFila => ({ id: 'a', mes: '2027-01', concepto: 'Trabajo inventado', plazo: 1, plazos: 1, baseCent: 1000, totalCent: 1210, estadoAprobacion: 'no_hace_falta',
  pausado: false, anulado: false, trabajoId: 't1', pedidoPor: null, servicioId: null, ...o })

describe('TE2 · trabajo extra', () => {
  it('reparte al céntimo y el último absorbe el resto', () => {
    expect(repartoPlazos(58300, 3)).toEqual([19433, 19433, 19434])
    expect(repartoPlazos(1000, 1)).toEqual([1000])
    expect(repartoPlazos(10001, 6).reduce((a, b) => a + b, 0)).toBe(10001)
  })
  it('los meses siguen y cruzan de año', () => {
    expect(mesesDesde('2026-11', 4)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
  })
  it('el total con IVA y cuándo pide visto bueno (solo con aprobadores)', () => {
    expect(totalConIvaCent(10000, 21)).toBe(12100)
    expect(pideVistoBueno(null, 5000, 30000, true)).toBe(true)
    expect(pideVistoBueno('s', 30001, 30000, true)).toBe(true)
    expect(pideVistoBueno('s', 30000, 30000, true)).toBe(false)
    expect(pideVistoBueno(null, 99999, 30000, false)).toBe(false)
  })
  it('agrupa por trabajo, quita el sufijo del plazo y da el estado', () => {
    const t = agruparTrabajos([
      plazo({ id: 'b', plazo: 2, plazos: 2, mes: '2027-02', concepto: 'Renta (plazo 2/2)', estadoAprobacion: 'pendiente' }),
      plazo({ id: 'a', plazo: 1, plazos: 2, concepto: 'Renta (plazo 1/2)', estadoAprobacion: 'pendiente' }),
      plazo({ id: 'c', trabajoId: null, concepto: 'Cargo de antes', mes: '2026-12' }),
    ])
    expect(t).toHaveLength(2)
    const renta = t.find((x) => x.trabajoId === 't1')!
    expect(renta.concepto).toBe('Renta'); expect(renta.estado).toBe('pendiente'); expect(renta.totalCent).toBe(2420); expect(renta.plazos.map((p) => p.id)).toEqual(['a', 'b'])
    expect(t.find((x) => x.trabajoId === null)!.estado).toBe('en_curso')
  })
  it('un trabajo quitado o rechazado no suma y lo dice', () => {
    const [q] = agruparTrabajos([plazo({ anulado: true })])
    expect(q.estado).toBe('quitado'); expect(q.totalCent).toBe(0)
    const [r] = agruparTrabajos([plazo({ anulado: true, estadoAprobacion: 'rechazado' })])
    expect(r.estado).toBe('rechazado')
    expect(textoPlazo(plazo({ pausado: true }))).toBe('En pausa')
  })
})

describe('TE3e · «Cobrar ahora»', () => {
  const op = (o: Partial<OperacionesCobro> = {}, visto: string[] = []): OperacionesCobro => ({
    emitir: async () => { visto.push('emitir'); return { frase: 'Emitida.', cargoEl: '2027-01-07' } },
    puedeCargar: async () => ({ ok: true, texto: '' }),
    avisar: async () => { visto.push('avisar'); return { ok: true, texto: 'Avisado.' } },
    cargar: async (d) => { visto.push(`cargar ${d}`); return { ok: true, texto: 'Cargado.' } }, ...o,
  })
  const nota = { estado: 'preparada' as const, medio: 'domiciliacion' as const, numero: null, cargoEl: null }
  it('emite, avisa y carga en orden, con el día de la nota emitida', async () => {
    const visto: string[] = []
    expect(await cobrarNota(nota, op({}, visto))).toEqual({ ok: true, texto: 'Emitida. Avisado. Cargado.' })
    expect(visto).toEqual(['emitir', 'avisar', 'cargar 2027-01-07'])
  })
  it('si el aviso no sale, no hay cargo y se dice lo hecho', async () => {
    const visto: string[] = []
    const r = await cobrarNota(nota, op({ avisar: async () => ({ ok: false, texto: 'No ha salido nada.' }) }, visto))
    expect(r).toEqual({ ok: false, texto: 'Emitida. No ha salido nada.' })
    expect(visto).toEqual(['emitir'])
  })
  it('con el cargo cerrado no se emite ni se avisa', async () => {
    const visto: string[] = []
    const r = await cobrarNota(nota, op({ puedeCargar: async () => ({ ok: false, texto: 'No se ha avisado al cliente: cobro apagado.' }) }, visto))
    expect(r.ok).toBe(false)
    expect(visto).toEqual([])
  })
  it('un día de cargo sin dos hábiles de margen está caducado', () => {
    const n = { estado: 'emitida' as const, medio: 'domiciliacion' as const, cargoEl: '2026-12-29' }
    expect(cargoCaducado(n, '2026-12-23')).toBe(false)
    expect(cargoCaducado(n, '2026-12-28')).toBe(true)
  })
  it('un fallo al emitir lo dice y para', async () => {
    const r = await cobrarNota(nota, op({ emitir: async () => { throw new Error('sin mandato') } }))
    expect(r).toEqual({ ok: false, texto: 'No consta que la nota se haya emitido: sin mandato' })
  })
  it('lo que falta según el estado; por enlace no hay cargo', () => {
    expect(pasosDeCobro({ estado: 'avisada', medio: 'domiciliacion' })).toEqual(['cargar'])
    expect(pasosDeCobro({ estado: 'preparada', medio: 'enlace' })).toEqual(['emitir', 'avisar'])
    expect(pasosDeCobro({ estado: 'enviada', medio: 'domiciliacion' })).toEqual([])
    expect(devueltoCent([{ estado: 'devuelta', totalCent: 100 }, { estado: 'facturada', totalCent: 50 }])).toBe(100)
  })
})

describe('El mes en que entra un trabajo extra', () => {
  const cal = (o: Partial<CalendarioCobro> = {}): CalendarioCobro => ({ diaPropio: null, diaEmpresa: 4, cargoDelMes: {}, notas: [], fuera: [], aprobados: [], ...o })
  const nota = (mes: string, o: Partial<CalendarioCobro['notas'][number]> = {}) => ({ mes, numero: null, estado: 'preparado', decision: null, ...o })
  const porque = (c: CalendarioCobro, mes: string, hoy = '2026-12-24') => mesesElegibles(hoy, c, 'domiciliacion').find((m) => m.mes === mes)?.porque
  it('el 24 de diciembre sale enero: el cargo de diciembre ya ha pasado y se dice', () => {
    const m = mesesElegibles('2026-12-24', cal(), 'domiciliacion')
    expect(m.slice(0, 2)).toEqual([
      { mes: '2026-12', cargoEl: '2026-12-04', porque: 'su cargo ya ha pasado' }, { mes: '2027-01', cargoEl: '2027-01-04', porque: null }])
    expect(m).toHaveLength(18)
    expect(primerMesLibre(m, 1)).toBe('2027-01')
  })
  it('el último día para el cargo del 4 de enero es el 30 de diciembre', () => {
    expect(porque(cal(), '2027-01', '2026-12-30')).toBeNull()
    expect(porque(cal(), '2027-01', '2026-12-31')).toBe('ya no da tiempo a cargarlo')
  })
  it('una nota sin emitir vale; una emitida, enviada o en «este mes no», no', () => {
    expect(porque(cal({ notas: [nota('2027-01')] }), '2027-01')).toBeNull()
    expect(porque(cal({ notas: [nota('2027-01', { numero: 'NC-2027-00001' })] }), '2027-01')).toBe('su nota ya está emitida')
    expect(porque(cal({ notas: [nota('2027-01', { estado: 'enviado' })] }), '2027-01')).toBe('su nota ya está emitida')
    expect(porque(cal({ notas: [nota('2027-01', { decision: 'este_mes_no' })] }), '2027-01')).toBe('este mes no se le cobra')
    expect(porque(cal({ fuera: ['2027-01'] }), '2027-01')).toBe('este mes no se le cobra') // dejado fuera sin tener nota todavía
  })
  it('el día de cargo: el del cliente, el del mes preparado y el de la empresa, en ese orden', () => {
    expect(cargoDelMes('2027-02', cal({ diaPropio: 31, cargoDelMes: { '2027-02': '2027-02-05' } }))).toBe('2027-02-28')
    expect(cargoDelMes('2027-02', cal({ cargoDelMes: { '2027-02': '2027-02-05' } }))).toBe('2027-02-05')
    expect(cargoDelMes('2027-03', cal({ cargoDelMes: { '2027-02': '2027-02-05' } }))).toBe('2027-03-04')
  })
  it('a plazos, todos los meses tienen que valer', () => {
    const m = mesesElegibles('2026-12-24', cal({ notas: [nota('2027-02', { decision: 'este_mes_no' })] }), 'domiciliacion')
    const t = mesesDelTrabajo(m, '2027-01', 3)
    expect(t.meses.map((x) => x.cargoEl)).toEqual(['2027-01-04', '2027-02-04', '2027-03-04'])
    expect(t.mal?.mes).toBe('2027-02')
    expect(primerMesLibre(m, 1)).toBe('2027-01')
    expect(primerMesLibre(m, 3)).toBe('2027-03')
  })
  it('por enlace valen todos, también el de hoy', () => {
    expect(primerMesLibre(mesesElegibles('2026-12-24', cal(), 'enlace'), 2)).toBe('2026-12')
  })
})
