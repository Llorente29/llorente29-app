import { describe, expect, it } from 'vitest'
import { agruparTrabajos, cargoCaducado, cobrarNota, devueltoCent, mesesDesde, pasosDeCobro, pideVistoBueno, repartoPlazos, textoPlazo, totalConIvaCent, type OperacionesCobro, type PlazoFila } from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'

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
