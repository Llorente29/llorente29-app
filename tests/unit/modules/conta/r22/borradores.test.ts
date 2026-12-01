// tests/unit/modules/conta/r22/borradores.test.ts
//
// R22a · Las facturas borrador desde lo mandado a Cegid: una por cliente y serie, al céntimo con lo mandado (si no, no
// se pinta y se dice por qué), cada regla de «Para mirar» (R22d: ya sin el corte a 45 letras), el buscador y el filtro, el Excel y el
// PDF con todas (una por hoja, «Página 1 de 1» cada una; R22c: con el modelo de la factura de QBO). Datos inventados (T11).
// Contra la población real: el 28/11 se midió en producción la misma cuenta con SQL (las 276 líneas de la serie 1 de
// QBO de noviembre): 187 facturas, 21.094,59 €, las 187 cuadran con el IVA sobre la suma de las bases, 17 textos de
// más de 45 letras, 26 con un importe distinto y 15 sin facturas anteriores.

import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { comprobarFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { filtrarFacturas } from '@/modules/conta/gestoria/r22/revision'
import { armarRevision, filasExcel, tresMesesAntes, type EntradaRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { datosBorrador, pdfDeTodas } from '@/modules/conta/gestoria/r22/pdf'

const MES = '2026-11'
let n = 0
const l = (cliente: number, base: number, total: number, o: Partial<LineaMandada> = {}): LineaMandada => ({
  gcCobroId: `PM${++n}`, cliente, serie: '1', estado: 'mandada', concepto: '0039', texto: 'GESTION MENSUAL', base, total, origen: null, ...o })
const entrada = (mandado: LineaMandada[], o: Partial<EntradaRevision> = {}): EntradaRevision => ({
  mes: MES, serie: '1', mandado,
  clientes: [{ codigo: 101, nombre: 'Construcciones Ficticias, S.A.', nif: 'A00000000' }, { codigo: 102, nombre: 'Talleres de Prueba, S.L.', nif: 'B00000000' }, { codigo: 103, nombre: 'Tercero de Prueba, S.L.', nif: 'B00000002' }],
  conceptos: [{ codigo: '0039', descripcion: 'Gestión', porIva: 21, conRetencion: false }],
  anteriores: [101, 102, 103].flatMap((c) => [20260815, 20260915, 20261015].map((fecha) => ({ serie: '1', cliente: c, fecha, total: 121 }))),
  ...o,
})
const emisor = { nombre: 'Gestoría de Prueba, S.L.', nif: 'B00000001', direccion: ['Calle Ejemplo 1', '28000 Madrid'], contacto: null, logo: null }

describe('R22a · armar las facturas desde lo mandado', () => {
  it('una por cliente y serie, en orden de cliente, al céntimo con lo mandado', () => {
    // 102 con dos líneas: 50,00 + 25,00 de base → 75,00 + 15,75 = 90,75 (= 60,50 + 30,25).
    const r = armarRevision(entrada([l(102, 50, 60.5), l(101, 100, 121), l(102, 25, 30.25), l(101, 10, 12.1, { serie: '3' }), l(103, 100, 121, { estado: 'deshecha' })]))
    expect(r.facturas.map((f) => f.clave)).toEqual(['1|101', '1|102'])
    expect(r.numero).toBe(2)
    expect(r.totalCent).toBe(12100 + 9075)
    const f = r.facturas[1]
    expect(f).toMatchObject({ baseCent: 7500, ivaCent: 1575, totalCent: 9075, retencion: null, forma: 'Domiciliación bancaria SEPA', porTipo: [{ tipo: 21, baseCent: 7500, ivaCent: 1575 }] })
    expect(f.cliente).toEqual({ codigo: 102, nombre: 'Talleres de Prueba, S.L.', nif: 'B00000000', conNombre: true })
    expect(f.lineas.map((x) => [x.texto, x.concepto.codigo, x.concepto.nombre, x.baseCent, x.totalCent])).toEqual([['GESTION MENSUAL', '0039', 'Gestión', 5000, 6050], ['GESTION MENSUAL', '0039', 'Gestión', 2500, 3025]])
    expect(r.noCuadran).toEqual([])
    // Y el modelo de QBO la da por buena.
    for (const x of r.facturas) expect(comprobarFacturaQbo(datosBorrador(x, emisor))).toEqual([])
  })
  // R23r (30/11, decisión de Julio) · El IVA LÍNEA A LÍNEA (iva.ts): cada línea redondeada y la cuota, su suma.
  it('R23r · tres líneas de 0,02 €: cada una 0,02 + 0,00; la factura, 0,06 € como lo cobrado (antes, sobre la suma, 0,07)', () => {
    const r = armarRevision(entrada([l(101, 0.02, 0.02), l(101, 0.02, 0.02), l(101, 0.02, 0.02), l(102, 100, 121)]))
    expect(r.noCuadran).toEqual([])
    expect(r.facturas[0]).toMatchObject({ clave: '1|101', baseCent: 6, ivaCent: 0, totalCent: 6, porTipo: [{ tipo: 21, baseCent: 6, ivaCent: 0 }], ivaFilas: [0, 0, 0] })
  })
  const recargo = (n: number) => Array.from({ length: n }, () => l(968, 1.65, 2, { concepto: '0018', texto: 'Recargo por cobro devuelto' }))
  it('R23r · 1, 2 y 3 recargos de 2,00 € (base 1,65 + IVA 0,35): la factura da lo cobrado al céntimo', () => {
    for (const [n, iva] of [[1, 35], [2, 70], [3, 105]] as const) {
      const r = armarRevision(entrada([l(968, 200, 242), ...recargo(n)]))
      expect(r.noCuadran).toEqual([])
      expect(r.facturas[0]).toMatchObject({ baseCent: 20000 + 165 * n, ivaCent: 4200 + iva, totalCent: 24200 + 200 * n })
    }
  })
  it('R23r · Vemporti (inventado): base 623,30 · IVA 21 % 130,90 · total 754,20, igual que lo cobrado (antes no se enseñaba: 754,19)', () => {
    const r = armarRevision(entrada([l(968, 20, 24.2, { concepto: '0008', texto: 'GESTION LABORAL TRABAJADOR DE PRUEBA' }), l(968, 400, 484), l(968, 200, 242), ...recargo(2)]))
    expect(r.noCuadran).toEqual([])
    expect(r.facturas[0]).toMatchObject({ baseCent: 62330, ivaCent: 13090, totalCent: 75420, porTipo: [{ tipo: 21, baseCent: 62330, ivaCent: 13090 }] })
    expect(r.facturas[0].ivaFilas.reduce((t, x) => t + x, 0)).toBe(13090)
  })
  it('R23r · una cuota exacta (99,99 €: base 82,64 + IVA 17,35) sale tal cual', () => {
    const r = armarRevision(entrada([l(101, 82.64, 99.99)]))
    expect(r.facturas[0]).toMatchObject({ baseCent: 8264, ivaCent: 1735, totalCent: 9999 })
  })
  it('R23r · la laboral partida en dos trabajadores: si las cuotas de cada uno no dan lo cobrado, no se enseña y dice por qué', () => {
    // 23,86 € de base (28,87 cobrados) en dos de 11,93: 2,51 + 2,51 = 5,02, y el cobro lleva 5,01.
    const r = armarRevision(entrada([l(101, 23.86, 28.87, { concepto: '0008', texto: 'GESTION LABORAL TRABAJADOR UNO Y TRABAJADORA DOS' })]))
    expect(r.facturas).toEqual([])
    expect(r.noCuadran[0].porque).toBe('Con el IVA de cada línea, como lo calcula la factura, sale 28,88 €, y lo cobrado suma 28,87 € (0,01 € de diferencia).')
  })
  it('una línea sin base o con un total que no sale con ningún IVA: no se pinta', () => {
    const r = armarRevision(entrada([l(101, 100, 125), l(102, null as unknown as number, 121, { base: null })]))
    expect(r.facturas).toEqual([])
    expect(r.noCuadran.map((x) => x.porque)).toEqual([
      'Una línea tiene una base de 100,00 € y un total de 125,00 €: no sale con ningún IVA de los que usa (21 %).',
      'Sumied no tiene guardados la base, el texto o el concepto de una de sus líneas.'])
  })
  it('la forma de pago sale de cómo se cobró', () => {
    const r = armarRevision(entrada([l(101, 100, 121, { origen: 'mov:00000000-0000-4000-8000-000000000001' }), l(102, 100, 121, { origen: 'tpv:2026-11-03T10:00:00Z|121.00' }), l(103, 50, 60.5), l(103, 50, 60.5, { origen: 'mov:x' })]))
    expect(r.facturas.map((f) => f.forma)).toEqual(['Transferencia bancaria', 'Tarjeta', 'Varias formas'])
  })
})

describe('R22a · «Para mirar»', () => {
  it('R22d · un texto de más de 45 letras ya no va a «Para mirar»: la factura la emite Sumied, no corta Cegid', () => {
    const texto = 'GESTION LABORAL Y FISCAL MENSUAL DE LA EMPRESA DE PRUEBA'
    const r = armarRevision(entrada([l(101, 100, 121, { texto })]))
    expect(r.avisos).toEqual([])
    expect(r.facturas[0].lineas[0]).not.toHaveProperty('corte')
    expect(r.facturas[0].lineas[0].texto).toBe(texto)
  })
  it('R22d · la laboral con dos trabajadores en partes iguales: se parte y la base y el total no cambian al céntimo', () => {
    const conceptos = [{ codigo: '0039', descripcion: 'Gestión', porIva: 21, conRetencion: false }, { codigo: '0008', descripcion: 'GESTION LABORAL', porIva: 21, conRetencion: false }]
    const mandado = [l(101, 100, 121), l(101, 40, 48.4, { concepto: '0008', texto: 'GESTION LABORAL TRABAJADOR UNO Y TRABAJADORA DOS OCTUBRE' }),
      l(102, 40, 48.4, { concepto: '0008', texto: 'GESTION LABORAL TRABAJADOR UNO-TRABAJADORA DOS' })]
    const sinPartir = armarRevision(entrada(mandado.map((x) => ({ ...x, concepto: x.concepto === '0008' ? '0039' : x.concepto })), { conceptos }))
    const r = armarRevision(entrada(mandado, { conceptos }))
    expect(r.facturas.map((f) => [f.baseCent, f.ivaCent, f.totalCent])).toEqual(sinPartir.facturas.map((f) => [f.baseCent, f.ivaCent, f.totalCent]))
    expect(r.facturas.map((f) => f.totalCent)).toEqual([16940, 4840])
    const g = r.facturas[0].filas.find((x) => x.fila.tipo === 'grupo')!
    expect(g.fila.tipo === 'grupo' && g.fila.trabajadores).toEqual([
      { nombre: 'Trabajador Uno', cantidad: 1, precioCent: 2000, importeCent: 2000 }, { nombre: 'Trabajadora Dos', cantidad: 1, precioCent: 2000, importeCent: 2000 }])
    expect(g.partidas).toEqual({ [mandado[1].gcCobroId]: 2 })
    // La línea de GoCardless sigue entera (una), para el panel del revisor.
    expect(r.facturas[0].lineas.map((x) => x.texto)).toEqual(['GESTION MENSUAL', 'GESTION LABORAL TRABAJADOR UNO Y TRABAJADORA DOS OCTUBRE'])
    // Con «-» no se parte: a «Para mirar», como antes.
    expect(r.avisos.filter((a) => a.tipo === 'dos_trabajadores').map((a) => a.factura)).toEqual(['1|102'])
  })
  it('IVA distinto del 21 % o con retención', () => {
    const conceptos = [{ codigo: '0039', descripcion: 'Gestión', porIva: 21, conRetencion: false }, { codigo: '0010', descripcion: 'Reducido', porIva: 10, conRetencion: false },
      { codigo: '0050', descripcion: 'Con retención', porIva: 21, conRetencion: true }]
    // 101: la línea va al 10 % (110,00 = 100 + 10 %); 102: el concepto dice 10 % y lo mandado va al 21 %; 103: con retención.
    const r = armarRevision(entrada([l(101, 100, 110, { concepto: '0010' }), l(102, 100, 121, { concepto: '0010' }), l(103, 100, 121, { concepto: '0050' })], { conceptos }))
    expect(r.facturas[0]).toMatchObject({ porTipo: [{ tipo: 10, baseCent: 10000, ivaCent: 1000 }], totalCent: 11000 })
    expect(r.avisos.filter((a) => a.tipo === 'iva').map((a) => [a.factura, a.tipo, a.linea, a.texto])).toEqual([
      ['1|101', 'iva', 0, 'Esta línea va con el IVA del 10 %, no del 21 %.'],
      ['1|102', 'iva', 0, 'El concepto 0010 tiene en Cegid el IVA del 10 %, y lo mandado va al 21 %.'],
      ['1|103', 'iva', 0, 'El concepto 0050 lleva retención en Cegid, y lo mandado va sin retención.'],
    ])
  })
  it('importe distinto al de los tres meses anteriores, y sin facturas anteriores', () => {
    const anteriores = [
      { serie: '1', cliente: 101, fecha: 20261005, total: 121 }, // igual que ahora: nada
      { serie: '1', cliente: 102, fecha: 20260910, total: 100 }, { serie: '1', cliente: 102, fecha: 20261010, total: 50 }, { serie: '1', cliente: 102, fecha: 20261020, total: 50 },
      { serie: '1', cliente: 103, fecha: 20260710, total: 121 }, // julio: fuera de los tres meses
      { serie: '3', cliente: 103, fecha: 20261010, total: 121 }, // otra serie
    ]
    const r = armarRevision(entrada([l(101, 100, 121), l(102, 100, 121), l(103, 100, 121)], { anteriores }))
    expect(r.avisos).toEqual([
      { tipo: 'importe', factura: '1|102', linea: null, texto: 'Ahora 121,00 €; antes, septiembre 100,00 €, octubre 100,00 €.' },
      { tipo: 'sin_anteriores', factura: '1|103', linea: null, texto: 'No tiene facturas en Cegid de agosto, septiembre ni octubre.' },
    ])
    expect(r.facturas[1].anteriores).toEqual([{ mes: '2026-09', totalCent: 10000 }, { mes: '2026-10', totalCent: 10000 }])
  })
  it('los tres meses de antes cruzan el año', () => {
    expect(tresMesesAntes('2026-11')).toEqual(['2026-08', '2026-09', '2026-10'])
    expect(tresMesesAntes('2027-02')).toEqual(['2026-11', '2026-12', '2027-01'])
    expect(tresMesesAntes('2027-01')).toEqual(['2026-10', '2026-11', '2026-12'])
  })
})

describe('R22a · buscar, filtrar y bajar', () => {
  const r = armarRevision(entrada([l(101, 100, 121), l(102, 100, 121, { concepto: '0099' }), l(103, 100, 121)]))
  // R23r · El buscador con los filtros «Todas», «Sin revisar» y «Con avisos»: tests/unit/modules/conta/r22/revision.test.tsx.
  it('el buscador (nombre sin tildes, código o NIF) y «Con avisos»', () => {
    const nada = new Map()
    expect(filtrarFacturas(r.facturas, nada, 'todas', 'talleres').map((f) => f.cliente.codigo)).toEqual([102])
    expect(filtrarFacturas(r.facturas, nada, 'todas', '103').map((f) => f.cliente.codigo)).toEqual([103])
    expect(filtrarFacturas(r.facturas, nada, 'todas', 'a00000000').map((f) => f.cliente.codigo)).toEqual([101])
    expect(filtrarFacturas(r.facturas, nada, 'con_avisos', '').map((f) => f.cliente.codigo)).toEqual([102])
    expect(filtrarFacturas(r.facturas, nada, 'con_avisos', 'construcciones')).toEqual([])
  })
  it('el Excel: una fila por línea con cliente, concepto, texto, base, IVA, retención, suplido (R22e) y total', () => {
    expect(filasExcel(r.facturas)[0]).toEqual(['Construcciones Ficticias, S.A.', 101, 'A00000000', '0039 · Gestión', 'GESTION MENSUAL', 100, 21, 21, 0, 0, 121])
    expect(filasExcel(r.facturas)).toHaveLength(3)
  })
  it('el PDF: todas en uno, con el modelo de QBO, cada una en su hoja y con «Página 1 de 1»', () => {
    const textos: string[] = []
    // Un jsPDF que apunta lo que se escribe (cada documento tiene su `text` propio: se envuelve en el documento).
    const Espia = function (o: ConstructorParameters<typeof jsPDF>[0]) {
      const d = new jsPDF(o)
      const text = d.text.bind(d)
      d.text = ((t: string | string[], ...resto: unknown[]) => { textos.push(...(Array.isArray(t) ? t : [t])); return (text as (...a: unknown[]) => typeof d)(t, ...resto) }) as typeof d.text
      return d
    }
    const datos = r.facturas.map((f) => datosBorrador(f, emisor))
    expect(datos[0]).toMatchObject({ numero: null, fecha: null, cliente: { nombre: 'Construcciones Ficticias, S.A.', codigo: 101, nif: 'A00000000' } })
    // 0039 está fuera de la tabla: el título del concepto en Cegid, sin mes.
    expect(datos[0].filas[0]).toMatchObject({ tipo: 'linea', nombre: 'Gestión', mes: null, explicacion: null, importeCent: 10000 })
    const bytes = pdfDeTodas(datos, Espia as unknown as typeof jsPDF)
    const pdf = new TextDecoder('latin1').decode(bytes)
    expect(pdf.startsWith('%PDF-')).toBe(true)
    expect((pdf.match(/\/Type \/Page\b/g) ?? []).length).toBe(3)
    expect(textos.filter((t) => /^Página /.test(t))).toEqual(['Página 1 de 1', 'Página 1 de 1', 'Página 1 de 1'])
    expect(textos.filter((t) => t === 'Fecha: Se pone al emitir')).toHaveLength(3)
    expect(textos.some((t) => /Concepto de Cegid|VERI\*FACTU/.test(t))).toBe(false)
    // Las letras, una vez (no tres): el PDF de tres pesa poco más que el de una.
    const uno = pdfDeTodas(datos.slice(0, 1))
    expect(bytes.length).toBeLessThan(uno.length * 1.5)
  })
  it('el PDF no se hace si alguna no cuadra', () => {
    const d = { ...datosBorrador(r.facturas[0], emisor), totalCent: 1 }
    expect(() => pdfDeTodas([d])).toThrow(/no cuadra/)
    expect(() => pdfDeTodas([])).toThrow('No hay facturas que bajar.')
  })
})
