// C2 · El aviso de cargo (supabase/functions/_shared/cobro/avisoDeCargo.ts): asunto, bloque de pendiente solo si hay deuda, retención
// solo si la nota la lleva, cuadre de la nota y cerrojo de la empresa. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { asuntoAviso, avisoRealAbierto, cantidadYPrecio, componerAvisoDeCargo, domiciliacionEnUso, errorDeCuadre, fechaDeCargo, lineaAparte, type DatosAviso } from '../../../../../supabase/functions/_shared/cobro/avisoDeCargo'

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
    expect(c.html).not.toContain('modelo 111')
    expect(c.html).toContain('TOTAL A CARGAR')
    expect(c.html).toContain('Este documento no es una factura')
    expect(c.html).toContain('Hola:')
    expect(c.texto).not.toContain('Transferencia')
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
    expect(c.texto).toContain('Concepto: NC-2027-00041')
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

describe('C2 · domiciliación en el aviso de cargo', () => {
  const catalogo = (x: Record<string, unknown>) => ({ formas: [{ forma: 'domiciliacion', encendida: true, en_aviso: false, estado: 'lista', ...x }] })
  it('sale aunque «En el aviso» esté apagado (así viene de serie)', () => {
    expect(domiciliacionEnUso(catalogo({}))).toBe(true)
  })
  it('apagada, en pruebas o sin catálogo, no', () => {
    expect(domiciliacionEnUso(catalogo({ encendida: false }))).toBe(false)
    expect(domiciliacionEnUso(catalogo({ estado: 'pruebas' }))).toBe(false)
    expect(domiciliacionEnUso(null)).toBe(false)
  })
})

describe('C2 · la cuota es por los servicios del mes anterior (Julio, 22/12)', () => {
  it('la entrada, la cabecera y el vencimiento; el asunto no cambia', () => {
    const c = componerAvisoDeCargo(base)
    expect(c.texto).toContain('Te enviamos el detalle de tu cuota mensual por los servicios de diciembre de 2026, que vence el 5 de enero de 2027. La cargaremos ese día en tu cuenta terminada en ****00.')
    expect(c.html).toContain('Servicios de diciembre 2026 · NC-2027-00041')
    expect(c.asunto).toContain('Aviso de cargo de enero 2027')
  })
  it('a vosotros y sin domiciliación no se promete cargo', () => {
    const c = componerAvisoDeCargo({ ...base, trato: 'vosotros', pago: { ...base.pago, domiciliacion: false } })
    expect(c.texto).toContain('Os enviamos el detalle de vuestra cuota mensual por los servicios de diciembre de 2026, que vence el 5 de enero de 2027.')
    expect(c.texto).not.toContain('cargaremos')
  })
  it('con extra, suelto o anual no se presenta todo como servicios del mes anterior', () => {
    const otro = { ...base.lineas[1], aparte: true }
    const mixto = componerAvisoDeCargo({ ...base, lineas: [base.lineas[0], otro] })
    expect(mixto.texto).toContain('y los demás conceptos que se indican. El total vence el 5 de enero de 2027. Lo cargaremos ese día')
    expect(mixto.html).toContain('Facturación de enero 2027')
    const solo = componerAvisoDeCargo({ ...base, lineas: [otro] })
    expect(solo.texto).toContain('Te enviamos el detalle de lo que vence el 5 de enero de 2027. Lo cargaremos ese día')
    expect(solo.texto).not.toContain('servicios de')
  })
})

describe('C2 · qué líneas van aparte y qué día se carga', () => {
  it('extra, suelto y anual no son servicios del mes anterior; la cuota mensual sí', () => {
    const sueltos = new Set(['s1'])
    expect(lineaAparte({ asignacionId: 'x', extraId: 'e1' }, sueltos)).toBe(true)
    expect(lineaAparte({ asignacionId: 'linea:s1' }, sueltos)).toBe(true)
    expect(lineaAparte({ asignacionId: 'a', cuenta: '120,00 € al año, se cobra en enero' }, sueltos)).toBe(true)
    expect(lineaAparte({ asignacionId: 'a', cuenta: '50,00 €' }, sueltos)).toBe(false)
  })
  it('manda el día propio del cliente, recortado al fin de mes; sin él, la fecha común', () => {
    expect(fechaDeCargo('2027-01', 11, '2027-01-04')).toBe('2027-01-11')
    expect(fechaDeCargo('2027-02', 31, '2027-02-04')).toBe('2027-02-28')
    expect(fechaDeCargo('2027-01', 0, '2027-01-04')).toBe('2027-01-04')
  })
})

describe('C2 · domiciliado con deuda anterior', () => {
  it('el cargo no incluye lo pendiente y se dice; sin ofrecer transferencia', () => {
    const c = componerAvisoDeCargo({ ...base, pendientes: [{ concepto: 'Diciembre 2026', situacion: 'Recibo devuelto el 07/12', importeCent: 6890 }] })
    expect(c.texto).toContain('no tienes que hacer nada por esta nota')
    expect(c.texto).toContain('Lo pendiente no va incluido en este cargo')
    expect(c.texto).not.toContain('Transferencia')
  })
})

// PAU1 (24/12) · El correo único: el aviso explica la pausa de GoCardless. Texto aprobado por Julio, letra por letra.
describe('PAU1 · el aviso explica la pausa de GoCardless', () => {
  const TU = 'Desde enero, el cargo de tu cuota lo hacemos directamente nosotros. Por eso vas a recibir de GoCardless un correo diciendo que tu suscripción se ha puesto en pausa (uno por cada cuota, si tienes varias) y otro con tu próximo pago. Son por este cambio: no tienes que hacer nada, y se carga en la misma cuenta de siempre.'
  const VOSOTROS = 'Desde enero, el cargo de vuestra cuota lo hacemos directamente nosotros. Por eso vais a recibir de GoCardless un correo diciendo que vuestra suscripción se ha puesto en pausa (uno por cada cuota, si tenéis varias) y otro con vuestro próximo pago. Son por este cambio: no tenéis que hacer nada, y se carga en la misma cuenta de siempre.'
  it('de tú y de vosotros, en el texto y en el HTML, antes del detalle', () => {
    for (const [trato, parrafo] of [['tu', TU], ['vosotros', VOSOTROS]] as const) {
      const c = componerAvisoDeCargo({ ...base, trato, sePausa: true })
      for (const cuerpo of [c.texto, c.html]) {
        expect(cuerpo.split(parrafo)).toHaveLength(2)
        expect(cuerpo.toUpperCase().indexOf('DICIEMBRE 2026 · NC-')).toBeGreaterThan(cuerpo.toUpperCase().indexOf(parrafo.toUpperCase()))
      }
    }
  })
  it('sin suscripción que pausar, el correo es el de siempre, byte a byte', () => {
    expect(componerAvisoDeCargo({ ...base, sePausa: false })).toEqual(componerAvisoDeCargo(base))
    expect(componerAvisoDeCargo(base).texto).not.toContain('GoCardless')
  })
  // PAU2 (29/12) · Julio: «este es un correo de avisar del cambio de gocardless, ¿qué tiene que ver los recobros?»
  it('a quien debe le llega el mismo correo que a quien no debe: ni deuda, ni recargo, ni en el asunto', () => {
    const deuda = { pendientes: [{ concepto: 'Cuota por servicios de noviembre 2026', situacion: 'Recibo devuelto el 10/12', importeCent: 5300 }], recargo: { n: 1, importeCent: 200 } }
    for (const trato of ['tu', 'vosotros'] as const) {
      const c = componerAvisoDeCargo({ ...base, ...deuda, trato, sePausa: true })
      expect(c).toEqual(componerAvisoDeCargo({ ...base, trato, sePausa: true }))
      expect(c.asunto).toBe('Aviso de cargo de enero 2027 · NC-2027-00041 · 68,90 €')
      for (const parte of [c.asunto, c.texto, c.html]) expect(parte).not.toMatch(/pendiente|recargo|devuel|por esta nota|total de este aviso/i)
    }
    // Los meses siguientes, sin cambio que contar, el aviso es el de siempre.
    expect(componerAvisoDeCargo({ ...base, ...deuda, sePausa: false }).asunto).toContain('(y 55,00 € pendientes)')
  })
  it('nunca en un trabajo extra ni si no se le carga en cuenta', () => {
    expect(componerAvisoDeCargo({ ...base, sePausa: true, extra: { concepto: 'Alta' } }).html).not.toContain('GoCardless')
    expect(componerAvisoDeCargo({ ...base, sePausa: true, pago: { ...base.pago, domiciliacion: false } }).texto).not.toContain('GoCardless')
  })
})
