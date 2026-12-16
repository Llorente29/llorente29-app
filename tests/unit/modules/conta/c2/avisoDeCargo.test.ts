// C2 · El aviso de cargo (supabase/functions/_shared/cobro/avisoDeCargo.ts): asunto, bloque de pendiente solo si hay deuda, retención
// solo si la nota la lleva, cuadre de la nota y cerrojo de la empresa. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { asuntoAviso, avisoRealAbierto, cantidadYPrecio, componerAvisoDeCargo, errorDeCuadre, type DatosAviso } from '../../../../../supabase/functions/_shared/cobro/avisoDeCargo'

const base: DatosAviso = {
  empresa: 'Despacho Demo', firma: 'Ana Demo', actividad: 'Asesoría', telefonos: '600 000 000', correoContacto: 'demo@ejemplo.test', direccion: 'Calle Falsa 1 · Madrid',
  color: '#17324A', logo: 'cid:logo', lugar: 'Madrid', hoy: '2026-12-29', numero: 'NC-2027-00041', mes: '2027-01',
  cliente: { nombre: 'Ana Prueba Ruiz', nif: '00000000T', atencion: null, primerNombre: null }, trato: 'tu',
  lineas: [{ texto: 'Asesoría fiscal', cantidad: 1, precioCent: 5000, importeCent: 5000 }, { texto: 'Gestión laboral', cantidad: 1, precioCent: 1500, importeCent: 1500 }],
  fiscal: { baseCent: 6500, ivaCent: 1365, retencionCent: 975, retencionPct: 15, ivaPct: 21 }, totalCent: 6890, cargoEl: '2027-01-05', cuentaFinal: '00',
  pendientes: [], recargo: null,
  pago: { domiciliacion: true, transferencia: true, iban: 'ES0000000000000000000000', titular: 'Despacho Demo', tarjeta: false, bizum: false, enlace: null },
}

describe('C2 · aviso de cargo', () => {
  it('el asunto lleva mes, número y total; con deuda, también lo pendiente', () => {
    expect(asuntoAviso(base)).toBe('Aviso de cargo de enero 2027 · NC-2027-00041 · 68,90 €')
    const con = { ...base, pendientes: [{ concepto: 'NC-2026-00176 · Diciembre 2026', situacion: 'Recibo devuelto el 07/12', importeCent: 16940 }], recargo: { n: 1, importeCent: 200 } }
    expect(asuntoAviso(con)).toBe('Aviso de cargo de enero 2027 · NC-2027-00041 · 68,90 € (y 171,40 € pendientes)')
  })
  it('sin deuda, el bloque «pendiente» no sale; con retención, sale la línea', () => {
    const c = componerAvisoDeCargo(base)
    expect(c.html).not.toContain('TOTAL PENDIENTE')
    expect(c.texto).not.toContain('pendiente')
    expect(c.html).toContain('Retención IRPF 15 %')
    expect(c.html).toContain('TOTAL A CARGAR')
    expect(c.html).toContain('Este documento no es una factura')
    expect(c.html).toContain('Hola:')
    expect(c.texto).toContain('Concepto: NC-2027-00041')
  })
  it('con deuda, nota a nota con su recargo y el total del aviso', () => {
    const c = componerAvisoDeCargo({ ...base, trato: 'vosotros', pendientes: [{ concepto: 'NC-2026-00176 · Diciembre 2026', situacion: 'Recibo devuelto el 07/12', importeCent: 16940 }], recargo: { n: 1, importeCent: 200 } })
    expect(c.html).toContain('TOTAL PENDIENTE')
    expect(c.html).toContain('171,40 €')
    expect(c.html).toContain('Total de este aviso: 240,30 €')
    expect(c.html).toContain('Estimados clientes:')
  })
  it('sin retención, la línea no sale; sin domiciliación, no promete cargo', () => {
    const c = componerAvisoDeCargo({ ...base, fiscal: { ...base.fiscal!, retencionCent: 0 }, totalCent: 7865, pago: { ...base.pago, domiciliacion: false } })
    expect(c.html).not.toContain('Retención')
    expect(c.texto).not.toContain('La cargaremos')
  })
  it('un texto con «<» no rompe el HTML', () => {
    expect(componerAvisoDeCargo({ ...base, cliente: { ...base.cliente, nombre: 'A <b>B' } }).html).toContain('A &lt;B&gt;B')
  })
  it('cuadre: líneas = base y base + IVA − retención = total; si no, no sale', () => {
    expect(errorDeCuadre(base)).toBeNull()
    expect(errorDeCuadre({ ...base, totalCent: 6900 })).toMatch(/pide/)
    expect(errorDeCuadre({ ...base, lineas: [base.lineas[0]] })).toMatch(/base de la nota/)
    expect(errorDeCuadre({ ...base, numero: 'X-1' })).toMatch(/número/)
    expect(errorDeCuadre({ ...base, lineas: [] })).toMatch(/sin líneas|no tiene líneas/)
  })
  it('cantidad y precio de «18 × 24,20 €»; si no cuadra, 1 × importe', () => {
    expect(cantidadYPrecio('18 × 24,20 €', 43560)).toEqual({ cantidad: 18, precioCent: 2420 })
    expect(cantidadYPrecio('18 × 24,20 €', 40000)).toEqual({ cantidad: 1, precioCent: 40000 })
    expect(cantidadYPrecio(null, 5000)).toEqual({ cantidad: 1, precioCent: 5000 })
  })
  it('el cerrojo de la empresa: solo las del secreto', () => {
    expect(avisoRealAbierto(null, 'abc')).toBe(false)
    expect(avisoRealAbierto('ABC, def', 'abc')).toBe(true)
    expect(avisoRealAbierto('def', 'abc')).toBe(false)
  })
})
