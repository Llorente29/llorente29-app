// tests/unit/modules/conta/estimacion/recibidas.test.ts
//
// REC1 · Lo que Sumied propone en «Facturas recibidas» de un autónomo (src/modules/conta/estimacion/recibidas.ts) y la forma
// corta de lo que se trae de ERP10 (supabase/functions/_shared/erp10EstimacionTraer.ts). Todo inventado (T11): los campos
// de ERP10 son los del Swagger de apiCON (13/12); la población real (las recibidas y los otros gastos de la autónoma) no se
// puede leer desde una prueba: la mide el ensayo de «Traer de ERP10», que dice cuántas entrarían antes de traer nada.

import { describe, expect, it } from 'vitest'
import { cargoQuePaga, datosDelCargo, gruposPorProveedor, medioDelCargo, nifClave, operacionRecibida, origenDe, pareceFactura, type CargoBanco } from '@/modules/conta/estimacion/recibidas'
import type { FacturaParaLibro, GrupoPuesto } from '@/modules/conta/estimacion/libro'
import { atarActividades, epigrafeSumied, fechaIso, grupoSumied, gruposRepartidos, mismoEpigrafe, otroCorto, paraLaBase, porEjercicio, recibidaCorta, rutaDelEjercicio, textoActividad, type ActividadSumied } from '../../../../../supabase/functions/_shared/erp10EstimacionTraer'

const fac = (x: Partial<FacturaParaLibro> & { id: string }): FacturaParaLibro => ({
  fecha: '2026-10-04', numero: 'F-1', serie: '', tercero: 'PROVEEDOR DE PRUEBA', nif: 'B00000901', base: 10000, iva: 2100, retencion: 0, total: 12100, concepto: '', ...x,
})
const cargo = (x: Partial<CargoBanco> & { id: string }): CargoBanco => ({ fecha: '2026-10-05', importe: -12100, concepto: 'PROVEEDOR DE PRUEBA', tarjeta: false, recibo: false, ...x })

describe('de dónde vino y si parece una factura', () => {
  it('el origen sale del source de supplier_invoice', () => {
    expect(origenDe('ocr')).toBe('pdf')
    expect(origenDe('traida')).toBe('erp10')
    expect(origenDe('manual')).toBe('compras')
    expect(origenDe(null)).toBe('compras')
  })
  it('un papel leído sin número o sin N.I.F. avisa; lo traído o de Compras, no', () => {
    expect(pareceFactura(fac({ id: '1', recibida: { origen: 'pdf' } as FacturaParaLibro['recibida'] })).si).toBe(true)
    expect(pareceFactura(fac({ id: '2', numero: '', recibida: { origen: 'pdf' } as FacturaParaLibro['recibida'] }))).toEqual({ si: false, porque: 'no trae número de factura' })
    expect(pareceFactura(fac({ id: '3', numero: ' ', nif: '', recibida: { origen: 'pdf' } as FacturaParaLibro['recibida'] })).porque).toBe('no trae número de factura ni N.I.F. de quien la emite')
    expect(pareceFactura(fac({ id: '4', nif: '', recibida: { origen: 'erp10' } as FacturaParaLibro['recibida'] })).si).toBe(true)
  })
  it('el NIF se compara como en la base (_conta_nif_clave)', () => {
    expect(nifClave('ES-B00000901')).toBe('B00000901')
    expect(nifClave('b 00000901')).toBe('B00000901')
    expect(nifClave('NIF 00000000T')).toBe('00000000T')
    expect(nifClave(null)).toBe('')
  })
})

describe('el grupo propuesto: el de las últimas guardadas del proveedor', () => {
  it('manda la guardada más reciente de ese NIF; sin guardadas, nada', () => {
    const fs = [fac({ id: 'a', fecha: '2026-03-01', nif: 'B00000901' }), fac({ id: 'b', fecha: '2026-09-01', nif: 'ES B00000901' }), fac({ id: 'c', fecha: '2026-10-01', nif: 'B00000901' }), fac({ id: 'd', nif: '00000000T' })]
    const puestos = new Map<string, GrupoPuesto>([['a', { grupo: '13', actividadId: null, quien: null }], ['b', { grupo: '18', actividadId: null, quien: null }]])
    const m = gruposPorProveedor(fs, puestos)
    expect(m.get('B00000901')).toBe('18')
    expect(m.has('00000000T')).toBe(false)
  })
})

describe('el cargo del banco que paga una recibida', () => {
  it('el mismo importe cerca de su fecha; uno ya usado no vale; fuera de la ventana tampoco', () => {
    const f = fac({ id: '1' })
    expect(cargoQuePaga(f, [cargo({ id: 'm1' })], new Set())?.id).toBe('m1')
    expect(cargoQuePaga(f, [cargo({ id: 'm1' })], new Set(['m1']))).toBeNull()
    expect(cargoQuePaga(f, [cargo({ id: 'm1', importe: -12000 })], new Set())).toBeNull()
    expect(cargoQuePaga(f, [cargo({ id: 'm1', fecha: '2026-09-26' })], new Set())).toBeNull()
    expect(cargoQuePaga(f, [cargo({ id: 'm1', fecha: '2026-12-03' })], new Set())?.id).toBe('m1')
    expect(cargoQuePaga(f, [cargo({ id: 'm1', fecha: '2026-12-04' })], new Set())).toBeNull()
  })
  it('con dos del mismo importe, el que nombra al proveedor; si no se sabe, ninguno (no se adivina)', () => {
    const f = fac({ id: '1', tercero: 'PAPELERIA DE PRUEBA SL' })
    const dos = [cargo({ id: 'm1', concepto: 'RECIBO LUZ' }), cargo({ id: 'm2', concepto: 'COMPRA PAPELERIA CENTRO' })]
    expect(cargoQuePaga(f, dos, new Set())?.id).toBe('m2')
    expect(cargoQuePaga(f, [cargo({ id: 'm1', concepto: 'A' }), cargo({ id: 'm2', concepto: 'B' })], new Set())).toBeNull()
  })
  it('el medio y los datos del pago, en llano y en 60 letras', () => {
    expect(medioDelCargo(cargo({ id: 'x', tarjeta: true }))).toBe('Tarjeta')
    expect(medioDelCargo(cargo({ id: 'x', recibo: true }))).toBe('Domiciliación')
    expect(medioDelCargo(cargo({ id: 'x' }))).toBe('Cargo en cuenta')
    const d = datosDelCargo(cargo({ id: 'x', concepto: 'UN CONCEPTO MUY LARGO DEL BANCO QUE NO CABE ENTERO EN LOS DATOS DEL PAGO' }))
    expect(d.startsWith('Cargo del banco del 05/10/2026: UN CONCEPTO')).toBe(true)
    expect(d.length).toBe(60)
  })
})

describe('la forma corta de lo que se trae de ERP10', () => {
  it('las fechas y los grupos de ERP10', () => {
    expect(fechaIso(20261004)).toBe('2026-10-04')
    expect(fechaIso(0)).toBeNull()
    expect(fechaIso(20260231)).toBeNull()
    expect(grupoSumied('015')).toBe('15')
    expect(grupoSumied(9)).toBe('09')
    expect(grupoSumied('0')).toBeNull()
    expect(grupoSumied('A1')).toBeNull()
  })
  it('una recibida: sus tramos de IVA, su retención, su pago y su clave', () => {
    const { fila, aviso } = recibidaCorta({
      Ejercicio: 2026, Empresa: 1, Actividad: 1, Numero: 7, Fecha: 20261004, NombreProveedor: 'PROVEEDOR DE PRUEBA', CifProveedor: 'B00000901', NumeroFactura: 'F-7',
      GrupoGastos: '018', Base1: 100, Iva1: 21, Cuota1: 21, Base2: 0, Iva2: 0, Cuota2: 0, BaseRetencion: 100, PorcentajeRetencion: 15, CuotaRetencion: 15,
      Total: 106, FechaPago: 20261005, FacturaPagada: true, ImporteCobrado: 106, ImporteGasto1: 100,
    })
    expect(aviso).toBeNull()
    expect(fila).toMatchObject({ ejercicio: 2026, actividad: 1, numero: 7, fecha: '2026-10-04', grupo: '18', factura: 'F-7', total: 106, pagada: '2026-10-05', importe_pagado: 106 })
    expect(fila?.tramos).toEqual([{ base: 100, pct: 21, cuota: 21 }])
    expect(fila?.retencion).toEqual({ base: 100, pct: 15, cuota: 15 })
  })
  it('GRP1 · repartida en varios grupos: entra con sus grupos y el importe de cada uno (la base de ese grupo)', () => {
    const x = recibidaCorta({ Ejercicio: 2026, Actividad: 1, Numero: 8, Fecha: 20261004, NumeroFactura: 'F-8', GrupoGastos: '13', ImporteGasto1: 20, GrupoGastos2: '18', ImporteGasto2: 80, Base1: 100, Iva1: 21, Cuota1: 21, Total: 121 })
    expect(x.aviso).toBeNull()
    expect(x.fila).toMatchObject({ numero: 8, grupo: '13', grupos: [{ grupo: '13', importe: 20 }, { grupo: '18', importe: 80 }], total: 121 })
    // El mismo grupo dos veces es un grupo (sus importes, juntos): entra sin «grupos», como siempre.
    const y = recibidaCorta({ Ejercicio: 2026, Actividad: 1, Numero: 9, GrupoGastos: '13', ImporteGasto1: 20, GrupoGastos2: '13', ImporteGasto2: 80, Total: 100 }).fila
    expect(y?.grupo).toBe('13')
    expect(y?.grupos).toBeUndefined()
    // Un grupo con importe cero no cuenta; un grupo y otro con el mismo, juntos y en el orden de ERP10.
    expect(gruposRepartidos([{ g: '13', imp: 20 }, { g: '18', imp: 0 }])).toBeUndefined()
    expect(gruposRepartidos([{ g: '18', imp: 10 }, { g: '13', imp: 20 }, { g: '18', imp: 0.1 + 0.2 }])).toEqual([{ grupo: '18', importe: 10.3 }, { grupo: '13', importe: 20 }])
  })
  it('sin pagar, sin pago; sin clave, no entra', () => {
    expect(recibidaCorta({ Ejercicio: 2026, Actividad: 1, Numero: 9, Fecha: 20261004, Total: 1, FechaPago: 0, FacturaPagada: false }).fila?.pagada).toBeNull()
    expect(recibidaCorta({ Ejercicio: 2026, Actividad: 1, Numero: 0 }).fila).toBeNull()
  })
  it('un otro gasto, y solo el ejercicio pedido', () => {
    expect(otroCorto({ Ejercicio: 2026, Actividad: 1, Numero: 3, TipoGasto: '9', Concepto: 'CUOTA DE PRUEBA', Importe: 60.5, Fecha: 20261030, FechaPago: 20261030 }).fila)
      .toMatchObject({ grupo: '09', concepto: 'CUOTA DE PRUEBA', importe: 60.5, pagada: '2026-10-30', fecha: '2026-10-30' })
    const r = paraLaBase([{ Ejercicio: 2026, Actividad: 1, Numero: 1, Fecha: 20260101, Total: 1 }, { Ejercicio: 2025, Actividad: 1, Numero: 1 }], [{ Ejercicio: 2025, Actividad: 1, Numero: 2 }], 2026)
    expect(r.recibidas).toHaveLength(1)
    expect(r.otros).toHaveLength(0)
    expect(r.deOtroAnio).toBe(2)
  })
  it('sin ejercicio, todo el histórico (las repartidas también van a la base); y año a año, lo de la base', () => {
    const r = paraLaBase([
      { Ejercicio: 2026, Actividad: 1, Numero: 1, Fecha: 20260101, Total: 1, GrupoGastos: '15' },
      { Ejercicio: 2024, Actividad: 2, Numero: 4, Fecha: 20240301, Total: 50.5, GrupoGastos: '13', ImporteGasto1: 20, GrupoGastos2: '18', ImporteGasto2: 21.74, NumeroFactura: 'A-4' },
    ], [{ Ejercicio: 2025, Actividad: 1, Numero: 2, Fecha: 20250102, Importe: 3, TipoGasto: '09' }])
    expect(r.recibidas.map((x) => x.ejercicio)).toEqual([2026, 2024])
    expect(r.recibidas[1].grupos).toEqual([{ grupo: '13', importe: 20 }, { grupo: '18', importe: 21.74 }])
    expect(r.otros.map((x) => x.ejercicio)).toEqual([2025])
    const p = porEjercicio({ '2026': { recibidas_nuevas: 1 }, '2025': { otros_nuevos: 1 }, '2024': { recibidas_nuevas: 1 } })
    expect(p.map((x) => x.ejercicio)).toEqual([2026, 2025, 2024])
    expect(p[0].recibidas.nuevas).toBe(1)
    expect(p[2].recibidas.nuevas).toBe(1)
  })
  it('la ruta del listado: filtrada por ejercicio y ordenada', () => {
    expect(rutaDelEjercicio('/api/otros/gastos', 2026, true)).toBe('/api/otros/gastos?$filter=Ejercicio%20eq%202026&$orderby=Numero')
    expect(rutaDelEjercicio('/api/otros/gastos', 2026, false)).toBe('/api/otros/gastos?$orderby=Numero')
  })
})

describe('las actividades de ERP10, atadas por epígrafe a las de Sumied', () => {
  // La forma de la autónoma en Sumied (13/12): 2_799 viva y principal, 2_722 dada de baja (la duplicada) y 1_722 viva.
  const sumied: ActividadSumied[] = [
    { id: 'gest', iae: '2_799', descripcion: 'Gestorías', viva: true, numeroErp10: null },
    { id: 'baja', iae: '2_722', descripcion: 'Transporte', viva: false, numeroErp10: null },
    { id: 'trans', iae: '1_722', descripcion: 'Transporte', viva: true, numeroErp10: null },
  ]
  it('el epígrafe de Sumied y el de ERP10 se comparan sin la sección, o con ella delante', () => {
    expect(epigrafeSumied('2_799')).toEqual({ seccion: '2', epigrafe: '799' })
    expect(mismoEpigrafe('799', '2_799')).toBe(true)
    expect(mismoEpigrafe('2799', '2_799')).toBe(true)
    expect(mismoEpigrafe('722.0', '1_722')).toBe(true)
    expect(mismoEpigrafe('1722', '2_722')).toBe(false)
    expect(mismoEpigrafe('', '2_799')).toBe(false)
  })
  it('cada una con la viva de su epígrafe; la de baja no recibe nada; nada va a la principal por defecto', () => {
    const r = atarActividades([{ Codigo: 1, Epigrafe: '799', NombreFiscal: 'GESTORIA' }, { Codigo: 2, Epigrafe: '722', NombreFiscal: 'TRANSPORTE' }, { Codigo: 3, Epigrafe: '659' }], sumied)
    expect(r.map((x) => [x.numero, x.actividad_id])).toEqual([[1, 'gest'], [2, 'trans'], [3, null]])
    expect(r[2].porque).toBe('ninguna actividad viva de Sumied tiene el epígrafe 659')
    expect(textoActividad(r[1])).toBe('Actividad 2 de ERP10 (epígrafe 722, TRANSPORTE) → 722 Transporte.')
    expect(textoActividad(r[2])).toBe('Actividad 3 de ERP10 (epígrafe 659): no se ata porque ninguna actividad viva de Sumied tiene el epígrafe 659; lo suyo no se trae.')
  })
  it('la que ya tiene el número manda; dos vivas con el mismo epígrafe, o una ya atada a otro número, no se atan', () => {
    expect(atarActividades([{ Codigo: 4, Epigrafe: '000' }], [{ ...sumied[0], numeroErp10: 4 }])[0].actividad_id).toBe('gest')
    const dos = atarActividades([{ Codigo: 2, Epigrafe: '722' }], [sumied[2], { ...sumied[1], viva: true }])
    expect(dos[0].porque).toBe('hay 2 actividades vivas en Sumied con el epígrafe 722')
    expect(atarActividades([{ Codigo: 5, Epigrafe: '799' }], [{ ...sumied[0], numeroErp10: 1 }])[0].porque).toBe('la de Sumied con ese epígrafe ya es la actividad 1 de ERP10')
    const repetida = atarActividades([{ Codigo: 1, Epigrafe: '799' }, { Codigo: 6, Epigrafe: '2799' }], sumied)
    expect(repetida[1].porque).toBe('la de Sumied con ese epígrafe ya está atada a la actividad 1 de ERP10')
    expect(atarActividades([{ Codigo: 7, Epigrafe: '' }], sumied)[0].porque).toBe('ERP10 no dice su epígrafe')
  })
})

describe('UE1 · el tipo de operación de una recibida (la regla del 303 de autónomos)', () => {
  it('un proveedor de la UE autoliquidado (base = total, IVA al 21 %), intracomunitaria de servicios', () => {
    expect(operacionRecibida({ nif: 'DE000000171', base: 19348, iva: 4063, retencion: 0, total: 19348 })).toBe('Adquisición intracomunitaria de servicios')
    expect(operacionRecibida({ nif: 'el 000000171', base: 5000, iva: 1050, retencion: 0, total: 5000 })).toBe('Adquisición intracomunitaria de servicios')
  })
  it('autoliquidada de fuera de la UE o con NIF español, inversión del sujeto pasivo', () => {
    expect(operacionRecibida({ nif: 'B00000171', base: 10000, iva: 2100, retencion: 0, total: 10000 })).toBe('Inversión del sujeto pasivo')
    expect(operacionRecibida({ nif: 'GB000000171', base: 10000, iva: 2100, retencion: 1500, total: 8500 })).toBe('Inversión del sujeto pasivo')
  })
  it('con su IVA cobrado (total = base + IVA) o sin IVA, interiores', () => {
    expect(operacionRecibida({ nif: 'B00000171', base: 10049, iva: 2110, retencion: 0, total: 12159 })).toBe('Operaciones interiores')
    expect(operacionRecibida({ nif: 'FR00000000171', base: 11581, iva: 0, retencion: 0, total: 11581 })).toBe('Operaciones interiores')
  })
})
