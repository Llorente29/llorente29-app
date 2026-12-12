// tests/unit/modules/conta/k11b/fichaErp10.test.ts
//
// K11b · Lo que calcula la recibida copiada de ERP10: la suma de control de las contrapartidas, las filas de «Pago
// factura» con lo pendiente, la visualización del asiento y la cuadrícula del IVA. Importes de la maqueta 18b y de la
// prueba de staging del K10c (121 en 60 + 61).

import { describe, expect, it } from 'vitest'
import { aVisual, cambioDeLinea, conIvaDeducible, cuadriculaIva, filasDePago, letrasDeLaColumna, otraLinea, otroPago, pagoPorHacer, rotuloDeLaSuma, sumaDeContrapartidas, vistaAnalitica } from '@/modules/conta/nucleo/recibida/fichaErp10'

const cifra = (n: number) => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

describe('K11b · la suma de las contrapartidas contra la base', () => {
  it('las tres líneas de la maqueta 18b cuadran con la base (504,18 + 16,36 − 191,22 = 329,32)', () => {
    const r = sumaDeContrapartidas([504.18, 16.36, -191.22], 329.32)
    expect(r).toEqual({ suma: 329.32, cuadra: true, diferencia: 0 })
    expect(rotuloDeLaSuma(r, cifra)).toEqual({ texto: 'Suma 329,32 · cuadra con la base', motivo: null })
  })
  it('si falta, en ámbar con lo que falta en el motivo; si sobra, lo que pasa', () => {
    expect(rotuloDeLaSuma(sumaDeContrapartidas([100, null], 121), cifra)).toEqual({ texto: 'Suma 100,00 · no cuadra', motivo: 'Faltan 21,00 para llegar a la base.' })
    expect(rotuloDeLaSuma(sumaDeContrapartidas([100, 30], 121), cifra).motivo).toBe('Pasa de la base en 9,00.')
  })
  it('sin errores de coma flotante: 0,1 + 0,2 cuadra con 0,3', () => {
    expect(sumaDeContrapartidas([0.1, 0.2], 0.3).cuadra).toBe(true)
  })
  it('«⊕ otra línea · N líneas» y «⊕ otro pago · N pagos»', () => {
    expect(otraLinea(1)).toBe('otra línea · 1 línea')
    expect(otraLinea(3)).toBe('otra línea · 3 líneas')
    expect(otroPago(2)).toBe('otro pago · 2 pagos')
  })
})

describe('K11b · las filas de «Pago factura» y lo pendiente', () => {
  const pago = (id: string, importe: number, numero: number) => ({ id, fecha: '2026-11-10', importe, cuenta: '55100099', concepto: 'Pago', serie: 4, numero })
  it('sin pagos y por validar: la propuesta del K06 por todo, sin documento ni ámbar', () => {
    const r = filasDePago({ total: 121, pagos: [], propuesta: { cuenta: '57200001', fecha: '2026-11-30', concepto: 'PAGO F-1' }, cifra })
    expect(r.filas).toEqual([{ id: null, ejercicio: '2026', documento: '', cuenta: '57200001', fecha: '2026-11-30', concepto: 'PAGO F-1', importe: 121, serie: 4 }])
    expect(r.ambar).toBe(false)
    expect(r.pendiente).toBe(121)
  })
  it('por validar y con la cuenta vacía (pendiente de pagar): la fila sigue, para escribirla', () => {
    const r = filasDePago({ total: 121, pagos: [], propuesta: { cuenta: '', fecha: '', concepto: '' }, cifra })
    expect(r.filas).toHaveLength(1)
    expect(r.filas[0].cuenta).toBe('')
  })
  it('un pago de 60 de 121: una fila con su número, y lo pendiente (61) en ámbar con su motivo', () => {
    const r = filasDePago({ total: 121, pagos: [pago('p1', 60, 1)], propuesta: null, cifra })
    expect(r.filas.map((f) => [f.id, f.documento, f.importe])).toEqual([['p1', '1', 60]])
    expect(r.pendiente).toBe(61)
    expect(r.ambar).toBe(true)
    expect(r.motivo).toBe('Los pagos suman 60,00: faltan 61,00 para el total de 121,00.')
  })
  it('dos pagos que llegan al total: sin ámbar, y la propuesta ya no sale', () => {
    const r = filasDePago({ total: 121, pagos: [pago('p1', 60, 1), pago('p2', 61, 2)], propuesta: { cuenta: '57200001', fecha: '2026-11-30', concepto: 'x' }, cifra })
    expect(r.filas).toHaveLength(2)
    expect(r.ambar).toBe(false)
    expect(r.pendiente).toBe(0)
  })
})

describe('K11b · la visualización del asiento y la cuadrícula del IVA', () => {
  it('cada línea a su lado, con su importe (el debe y el haber de una misma línea, los dos)', () => {
    expect(aVisual([
      { codigo: '62800003', nombre: 'Teléfono e internet', debe: 52.56, haber: null },
      { codigo: '47200021', nombre: 'H.P. IVA soportado', debe: 11.04, haber: null },
      { codigo: '41000013', nombre: 'Proveedor de Prueba', debe: null, haber: 63.6 },
    ])).toEqual([
      { importe: 52.56, cuenta: '62800003', nombre: 'Teléfono e internet', lado: 'debe' },
      { importe: 11.04, cuenta: '47200021', nombre: 'H.P. IVA soportado', lado: 'debe' },
      { importe: 63.6, cuenta: '41000013', nombre: 'Proveedor de Prueba', lado: 'haber' },
    ])
  })
  it('el IVA, dos tipos por fila y el ⊕ detrás: la segunda fila solo al usar el segundo tipo (Respuesta K11b · 4)', () => {
    expect(cuadriculaIva(['21'])).toEqual([['21', 'mas']])
    expect(cuadriculaIva(['21', '10'])).toEqual([['21', '10'], ['mas', null]])
    expect(cuadriculaIva(['21', '10', '4'])).toEqual([['21', '10'], ['4', 'mas']])
    expect(cuadriculaIva(['21'], false)).toEqual([['21', null]])
    expect(cuadriculaIva([], false)).toEqual([[null, null]])
  })
})

describe('K11b · el IVA deducible en la visualización', () => {
  const l = (codigo: string, debe: number | null, haber: number | null = null) => ({ codigo, debe, haber })
  it('al 50 %: de 21,00 de IVA, 10,50 al 472 y 10,50 al gasto (110,50)', () => {
    expect(conIvaDeducible([l('62800001', 100), l('47200021', 21), l('40000101', null, 121)], 50))
      .toEqual([l('62800001', 110.5), l('47200021', 10.5), l('40000101', null, 121)])
  })
  it('con dos líneas de gasto, repartido por su importe, y la última se queda los céntimos', () => {
    expect(conIvaDeducible([l('62800001', 100), l('60000001', 200), l('47200021', 63.01), l('40000101', null, 363.01)], 0))
      .toEqual([l('62800001', 121), l('60000001', 242.01), l('47200021', 0), l('40000101', null, 363.01)])
  })
  it('al 100 %, tal cual', () => {
    const x = [l('62800001', 100), l('47200021', 21), l('40000101', null, 121)]
    expect(conIvaDeducible(x, 100)).toEqual(x)
  })
})

describe('K11b · el cambio de una línea lleva solo lo que cambia (20261123T1750)', () => {
  // La base (conta_recibida_otros_datos desde la 1750): por línea, la clave que no viene se queda; con null, se borra.
  type Linea = { concepto: string | null; marca: string | null; plataforma: string | null }
  const enLaBase = (antes: Linea, c: ReturnType<typeof cambioDeLinea>): Linea => ({
    concepto: 'concepto' in c ? c.concepto ?? null : antes.concepto,
    marca: 'marca' in c ? c.marca ?? null : antes.marca,
    plataforma: 'plataforma' in c ? c.plataforma ?? null : antes.plataforma,
  })

  it('solo la clave tocada, y null cuando se quita', () => {
    expect(cambioDeLinea(2, { marca: 'b1' })).toEqual({ posicion: 2, marca: 'b1' })
    expect(cambioDeLinea(0, { plataforma: null })).toEqual({ posicion: 0, plataforma: null })
    expect(JSON.stringify(cambioDeLinea(1, { concepto: 'Comida' }))).toBe('{"posicion":1,"concepto":"Comida"}')
  })

  it('con la lectura retrasada (e2e 45225555049): la marca y después la plataforma, sin que la segunda borre la primera', () => {
    // La ficha aún enseña la lectura de antes (vacía) cuando se elige la plataforma: ya no la usa para el cambio.
    const leida: Linea = { concepto: null, marca: null, plataforma: null }
    const c1 = cambioDeLinea(0, { marca: 'b1' })
    const c2 = cambioDeLinea(0, { plataforma: 'd1' })
    expect(c2).not.toHaveProperty('marca')
    expect(enLaBase(enLaBase(leida, c1), c2)).toEqual({ concepto: null, marca: 'b1', plataforma: 'd1' })
    // Y al revés: la plataforma primero, la marca después.
    expect(enLaBase(enLaBase(leida, c2), c1)).toEqual({ concepto: null, marca: 'b1', plataforma: 'd1' })
  })
})

describe('K11b · la analítica de cada línea y el pago por hacer (Respuesta K11b · 4)', () => {
  it('el nombre entero si cabe; si no, el código corto, si lo tiene', () => {
    expect(vistaAnalitica({ codigo: 'glovo', descripcion: 'Glovo' })).toBe('Glovo')
    expect(vistaAnalitica({ codigo: 'mp1', descripcion: 'Marca de Prueba K11b 1' })).toBe('mp1')
    // Un slug más largo que el nombre no ayuda: el nombre (entero en el title).
    expect(vistaAnalitica({ codigo: 'marca-de-prueba-k11b-uno', descripcion: 'Marca de Prueba K11b Uno' })).toBe('Marca de Prueba K11b Uno')
    // Un local no tiene código corto: su nombre, aunque no quepa (entero en el title).
    expect(vistaAnalitica({ codigo: 'Local de Prueba K11b 1', descripcion: 'Local de Prueba K11b 1' })).toBe('Local de Prueba K11b 1')
  })
  it('la columna mide lo que pide su nombre más largo, entre 6 letras y el tope', () => {
    expect(letrasDeLaColumna([{ codigo: 'glovo', descripcion: 'Glovo' }, { codigo: 'uber', descripcion: 'Uber Eats' }])).toBe(9)
    expect(letrasDeLaColumna([{ codigo: 'a', descripcion: 'Alc' }])).toBe(6)
    expect(letrasDeLaColumna([{ codigo: 'Local de Prueba K11b 1', descripcion: 'Local de Prueba K11b 1' }])).toBe(16)
  })
  it('el pago por hacer: al debe el proveedor, al haber la cuenta del pago; sin cuenta o sin importe, nada', () => {
    const proveedor = { codigo: '41000013', nombre: 'Proveedor de Prueba, S.L.' }
    expect(pagoPorHacer({ proveedor, cuenta: '57200001', nombreCuenta: 'Banco', importe: 63.6 })).toEqual([
      { importe: 63.6, cuenta: '41000013', nombre: 'Proveedor de Prueba, S.L.', lado: 'debe' },
      { importe: 63.6, cuenta: '57200001', nombre: 'Banco', lado: 'haber' }])
    expect(pagoPorHacer({ proveedor, cuenta: '', nombreCuenta: '', importe: 63.6 })).toEqual([])
    expect(pagoPorHacer({ proveedor, cuenta: '57200001', nombreCuenta: 'Banco', importe: 0 })).toEqual([])
    expect(pagoPorHacer({ proveedor: null, cuenta: '57200001', nombreCuenta: 'Banco', importe: 63.6 })).toEqual([])
  })
})
