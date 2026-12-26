// IND-C2 · El modelo de la bandeja «Sumied frente a GoCardless». Las filas son del formato real de conta_gc_bandeja (medido en producción el
// 19/12 con las dos empresas); los nombres y cifras son inventados salvo la forma.
import { describe, expect, it } from 'vitest'
import { GRUPOS, conSigno, fraseDePropuesta, fraseImporte, mesAnteriorDia1, modeloBandeja, repartoGc, type DatosBandeja, type FilaBandeja } from '@/modules/conta/gestoria/ind/bandejaGc'

const fila = (o: Partial<FilaBandeja>): FilaBandeja => ({
  grupo: 'importe_distinto', clave: 'k', party_id: 'p', cliente: 'Cliente Inventado', concepto_gc: 'GESTORIA MENSUAL', concepto_sumied: 'Gestoría mensual',
  sumied_cent: 7865, gc_cent: 7420, linea_id: 'l', suscripcion: 's', datos: {}, correcto: false, marca_motivo: null, marca_quien: null, ...o,
})
const datos = (filas: FilaBandeja[]): DatosBandeja => ({ mes: '2027-01', empresa: 'e', filas, totales: { fichas: 2, sumied_cent: 10000, gc_cent: 9999, distintas: [] } })

describe('modeloBandeja', () => {
  it('lleva los seis grupos, en el orden de arriba, aunque estén vacíos', () => {
    const m = modeloBandeja(datos([]))
    expect(m.grupos.map((g) => g.grupo)).toEqual(GRUPOS.map((g) => g.grupo))
    expect(m.pendientes).toBe(0)
  })
  it('no esconde lo dado por bueno: lo separa y lo cuenta', () => {
    const m = modeloBandeja(datos([fila({ clave: 'a' }), fila({ clave: 'b', correcto: true, marca_motivo: 'cobra por transferencia' })]))
    const g = m.grupos.find((x) => x.grupo === 'importe_distinto')!
    expect(g.pendientes.map((f) => f.clave)).toEqual(['a'])
    expect(g.correctas.map((f) => f.clave)).toEqual(['b'])
    expect([m.pendientes, m.correctas]).toEqual([1, 1])
  })
  it('ordena por cliente y deja al final los que no tienen ficha', () => {
    const m = modeloBandeja(datos([fila({ clave: '1', cliente: null }), fila({ clave: '2', cliente: 'Zeta' }), fila({ clave: '3', cliente: 'Álvaro' })]))
    expect(m.grupos[0].pendientes.map((f) => f.clave)).toEqual(['3', '2', '1'])
  })
})

describe('frases en céntimos exactos', () => {
  it('un céntimo de diferencia se dice con su signo, sin tolerancia', () => {
    expect(conSigno(1)).toBe('+0,01 €')
    expect(conSigno(-441)).toBe('−4,41 €')
    expect(conSigno(0)).toBe('0,00 €')
  })
  it('importe distinto: base, IVA y retención con las dos cifras', () => {
    const t = fraseImporte(fila({ sumied_cent: 7865, gc_cent: 7420, datos: { con_iva: false, base_cent: 7420, iva_cent: 1558, ret_cent: 1113 } }))
    expect(t).toContain('78,65')
    expect(t).toContain('74,20')
    expect(t).toContain('+4,45 €')
    expect(t).toContain('retención 11,13')
  })
  it('avisa si GoCardless cobra sin retención', () => {
    expect(fraseImporte(fila({ datos: { gc_sin_retencion: true, con_iva: false, base_cent: 1000, iva_cent: 210, ret_cent: 150 } }))).toContain('sin retención')
  })
  it('sin precio', () => {
    expect(fraseImporte(fila({ sumied_cent: null, datos: { sin_precio: true } }))).toContain('no tiene precio')
  })
  it('la propuesta dice lo que va a pasar antes de pulsar; sin propuesta, el porqué', () => {
    expect(fraseDePropuesta({ hay: true, base_cent: 7000, iva_cent: 1470, ret_cent: 1050, cargo_cent: 7420, antes_cent: 7420, con_iva: false })).toContain('da 74,20')
    expect(fraseDePropuesta({ hay: false, porque: 'Ningún precio da exactamente 12,10 €.' })).toBe('Ningún precio da exactamente 12,10 €.')
  })
})

describe('mesAnteriorDia1', () => {
  it('una baja «desde enero» acaba en diciembre del año anterior', () => {
    expect(mesAnteriorDia1('2027-01')).toBe('2026-12-01')
    expect(mesAnteriorDia1('2026-12')).toBe('2026-11-01')
  })
})

describe('repartoGc', () => {
  const s = (estado: string, intervalo: string, importe: number, fecha: string | null) =>
    ({ gcId: `${estado}${intervalo}${importe}`, gcClienteId: 'c', nombre: 'x', estado, intervalo, cada: 1, importe, importeBase: importe, fecha, fin: null })
  const susc = [s('active', 'monthly', 100, '2027-01-04'), s('active', 'yearly', 40, '2027-06-01'), s('paused', 'monthly', 20, null), s('active', 'monthly', 15, '2027-02-04'), s('cancelled', 'monthly', 9, null)]

  it('en un mes que viene separa lo que cobra ese mes, y las partes suman las activas y pausadas', () => {
    expect(repartoGc(susc, '2027-01', '2026-12')).toEqual([
      { texto: 'cobran ese mes', cent: 10000 }, { texto: 'anuales que no tocan ese mes', cent: 4000 },
      { texto: 'pausadas', cent: 2000 }, { texto: 'que no cobran ese mes (empiezan después o ya acaban)', cent: 1500 },
    ])
  })

  it('en el mes en curso separa por tipo', () => {
    expect(repartoGc(susc, '2026-12', '2026-12')).toEqual([
      { texto: 'mensuales activas', cent: 11500 }, { texto: 'anuales activas', cent: 4000 }, { texto: 'pausadas', cent: 2000 },
    ])
  })
})
