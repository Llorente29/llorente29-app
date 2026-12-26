// Julio, 25/12/2026 · El texto del cargo de GoCardless dice lo mismo que la nota y la factura: los conceptos y el mes de los servicios.
// (supabase/functions/_shared/cobro/conceptoDelCargo.ts). Identificadores inventados.
import { describe, expect, it } from 'vitest'
import { conceptoDelCargo, LETRAS_DEL_CARGO } from '../../../../../../supabase/functions/_shared/cobro/conceptoDelCargo'
import { cuotaEnFactura } from '../../../../../../supabase/functions/_shared/cobro/periodoServicios'
import { peticionDeCobro } from '../../../../../../supabase/functions/_shared/cobro/gocardless'
import type { Recibo } from '../../../../../../supabase/functions/_shared/cobro/recibo'

const NOTA = 'NC-2027-00001'
const SITIO = LETRAS_DEL_CARGO - `${NOTA} · `.length
const NADA = new Set<string>()
const linea = (texto: string, o: Record<string, unknown> = {}) => ({ asignacionId: 'linea:1', texto, cuenta: '53,00 € al mes', ...o })
const concepto = (lineas: object[], sueltos: ReadonlySet<string> = NADA, letras = SITIO) => conceptoDelCargo(lineas, sueltos, '2027-01', letras)

describe('el concepto del cargo', () => {
  it('en el cobro de enero, la cuota es de los servicios de diciembre, el mismo mes que dice la factura', () => {
    expect(concepto([linea('Gestoría mensual')])).toBe('Gestoría mensual · diciembre de 2026')
    expect(cuotaEnFactura('2027-01', '2027-01-04').frases[0]).toContain('servicios de diciembre de 2026')
  })
  it('varios conceptos, cada uno una vez, y los trabajadores entre paréntesis', () => {
    expect(concepto([linea('Gestoría mensual'), linea('Gestión laboral · 3 trabajadores'), linea('Gestoría mensual'), linea('Contasimple')]))
      .toBe('Gestoría mensual, Gestión laboral (3 trabajadores) y Contasimple · diciembre de 2026')
    expect(concepto([linea('Gestión laboral · 1 trabajador')])).toBe('Gestión laboral (1 trabajador) · diciembre de 2026')
  })
  it('con un cargo suelto, un trabajo extra o una cuota anual, el mes es el de la facturación, como en el aviso', () => {
    expect(concepto([linea('Gestoría mensual'), linea('Trámite', { asignacionId: 'linea:9' })], new Set(['9']))).toBe('Gestoría mensual y Trámite · facturación de enero de 2027')
    expect(concepto([linea('Trámite', { extraId: 'x1' })])).toBe('Trámite · facturación de enero de 2027')
    expect(concepto([linea('Certificado digital', { cuenta: '40,00 € al año, se cobra en enero' })])).toBe('Certificado digital · facturación de enero de 2027')
  })
  it('nunca pasa del tope, no corta el mes y dice cuántos conceptos faltan', () => {
    const largo = concepto([linea('Gestoría mensual'), linea('Gestión laboral · 12 trabajadores'), linea('Vigilancia de notificaciones'), linea('Contasimple')])
    expect(largo).toBe('Gestoría mensual, Gestión laboral (12 trabajadores) y 2 más · diciembre de 2026')
    for (const lineas of [[linea('A'.repeat(200))], [linea('A'.repeat(200)), linea('B')], [linea('Gestoría mensual'), linea('B'.repeat(200))]]) {
      const t = concepto(lineas)
      expect(t.length).toBeLessThanOrEqual(SITIO)
      expect(t).toMatch(/ · diciembre de 2026$/)
      const r = { clave: 'recibo:e:c:2027-01', mes: '2027-01', totalCent: 5300, parado: [] } as unknown as Recibo
      expect(peticionDeCobro(r, 5300, 'MD000PRUEBA1', null, t, NOTA).cuerpo.payments.description.length).toBeLessThanOrEqual(LETRAS_DEL_CARGO)
    }
    expect(concepto([linea('A'.repeat(200)), linea('B')])).toMatch(/A… y 1 más · /)
  })
  it('sin conceptos no sale', () => {
    expect(() => concepto([])).toThrow('no tiene conceptos')
    expect(() => concepto([linea(' ')])).toThrow('no tiene conceptos')
  })
})
