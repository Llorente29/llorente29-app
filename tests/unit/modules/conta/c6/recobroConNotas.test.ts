// tests/unit/modules/conta/c6/recobroConNotas.test.ts
//
// C6 · El recobro de una nota de cargo devuelta: volver a pasar el cargo OTRO día (reintento.ts, la misma regla en la
// pantalla y en el servidor) y la nota nombrada en la carta y en la referencia de la transferencia (desgloseCarta.ts).
// Todo inventado (T11).

import { describe, expect, it } from 'vitest'
import { diaDeReintento, diasElegibles, esDiaSepa, pascua, primerDiaLibre, reintentoConfirmado } from '../../../../../supabase/functions/_shared/cobro/reintento'
import { peticionDeReintento } from '../../../../../supabase/functions/_shared/cobro/gocardless'
import { desgloseDeLaBase, desgloseEnTexto, notasDeFilas, referenciaDeNotas } from '../../../../../supabase/functions/_shared/cobros/desgloseCarta'
import { componerAviso, enviarAvisoRecobro, type EmpezadoRecobro, type Piezas, type Vias } from '../../../../../supabase/functions/_shared/cobros/avisoCorreo'

describe('C6 · el día del reintento', () => {
  const hoy = '2027-01-07' // jueves
  it('días hábiles de SEPA: fines de semana, festivos fijos y Pascua (como la base)', () => {
    expect(pascua(2027)).toBe('2027-03-28')
    expect(esDiaSepa('2027-01-08')).toBe(true)
    expect(esDiaSepa('2027-01-09')).toBe(false)
    expect(esDiaSepa('2027-01-01')).toBe(false)
    expect(esDiaSepa('2027-03-26')).toBe(false) // Viernes Santo
    expect(esDiaSepa('2027-03-29')).toBe(false) // Lunes de Pascua
    expect(esDiaSepa('2026-12-24')).toBe(true)
  })
  it('desde pasado mañana, hábil, ni el del devuelto ni uno con otro cargo', () => {
    const base = { hoy, ocupados: ['2027-01-12'], cargadoEl: '2027-01-11' }
    expect(diaDeReintento({ ...base, dia: '2027-01-08' })).toEqual({ ok: false, porque: expect.stringContaining('muy pronto') })
    expect(diaDeReintento({ ...base, dia: '2027-01-09' })).toEqual({ ok: false, porque: expect.stringContaining('no es día hábil') })
    expect(diaDeReintento({ ...base, dia: '2027-01-10' })).toEqual({ ok: false, porque: expect.stringContaining('no es día hábil') })
    expect(diaDeReintento({ ...base, dia: '2027-01-11' })).toEqual({ ok: false, porque: expect.stringContaining('día del cargo devuelto') })
    expect(diaDeReintento({ ...base, dia: '2027-01-12' })).toEqual({ ok: false, porque: expect.stringContaining('nunca dos el mismo día') })
    expect(diaDeReintento({ ...base, dia: '2027-01-13' })).toEqual({ ok: true, dia: '2027-01-13' })
    expect(diaDeReintento({ ...base, dia: '2027-02-15' })).toEqual({ ok: false, porque: expect.stringContaining('muy tarde') })
    expect(diaDeReintento({ ...base, dia: '2027-02-30' })).toEqual({ ok: false, porque: expect.stringContaining('Falta el día') })
    expect(diaDeReintento({ ...base, dia: undefined })).toEqual({ ok: false, porque: expect.stringContaining('Falta el día') })
  })
  it('el primer día libre y la lista de la pantalla siguen la misma regla', () => {
    expect(primerDiaLibre(hoy, ['2027-01-12'], '2027-01-11')).toBe('2027-01-13')
    const dias = diasElegibles(hoy, { ocupados: ['2027-01-13'], cargadoEl: '2027-01-11' })
    expect(dias.slice(0, 2)).toEqual(['2027-01-12', '2027-01-14'])
    expect(dias).not.toContain('2027-01-16')
    expect(dias.every((d) => diaDeReintento({ dia: d, hoy, ocupados: ['2027-01-13'], cargadoEl: '2027-01-11' }).ok)).toBe(true)
  })
  it('con la cuenta real, lo confirmado tiene que ser lo que sale', () => {
    const sale = { nota: 'NC-2027-00061', dia: '2027-01-13', cent: 5300 }
    expect(reintentoConfirmado({ ...sale }, sale)).toBe(true)
    expect(reintentoConfirmado({ ...sale, cent: 5500 }, sale)).toBe(false)
    expect(reintentoConfirmado({ ...sale, dia: '2027-01-14' }, sale)).toBe(false)
    expect(reintentoConfirmado(undefined, sale)).toBe(false)
  })
  it('la petición a GoCardless lleva el día elegido; sin día, como antes', () => {
    expect(peticionDeReintento('gestoria: Persona', '2027-01-13')).toEqual({ data: { metadata: { motivo: 'gestoria: Persona' }, charge_date: '2027-01-13' } })
    expect(peticionDeReintento('gestoria: Persona')).toEqual({ data: { metadata: { motivo: 'gestoria: Persona' } } })
  })
})

const P = 'p-1'
const fila = (x: Record<string, unknown>) => ({ party_id: P, cliente: 'Cliente de Ejemplo', recibo_id: 'r-1', motivo: 'Fondos insuficientes', pagado_por: null, pagado_el: null, correo: null, concepto: null, devuelto_el: null, ...x })
const IMP = {
  hoy: '2027-02-10',
  cuotas: [
    fila({ gc_id: 'PM-DIC', mes: '2026-12', estado_gc: 'failed', fecha: '2026-12-04', devuelto_el: '2026-12-10', cent: 5300 }),
    fila({ gc_id: 'PM-ENE', mes: '2027-01', estado_gc: 'failed', fecha: '2027-01-04', devuelto_el: '2027-01-08', cent: 5300 }),
    fila({ gc_id: 'PM-FEB', mes: '2027-02', estado_gc: 'failed', fecha: '2027-02-04', devuelto_el: '2027-02-08', cent: 5300 }),
  ],
  cobros_sin_cuota: [],
}
const NOTAS = notasDeFilas([{ gc_cobro_id: 'PM-ENE', numero: 'NC-2027-00012' }, { gc_cobro_id: 'PM-FEB', numero: 'NC-2027-00071' }, { gc_cobro_id: null, numero: 'NC-2027-00099' }])
const EXTRAS = { conceptos: new Map([['PM-ENE', 'Asesoría de autónomos']]), otraVia: new Map(), notas: NOTAS }

describe('C6 · la nota en la carta y en la transferencia', () => {
  const d = desgloseDeLaBase(IMP, P, EXTRAS)
  it('cada cargo de una nota la nombra; el de antes de las notas, como estaba', () => {
    expect(d.lineas.map((l) => [l.concepto, l.nota])).toEqual([
      ['Recibo de diciembre 2026', null],
      ['Nota de cargo NC-2027-00012 · enero 2027 · Asesoría de autónomos', 'NC-2027-00012'],
      ['Nota de cargo NC-2027-00071 · febrero 2027', 'NC-2027-00071'],
    ])
    expect(desgloseEnTexto(d)).toContain('· Nota de cargo NC-2027-00012 · enero 2027')
  })
  it('la referencia: las notas que se deben, de la más antigua a la más nueva', () => {
    expect(d.notasPendientes).toEqual(['NC-2027-00012', 'NC-2027-00071'])
    expect(referenciaDeNotas(d)).toBe('NC-2027-00012 NC-2027-00071')
    expect(referenciaDeNotas(desgloseDeLaBase(IMP, P, { ...EXTRAS, notas: new Map() }))).toBeNull()
  })
  it('una nota ya pagada no va en la referencia', () => {
    const pagada = { ...IMP, cuotas: IMP.cuotas.map((c) => (c.gc_id === 'PM-ENE' ? { ...c, pagado_por: 'otra_via', pagado_el: '2027-01-20' } : c)) }
    expect(desgloseDeLaBase(pagada, P, EXTRAS).notasPendientes).toEqual(['NC-2027-00071'])
  })

  const TRANSF: Vias = { tarjeta: false, bizum: false, transferencia: true, domiciliacion: false }
  const e: EmpezadoRecobro = {
    envio: 'e-1', tabla: 'aviso', tipo: 'aviso', prueba: false, para: 'cliente@ejemplo.test', para_cliente: 'cliente@ejemplo.test',
    recibo: 'r-1', n: 1, de: 3, cliente: 'Cliente de Ejemplo', empresa: 'Gestoría de Prueba Norte', mes: '2027-02', importe_cent: d.totalCent,
    referencia: 'REC 2027-02/0003', iban: 'ES0099990000000000007181', suspension_dia: null, textos: null, gmail_desde: 'cobros@ejemplo.test', gmail_nombre: 'GESTORÍA NORTE',
    account_id: 'a-1', company_id: '11111111-1111-1111-1111-111111111111',
  }
  it('el correo pide la transferencia con los números de las notas', async () => {
    const mandados: { texto: string }[] = []
    const p: Piezas = {
      empezar: async () => ({ ok: true, e }), apuntar: async () => {}, esDeVerdad: async () => true, abiertos: e.company_id,
      vias: async () => TRANSF, enlace: async () => null, web: 'https://app.ejemplo.test', buzonDePruebas: null,
      gmail: async (_x, c) => { mandados.push(c); return { ok: true, id: 'g-1' } }, desglose: async () => d,
    }
    const r = await enviarAvisoRecobro(p)
    expect(r.enviado).toBe(true)
    expect(mandados[0].texto).toContain('NC-2027-00012 NC-2027-00071')
    expect(mandados[0].texto).not.toContain('REC 2027-02/0003')
    // Sin notas, la referencia de siempre.
    expect(componerAviso(e, TRANSF, null, {}).texto).toContain('REC 2027-02/0003')
  })
})

describe('Julio, 22/12 · la reclamación dice de qué mes son los servicios de cada cuota', () => {
  const d = desgloseDeLaBase(IMP, P, { ...EXTRAS, cuotas: new Map([['PM-DIC', '2026-12'], ['PM-ENE', '2027-01'], ['PM-FEB', '2027-02']]) })
  const e = { tipo: 'aviso' as const, n: 1, de: 3, cliente: 'Cliente de Ejemplo', empresa: 'Gestoría de Prueba', mes: '2027-02', importe_cent: d.totalCent, referencia: null, suspension_dia: null, textos: null, iban: null }
  const vias: Vias = { tarjeta: false, bizum: false, transferencia: true, domiciliacion: false }
  it('cada cuota con su mes; la nota conserva su número', () => {
    expect(d.lineas.map((l) => l.concepto)).toEqual([
      'Cuota por servicios de noviembre 2026',
      'Nota de cargo NC-2027-00012 · cuota por servicios de diciembre 2026 · Asesoría de autónomos',
      'Nota de cargo NC-2027-00071 · cuota por servicios de enero 2027',
    ])
    expect(componerAviso(e, vias, null, { desglose: d }).texto).toContain('el recibo de tu cuota mensual por los servicios de enero de 2027')
  })
  it('lo que no es cuota (suelto) sale como antes', () => {
    const s = desgloseDeLaBase(IMP, P, EXTRAS)
    expect(s.lineas[0].concepto).toBe('Recibo de diciembre 2026')
    expect(componerAviso(e, vias, null, { desglose: s }).texto).toContain('el recibo de febrero')
  })
})
