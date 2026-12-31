// tests/unit/modules/conta/notificaciones/respuesta.test.ts
//
// REQ1 · Qué se acepta de la lectura y del borrador, qué se le da a la IA, qué dice la pantalla y que nada se envía. Todo inventado.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { aceptarBorrador, aceptarLectura, ESQUEMA_BORRADOR, ESQUEMA_LECTURA, resumenDelExpediente, type Expediente as ExpedienteIa } from '../../../../../supabase/functions/conta-cyn-respuesta/escribir'
import { desdeQueSeRecibe, noPideNada, ordenar, plazo, plazoInicial, type Notificacion } from '@/modules/conta/notificaciones/modelo'
import { filasExcel, frasePedidas, frasePeriodo, nombrePedida, paraBajar, sinDatos, trabajando, type Expediente, type FacturaLibro, type Respuesta } from '@/modules/conta/notificaciones/respuesta/modelo'

const HOY = new Date('2026-12-30T12:00:00Z')

describe('la lectura', () => {
  it('limpia periodos, fechas, importes y años que no valen', () => {
    const l = aceptarLectura({ modelo: '303', ejercicio: 2025, periodos: ['1t', '3', '13', '1T'], pide: [' Las facturas ', '', 4], facturas: [{ numero: 'INV-1', fecha: '2025-13-40', importe: '3' }, {}],
      importes: [{ concepto: 'Cuota', importe: 12.5, casilla: '45', declarado: 20, comprobado: 7.5 }, { concepto: 'Sin importe' }], embargo: { que: 'raro', importe: 5 } }, HOY)
    expect(l).toMatchObject({ ejercicio: 2025, periodos: ['1T', '03'], pide: ['Las facturas'], embargo: { que: 'otro', importe: 5 } })
    expect(l.facturas).toEqual([{ numero: 'INV-1', nif: null, nombre: null, fecha: null, importe: null, sentido: null }])
    expect(l.importes).toHaveLength(1)
    expect(aceptarLectura({ ejercicio: 2050 }, HOY).ejercicio).toBeNull()
    expect(aceptarLectura(null, HOY)).toMatchObject({ periodos: [], facturas: [], embargo: null })
  })
  it('un borrador vacío o de dos palabras no vale', () => {
    expect(aceptarBorrador({ borrador: 'Hola', faltan: [] })).toBeNull()
    expect(aceptarBorrador({ borrador: 'EXPONE '.repeat(20), faltan: ['Una', 3] })).toMatchObject({ faltan: ['Una'] })
  })
})

describe('el molde que se manda a la IA', () => {
  it('lo acepta la API: pocos valores con null, ningún enum con null y todo cerrado', () => {
    let nulos = 0
    const mirar = (x: unknown): void => {
      if (!x || typeof x !== 'object') return
      const o = x as Record<string, unknown>
      if (Array.isArray(o.type) || 'anyOf' in o) { nulos++; expect(o).not.toHaveProperty('enum') }
      if (o.type === 'object') { expect(o.additionalProperties).toBe(false); expect(o.required).toEqual(Object.keys(o.properties as object)) }
      Object.values(o).forEach(mirar)
    }
    mirar(ESQUEMA_LECTURA); mirar(ESQUEMA_BORRADOR)
    expect(nulos).toBeLessThanOrEqual(16)
  })
  it('los textos vacíos y el embargo en lista se guardan como siempre', () => {
    const l = aceptarLectura({ modelo: '', embargo: [{ deudor: 'Deudor Inventado', deudor_nif: '', que: 'creditos', importe: 5, diligencia: '' }], facturas: [{ numero: 'INV-1', sentido: 'no_dice', nif: '' }] }, HOY)
    expect(l).toMatchObject({ modelo: null, embargo: { deudor: 'Deudor Inventado', deudor_nif: null, que: 'creditos' }, facturas: [{ numero: 'INV-1', sentido: null, nif: null }] })
    expect(aceptarLectura({ embargo: [] }, HOY).embargo).toBeNull()
  })
})

describe('desde cuándo se cuenta el plazo de la carta', () => {
  it.each(['15 días hábiles, contados a partir del día siguiente al de la notificación de esta propuesta', 'Un mes desde la recepción', '10 días hábiles', 'Diez días a contar desde el siguiente al de su notificación',
    'Si se recibe en la primera quincena del mes, hasta el día 20 del mismo mes. Recurso o reclamación: un mes desde el día siguiente a la recepción.'])('desde que se recibe: %s', (t) => { expect(desdeQueSeRecibe(t)).toBe(true) })
  it.each(['Tres meses desde que terminó la segunda fase', '10 días antes de la fecha de la comparecencia', 'Un mes a partir del pago', 'Dos meses tras la finalización de las obras. Recurso: un mes desde la notificación.'])('desde otra cosa, no se propone: %s', (t) => { expect(desdeQueSeRecibe(t)).toBe(false) })
})

describe('las que no piden nada', () => {
  const n = (x: Partial<Notificacion>) => ({ id: 'a', origen: 'correo', tipo: 'otra', estado: 'por_revisar', propuesta: null, detalle: 'Tarjeta inventada', puesta_at: '2026-12-30T08:00:00Z', abrir_hasta: '2027-01-09T08:00:00Z', abierta_at: null, plazo_hasta: null, ...x }) as Notificacion
  it('solo las comunicaciones leídas y sin plazo; van detrás y no meten prisa', () => {
    expect(noPideNada(n({}))).toBe(true)
    for (const x of [{ tipo: 'embargo' }, { origen: 'manual' }, { propuesta: { plazo: 'Un mes' } }, { propuesta: { hasta: '2027-01-10' } }, { detalle: 'Sumied no ha podido leer el documento' }]) expect(noPideNada(n(x as Partial<Notificacion>))).toBe(false)
    expect(plazo(n({}), HOY)).toMatchObject({ texto: 'Compruébala', prisa: 'duda' })
    expect(plazoInicial(n({}), '2026-12-30').sin).toBe(true)
    expect(plazoInicial(n({ tipo: 'sancion' }), '2026-12-30').sin).toBe(false)
    expect(plazoInicial(n({ tipo: 'sancion' }), '2027-01-08').abierta).toBe('2026-12-30')
    expect(ordenar([n({}), n({ id: 'b', tipo: 'sancion', puesta_at: '2026-12-01T08:00:00Z' })]).map((x) => x.id)).toEqual(['b', 'a'])
  })
})

const factura = (x: Partial<FacturaLibro>): FacturaLibro => ({ periodo: '1T', libro: 'recibida', numero: 'INV-1', fecha: '2025-02-10', nombre: 'Proveedor Inventado', nif: 'B00000011', base: 100, tipo: 21, cuota: 21, deducible: 21, origen: 'supplier_invoice', origen_id: 'a', documento: true, ...x })
const exp = (x: Partial<Expediente> = {}): Expediente => ({ empresa: { id: 'e', account_id: 'c', nombre: 'Bar Inventado SL', nif: 'B00000000' }, ejercicio: 2025, periodos: [], pedidas: [],
  facturas: [factura({}), factura({ numero: 'INV-2', origen_id: 'b' }), factura({ numero: 'INV-3', origen_id: 'd', documento: false }), factura({ libro: 'emitida', origen_id: 'z' })], ...x })
const pedida = { numero: 'inv 2', nif: null, nombre: null, fecha: null, importe: 21, sentido: null, esta: true, documento: true, cuota_libro: 21 } as const

describe('lo que se le da a la IA', () => {
  it('las que pide la carta, o las mayores; nunca el libro entero', () => {
    const muchas = Array.from({ length: 300 }, (_, i) => factura({ numero: `N${i}`, cuota: i }))
    const r = resumenDelExpediente(exp({ facturas: muchas }) as ExpedienteIa) as { mayores_facturas: { cuota: number }[]; facturas_en_los_libros: number }
    expect(r.facturas_en_los_libros).toBe(300)
    expect(r.mayores_facturas).toHaveLength(40)
    expect(r.mayores_facturas[0].cuota).toBe(299)
    expect(resumenDelExpediente(exp({ pedidas: [pedida] }) as ExpedienteIa)).not.toHaveProperty('mayores_facturas')
    expect(resumenDelExpediente({ empresa: null })).toHaveProperty('libros')
  })
})

describe('lo que dice la pantalla', () => {
  it('el periodo, con y sin 303', () => {
    const libro = { emitidas: 1, repercutido: 210, recibidas: 12, soportado: 63, deducible: 63, sin_documento: 3 }
    expect(frasePeriodo({ periodo: '1T', declaracion: { estado: 'filed', presentado_at: '2025-04-20T10:00:00Z', csv: null, resultado: null, importe: 1234.5 }, libro }).replace(/\u00a0/g, ' '))
      .toBe('1T: 303 presentado el 20/04/2025, 1.234,50 €. En el libro, 1 emitida y 12 recibidas (3 sin documento).')
    expect(frasePeriodo({ periodo: '2T', declaracion: null, libro: { ...libro, emitidas: 0, recibidas: 0 } })).toBe('2T: sin 303 en Sumied. El libro no tiene facturas.')
  })
  it('sin nada en los libros, se dice una vez', () => {
    const libro = { emitidas: 0, repercutido: 0, recibidas: 0, soportado: 0, deducible: 0, sin_documento: 0 }
    expect(sinDatos(exp({ periodos: [{ periodo: '1T', declaracion: null, libro }] }))).toBe(true)
    expect(sinDatos(exp({ periodos: [{ periodo: '1T', declaracion: null, libro }, { periodo: '2T', declaracion: null, libro: { ...libro, recibidas: 1 } }] }))).toBe(false)
  })
  it('las que nombra la carta y las que faltan', () => {
    expect(frasePedidas(exp())).toBeNull()
    expect(frasePedidas(exp({ pedidas: [pedida] }))).toBe('La carta nombra 1 factura: todas están en los libros.')
    expect(frasePedidas(exp({ pedidas: [pedida, { ...pedida, esta: false }, { ...pedida, documento: false }] }))).toBe('La carta nombra 3 facturas: 2 en los libros y 1 sin encontrar; 1 sin documento guardado.')
    expect(nombrePedida({ ...pedida, fecha: '2025-02-10' }).replace(/\u00a0/g, ' ')).toBe('inv 2 · 10/02/2025 · 21,00 €')
  })
  it('baja solo las que pide; si no nombra ninguna, las recibidas con documento', () => {
    expect(paraBajar(exp())).toEqual(['a', 'b'])
    expect(paraBajar(exp({ pedidas: [pedida] }))).toEqual(['b'])
    expect(paraBajar(exp({ pedidas: [{ ...pedida, esta: false }] }))).toEqual([])
    expect(filasExcel(exp(), 'recibida')).toHaveLength(4)
  })
  it('se relee sola mientras trabaja, y para si no se ha podido leer', () => {
    const r = (l: string | null, b: string | null) => ({ lectura: l && { estado: l }, respuesta: b && { estado: b }, expediente: { empresa: null } }) as unknown as Respuesta
    expect(trabajando(r('pendiente', 'pendiente'))).toBe(true)
    expect(trabajando(r('lista', 'pendiente'))).toBe(true)
    expect(trabajando(r('error', 'pendiente'))).toBe(false)
    expect(trabajando(r('lista', 'lista'))).toBe(false)
    expect(trabajando(undefined)).toBe(false)
  })
})

describe('no envía nada', () => {
  it('la función solo habla con la base, el almacén y la IA', () => {
    const codigo = readFileSync('supabase/functions/conta-cyn-respuesta/index.ts', 'utf8').replace(/^\s*\/\/.*$/gm, '')
    expect(codigo).not.toMatch(/\bfetch\(|gmail|resend|whatsapp|correo_poner|mandar/i)
    expect([...codigo.matchAll(/'(conta_[a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual(['conta_cyn_lectura_guardar', 'conta_cyn_lectura_guardar', 'conta_cyn_lectura_repescar', 'conta_cyn_respuesta_guardar', 'conta_cyn_respuesta_guardar', 'conta_cyn_respuesta_repasar', 'conta_cyn_respuesta_toca'])
  })
})
