import { describe, expect, it } from 'vitest'
import { argumentosDelFiltro, ayudaDelDocumento, documentosDe, filtrarSerie, numeroQueSeVe, puedeBorrar, queHaceElBorrado, vecinos } from '../../../src/modules/conta/nucleo/serie/serie'
import { elMovimientoDelTicket, motivoTicket, seOfreceTicket } from '../../../src/modules/conta/nucleo/serie/ticket'
import { opcionesDeMas } from '../../../src/modules/conta/nucleo/recibida/contabilizada'

const fila = (numero: number, extra: Record<string, unknown> = {}) => ({ id: `e${numero}`, numero, fecha: '2026-11-0' + (numero % 9 + 1), concepto: `C${numero}`, estado: 'validado',
  origen: 'supplier_invoice', origen_id: `f${numero}`, documento: null, total: 10, erp10_serie: null, erp10_documento: null, ...extra })

describe('E2 · el número que se ve en «Documento»', () => {
  it('con salida a ERP10, el de ERP10 (2/418); sin ella, el de la serie; sin asiento, vacío', () => {
    expect(numeroQueSeVe({ numero: 12, erp10Documento: 418 })).toBe('418')
    expect(numeroQueSeVe({ numero: 12, erp10Documento: null })).toBe('12')
    expect(numeroQueSeVe({ numero: null })).toBe('')
    expect(ayudaDelDocumento({ serie: 2, numero: 12, erp10Serie: '2', erp10Documento: 418 })).toBe('En ERP10, 2/418 (en Sumied, 2/12)')
    expect(ayudaDelDocumento({ serie: 2, numero: null })).toMatch(/Sin número/)
  })
  it('lo de la base, ordenado por número', () => {
    const l = documentosDe([fila(3), fila(1, { erp10_serie: '2', erp10_documento: 416 }), fila(2)])
    expect(l.map((d) => d.numero)).toEqual([1, 2, 3])
    expect(l[0].erp10Documento).toBe(416)
    expect(documentosDe(null)).toEqual([])
  })
})

describe('E2 · ← y → por la serie', () => {
  const l = documentosDe([fila(1), fila(2), fila(5)])
  it('desde el 2: el 1 antes y el 5 después', () => {
    const v = vecinos(l, 2)
    expect(v.antes?.numero).toBe(1); expect(v.despues?.numero).toBe(5)
  })
  it('desde el primero no hay anterior; desde el último no hay siguiente', () => {
    expect(vecinos(l, 1).antes).toBeNull(); expect(vecinos(l, 5).despues).toBeNull()
  })
  it('desde una sin número (por revisar), ← lleva al último', () => {
    expect(vecinos(l, null).antes?.numero).toBe(5); expect(vecinos(l, null).despues).toBeNull()
    expect(vecinos([], 3)).toEqual({ antes: null, despues: null })
  })
})

describe('E2 · Localización de registros', () => {
  it('la lupa, como ERP10: busca en el número (el de ERP10 si salió), la fecha y el concepto', () => {
    const l = documentosDe([fila(1, { concepto: 'HUB STRIPE-1261', erp10_serie: '2', erp10_documento: 418 }), fila(2, { concepto: 'INTERPARKING' })])
    expect(filtrarSerie(l, '418').map((d) => d.numero)).toEqual([1])
    expect(filtrarSerie(l, '2').map((d) => d.numero)).toEqual([2])
    expect(filtrarSerie(l, 'parking').map((d) => d.numero)).toEqual([2])
    expect(filtrarSerie(l, '').length).toBe(2)
  })
  it('por documento, entre dos números', () => {
    expect(argumentosDelFiltro({ por: 'documento', desde: '400', hasta: '420' })).toMatchObject({ docDesde: 400, docHasta: 420, porque: null })
    expect(argumentosDelFiltro({ por: 'documento', desde: '420', hasta: '400' }).porque).toMatch(/mayor/)
    expect(argumentosDelFiltro({ por: 'documento', desde: '4,5', hasta: '' }).porque).toMatch(/entero/)
  })
  it('por fecha', () => {
    expect(argumentosDelFiltro({ por: 'fecha', desde: '2026-11-01', hasta: '2026-11-30' })).toMatchObject({ desde: '2026-11-01', hasta: '2026-11-30', porque: null })
    expect(argumentosDelFiltro({ por: 'fecha', desde: '2026-12-01', hasta: '2026-11-30' }).porque).toMatch(/posterior/)
  })
})

describe('E2 · Borrado, con sus precauciones', () => {
  it('sin motivo, sin «borrar» o con un porqué, no se puede', () => {
    expect(puedeBorrar({ motivo: 'Repetido', palabra: 'borrar', porqueNo: null })).toBe(true)
    expect(puedeBorrar({ motivo: 'Repetido', palabra: 'BORRAR ', porqueNo: null })).toBe(true)
    expect(puedeBorrar({ motivo: ' ', palabra: 'borrar', porqueNo: null })).toBe(false)
    expect(puedeBorrar({ motivo: 'Repetido', palabra: 'si', porqueNo: null })).toBe(false)
    expect(puedeBorrar({ motivo: 'Repetido', palabra: 'borrar', porqueNo: 'Ya está en ERP10 (2/418)' })).toBe(false)
  })
  it('una propuesta se borra; lo contabilizado se anula con su contraasiento', () => {
    expect(queHaceElBorrado('propuesto')).toMatch(/propuesta/)
    expect(queHaceElBorrado('validado')).toMatch(/contraasiento/)
  })
  it('en «Más»: «Borrar su asiento» si lo tiene, y el ticket si no va a nombre de la empresa', () => {
    const ids = (o: Parameters<typeof opcionesDeMas>[0]) => opcionesDeMas(o).map((x) => x.id)
    expect(ids({ modo: 'escribir', aMano: false, hayDocumento: true, porPagar: false, hayAsiento: true, ticket: true })).toEqual(expect.arrayContaining(['borrar', 'ticket']))
    expect(ids({ modo: 'escribir', aMano: false, hayDocumento: true, porPagar: false })).not.toContain('borrar')
  })
})

describe('E2 · el ticket sin nuestro nombre (norma de Julio, 05/12)', () => {
  it('se ofrece si no va a nombre de la empresa y no está contabilizada', () => {
    expect(seOfreceTicket({ caso: 'sin_leer', contabilizada: false, descartada: false })).toBe(true)
    expect(seOfreceTicket({ caso: 'fuera', contabilizada: false, descartada: false })).toBe(true)
    expect(seOfreceTicket({ caso: 'empresa', contabilizada: false, descartada: false })).toBe(false)
    expect(seOfreceTicket({ caso: 'sin_leer', contabilizada: true, descartada: false })).toBe(false)
  })
  it('Interparking: el pago de 1,20 € del mismo día, sin contabilizar', () => {
    const movs = [
      { id: 'm1', fecha: '2026-11-24', importeCent: -120, concepto: 'PK VELAZQUEZ JORG', contabilizado: false },
      { id: 'm2', fecha: '2026-11-24', importeCent: -115, concepto: 'WAYLET', contabilizado: false },
      { id: 'm3', fecha: '2026-09-22', importeCent: -120, concepto: 'otro', contabilizado: false },
    ]
    expect(elMovimientoDelTicket(movs, { fecha: '2026-11-24', totalCent: 120 }).mov?.id).toBe('m1')
  })
  it('sin pago o con dos iguales, no elige: dice por qué', () => {
    expect(elMovimientoDelTicket([], { fecha: '2026-11-24', totalCent: 120 }).porque).toMatch(/No encuentro/)
    const dos = [1, 2].map((i) => ({ id: `m${i}`, fecha: '2026-11-25', importeCent: -120, concepto: 'x', contabilizado: false }))
    expect(elMovimientoDelTicket(dos, { fecha: '2026-11-24', totalCent: 120 }).porque).toMatch(/Hay 2/)
    expect(elMovimientoDelTicket([{ ...dos[0], contabilizado: true }], { fecha: '2026-11-24', totalCent: 120 }).mov).toBeNull()
  })
  it('el motivo con el que se aparta la recibida', () => {
    expect(motivoTicket('62900023', { fecha: '2026-11-24' })).toMatch(/62900023, 24\/11\/2026/)
  })
})
