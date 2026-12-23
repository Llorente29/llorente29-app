// tests/unit/modules/conta/conector/correoCobro.test.ts
//
// IAN2 · El correo de cobro pendiente: las cuentas las hace Sumied y cuadran al céntimo, lo que ya se cobra solo no se pide, y lo
// que solo es para el despacho no se cuela en el correo. Todo con datos inventados.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONSULTAS } from '../../../../../supabase/functions/_shared/conector/mcp.ts'
import { cuentaDeEmpresa, filasDeFactura, textoCorreo, type EmpresaCorreo, type FacturaPendiente, type MaterialCorreo } from '../../../../../supabase/functions/_shared/conector/correoCobro.ts'
import { PETICIONES } from '@/modules/conta/conector/peticiones'

const C = '1a020000-0000-4000-8000-000000000001'
const HOY = '2026-12-22'
const factura = (m: Partial<FacturaPendiente> = {}): FacturaPendiente => ({
  id: 'f', numero: 'F-9', fecha: '2026-12-10', borrador: false, total_cent: 16100, pendiente_cent: 16100, retencion_cent: 0, recargo_cent: 0,
  lineas: [{ concepto: 'Honorarios de constitución', cent: 12100, con_iva: true }], suplidos: [{ concepto: 'Notaría', cent: 4000 }], por: null, ...m,
})
const empresa = (m: Partial<EmpresaCorreo> = {}): EmpresaCorreo => ({
  company_id: 'e', empresa: 'Asesoría Ejemplo', hoy: HOY, desde: '2026-11-01', cuotas: [], cobros_sin_cuota: [], ajustes: { recargo_cent: 200 },
  iban: 'ES00 0000 0000 0000 0000 0000', facturas: [factura()], extras: [], entregas: [], ...m,
})
const material = (m: Partial<MaterialCorreo> = {}): MaterialCorreo => ({
  cliente: 'Sociedad Inventada SL', correo: 'cliente@ejemplo.invalid',
  tramites: [{ titulo: 'Alta censal', paso: 'Acabado', hecho: true, puntos: [] }, { titulo: 'Constitución', paso: 'Notaría', hecho: false, puntos: [{ texto: 'Reserva del nombre', hecho: true }] }],
  empresas: [empresa({ entregas: [{ concepto: 'Constitución', fecha: '2026-12-01', cent: 6000, via: 'bizum' }] })], ...m,
})
const firma = { texto: '{nombre}\n{cargo}\nAsesoría Ejemplo', activa: true, nombre: 'Persona Ejemplo', cargo: null }
const correo = (m: Partial<MaterialCorreo> = {}) => textoCorreo(material(m), C, new Map(), firma, HOY)
/** Lo que va dentro del correo, sin lo que es para la persona. */
const cuerpo = (t: string) => t.split('\n---')[1]
const suma = (f: FacturaPendiente) => filasDeFactura(f).reduce((t, x) => t + x.cent, 0)

describe('las filas de una factura suman su pendiente', () => {
  it('con cobro parcial, retención y recargo', () => {
    expect(filasDeFactura(factura()).map((f) => f.concepto)).toEqual(['Suplido: Notaría', 'Honorarios de constitución (IVA incluido)'])
    for (const f of [factura(), factura({ pendiente_cent: 10000 }), factura({ total_cent: 14600, pendiente_cent: 14600, retencion_cent: 1500 }), factura({ total_cent: 16620, pendiente_cent: 16620, recargo_cent: 520 })])
      expect(suma(f)).toBe(f.pendiente_cent)
    expect(filasDeFactura(factura({ pendiente_cent: 10000 })).at(-1)).toEqual({ concepto: 'Ya pagado o abonado de la factura F-9', cent: -6100 })
  })
  it('si las líneas no cuadran con el total, una sola fila con lo pendiente', () => {
    expect(filasDeFactura(factura({ total_cent: 16200, pendiente_cent: 16200 }))).toEqual([{ concepto: 'Factura F-9, pendiente', cent: 16200 }])
  })
})

describe('la cuenta de una empresa', () => {
  it('factura + recibo devuelto + recargo − entregas', () => {
    const cuota = { gc_id: 'PM1', recibo_id: null, party_id: C, cliente: 'X', mes: '2026-11', estado_gc: 'failed', fecha: '2026-11-05', devuelto_el: '2026-11-08', cent: 9000 }
    const c = cuentaDeEmpresa(empresa({ cuotas: [cuota], entregas: [{ concepto: 'x', fecha: '2026-12-01', cent: 6000, via: 'bizum' }] }), C)
    expect(c.totalCent).toBe(16100 + 9000 + 200)
    expect(c.pendienteCent).toBe(c.totalCent - 6000)
    expect(c.referencia).toBe('F-9')
  })
  it('lo que ya se cobra solo no se pide, y se dice', () => {
    const c = cuentaDeEmpresa(empresa({ facturas: [factura({ por: 'recibo' }), factura({ numero: 'F-10', por: 'remesa' })], extras: [{ concepto: 'Renta', mes: '2027-01', cent: 6050 }] }), C)
    expect([c.totalCent, c.filas.length, c.referencia]).toEqual([0, 0, null])
    expect(c.avisos).toEqual([
      'La factura F-9 (161,00 €) no está en el correo: se cobra con su recibo.',
      'La factura F-10 (161,00 €) no está en el correo: está en una remesa en marcha.',
      '«Renta» (60,50 €) no está en el correo: entra en su nota de 01/2027.',
    ])
  })
})

describe('el correo', () => {
  it('trámites, tabla, entregas, pendiente, cuenta y firma', () => {
    const t = cuerpo(correo())
    for (const x of ['✓ Alta censal\n◷ Constitución: Notaría\n   ✓ Reserva del nombre', '| Suplido: Notaría | 40,00 € |', '| **Total** | **161,00 €** |',
      '| Entrega a cuenta del 01/12/2026, Bizum: Constitución | −60,00 € |', '| **Pendiente de pago** | **101,00 €** |',
      'Por transferencia a Asesoría Ejemplo, cuenta ES00 0000 0000 0000 0000 0000. En el concepto pon «F-9».', 'Un saludo,\nPersona Ejemplo\nAsesoría Ejemplo']) expect(t).toContain(x)
    expect(correo()).toContain('Para: cliente@ejemplo.invalid\nAsunto: Pendiente de pago a 22/12/2026, Sociedad Inventada SL')
  })
  it('los avisos van fuera del correo', () => {
    const t = correo({ correo: null, empresas: [empresa({ iban: null, facturas: [factura({ borrador: true, numero: null })], entregas: [{ concepto: 'x', fecha: '2026-12-01', cent: 100, via: 'bizum' }], cobros_sin_cuota: [{ party_id: C, via: 'bizum', fecha: '2026-12-01', cent: 100 }] })] })
    const [, aparte] = t.split('Para la persona del despacho')
    for (const x of ['aún no es una factura emitida', 'no la restes dos veces', 'no tiene correo en su ficha', 'no sabe en qué cuenta cobra']) {
      expect(aparte).toContain(x)
      expect(cuerpo(t)).not.toContain(x)
    }
    expect(cuerpo(t)).toContain('En el concepto pon «Sociedad Inventada SL»')
  })
  it('si no debe nada, no hay correo; si ha entregado de más, se dice', () => {
    expect(correo({ empresas: [] })).toContain('no tiene nada pendiente de pedirle')
    const t = correo({ empresas: [empresa({ entregas: [{ concepto: 'x', fecha: '2026-12-01', cent: 20000, via: 'efectivo' }] })] })
    expect(t).toContain('Ha entregado a Asesoría Ejemplo 39,00 € más de lo que debe.')
    expect(t).not.toContain('Asunto:')
  })
  it('con dos empresas, cada una con su cuenta y su total', () => {
    const t = cuerpo(correo({ empresas: [empresa(), empresa({ company_id: 'e2', empresa: 'Laboral Ejemplo' })] }))
    expect(t).toContain('Lo que queda por pagar a Asesoría Ejemplo')
    expect(t).toContain('Lo que queda por pagar a Laboral Ejemplo')
  })
  it('un DNI escrito en un concepto sale tapado, y una barra no parte la tabla', () => {
    const t = correo({ empresas: [empresa({ facturas: [factura({ suplidos: [{ concepto: 'Tasa | 12345678Z', cent: 4000 }] })] })] })
    expect(t).toContain('Suplido: Tasa / [DNI]')
  })
})

describe('«Qué puedo pedir» y la base', () => {
  it('una petición por cada consulta del conector, ni una más', () => {
    expect(PETICIONES.map((p) => p.id).sort()).toEqual(CONSULTAS.map((c) => c.name).sort())
  })
  it('la vuelta atrás quita la tabla y las funciones de la tanda', () => {
    const lee = (p: string) => readFileSync(resolve(__dirname, '../../../../..', p), 'utf8')
    const sql = lee('supabase/migrations/20261222T0330_ian2_correo_cobro.sql'), vuelta = lee('supabase/vuelta-atras/20261222T0330_ian2_correo_cobro.down.sql')
    const fs = [...sql.matchAll(/create or replace function public\.([a-z_]+)\(/g)].map((m) => m[1])
    expect(fs).toHaveLength(3)
    for (const f of fs) expect(vuelta, f).toContain(`drop function if exists public.${f}(`)
    expect(vuelta).toContain('drop table if exists public.conta_cobro_entrega_cuenta;')
  })
})

describe('TE3e · un extra que no va en la nota del mes', () => {
  it('dice que va aparte o por enlace, no «entra en su nota»', () => {
    const c = cuentaDeEmpresa(empresa({ facturas: [], extras: [{ concepto: 'Aparte', mes: '2027-01', cent: 100, como: 'aparte' }, { concepto: 'Web', mes: '2027-02', cent: 200, como: 'enlace' }] }), C)
    expect(c.avisos).toEqual([
      '«Aparte» (1,00 €) no está en el correo: se cobra aparte, con su propia nota.',
      '«Web» (2,00 €) no está en el correo: se paga con su enlace de pago.',
    ])
  })
})
