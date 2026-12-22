// TE3d · El aviso de la nota de un trabajo extra que se paga por enlace (tarjeta o Bizum): sin día de cargo ni cuenta, con el enlace; el de domiciliación no cambia.
// Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { asuntoAviso, componerAvisoDeCargo, errorDeCuadre, type DatosAviso } from '../../../../../supabase/functions/_shared/cobro/avisoDeCargo'

const ENLACE = 'https://app.sumied.com/pagar.html?t=' + 'a'.repeat(64)
const base: DatosAviso = {
  empresa: 'Despacho Demo', firma: 'Ana Demo', actividad: null, telefonos: null, correoContacto: null, direccion: null, color: '#17324A', logo: null, lugar: 'Madrid',
  hoy: '2026-12-22', numero: 'NC-2026-00232', mes: '2026-12', cliente: { nombre: 'Ana Prueba Ruiz', nif: '00000000T', atencion: null, primerNombre: null }, trato: 'tu',
  lineas: [{ texto: 'Alta de nueva actividad', cantidad: 1, precioCent: 48182, importeCent: 48182 }],
  fiscal: { baseCent: 48182, ivaCent: 10118, retencionCent: 0, retencionPct: 0, ivaPct: 21 }, totalCent: 58300, cargoEl: '2026-12-22', cuentaFinal: null,
  pendientes: [], recargo: null,
  pago: { domiciliacion: false, transferencia: false, iban: null, titular: 'Despacho Demo', tarjeta: true, bizum: true, enlace: ENLACE },
  extra: { concepto: 'Alta de nueva actividad', porEnlace: true },
}

describe('TE3d · aviso de una nota extra por enlace de pago', () => {
  it('asunto de trabajo extra, cuadra y el texto lleva el enlace, no un cargo', () => {
    expect(asuntoAviso(base)).toBe('Aviso de cargo · NC-2026-00232 · trabajo extra · 583,00 €')
    expect(errorDeCuadre(base)).toBeNull()
    const c = componerAvisoDeCargo(base)
    expect(c.texto).toContain('Puedes pagarla con tarjeta o Bizum en el enlace')
    expect(c.texto).toContain(`Tarjeta o Bizum: ${ENLACE}`)
    expect(c.texto).not.toContain('cargaremos')
    expect(c.texto).not.toContain('Domiciliación')
    expect(c.html).toContain('Trabajo extra · NC-2026-00232')
  })
  it('sin Bizum en la pasarela, solo tarjeta; con trato de «vosotros», en plural', () => {
    const c = componerAvisoDeCargo({ ...base, trato: 'vosotros', pago: { ...base.pago, bizum: false } })
    expect(c.texto).toContain('Podéis pagarla con tarjeta o Bizum')
    expect(c.texto).toContain(`Tarjeta: ${ENLACE}`)
  })
  it('el de domiciliación sigue siendo el de siempre (día de cargo y cuenta)', () => {
    const d: DatosAviso = { ...base, cargoEl: '2026-12-23', cuentaFinal: '34', extra: { concepto: 'Alta de nueva actividad' },
      pago: { domiciliacion: true, transferencia: false, iban: null, titular: 'Despacho Demo', tarjeta: false, bizum: false, enlace: null } }
    const c = componerAvisoDeCargo(d)
    expect(c.texto).toContain('Lo cargaremos el 23 de diciembre de 2026')
    expect(c.texto).not.toContain('enlace de más abajo')
  })
})
