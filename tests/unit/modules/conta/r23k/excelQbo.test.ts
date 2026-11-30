// tests/unit/modules/conta/r23k/excelQbo.test.ts
//
// R23k · «Cargar las respuestas de QBO (Excel)» con un Excel INVENTADO (regla T11), hecho aquí con las tres hojas del de
// QBO: cada clase de respuesta (vacía, código postal, municipio, «correcto», «quitarlo del nombre», dirección entera,
// dirección de ERP10 cortada a 40 letras) y lo que no se entiende, que no se guarda.
import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import {
  ciudadDelCp, codigoPostal, filasDelLibro, leerRespuestas, limpiarCalle, nifValido, preguntaGuardar, resumenLectura, type Catalogo,
} from '../../../../../src/modules/conta/gestoria/r23k/excelQbo'
import type { Cliente, Dato, DatosClientes } from '../../../../../src/modules/conta/gestoria/r23h/modelo'

const CAB1 = ['Código', 'Cliente', 'Qué hay que confirmar', 'Lo que tenemos', 'Propuesta de Sumied', 'Pregunta', 'Respuesta de QBO', 'Hecho']
const CAB2 = ['Código', 'Cliente', 'Dirección en ERP10', 'Población en ERP10', 'Código postal propuesto', 'Municipio y provincia (callejero)', 'Aviso', 'Respuesta de QBO']
const CAB3 = ['Código', 'Cliente', 'Qué falta', 'En ERP10', 'Respuesta de QBO']
const hoja = (titulo: string, cab: unknown[], filas: unknown[][]) => XLSX.utils.aoa_to_sheet([[titulo], ['Explicación'], [], cab, ...filas])

function libro(): XLSX.WorkBook {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Resumen']]), 'Resumen')
  XLSX.utils.book_append_sheet(wb, hoja('1 · Quién', CAB1, [
    [91001, 'INVENTADA UNO', 'Nombre fiscal', '', null, '¿?', 'EMPRESA INVENTADA UNO SL ', null],
    [91002, 'INVENTADA DOS', 'NIF (hay propuesta, falta confirmar)', '', '00000000T', '¿?', '00000000T', null],
    [91003, 'INVENTADA TRES', 'A quién se factura (nombre, NIF, tipo y código de Cegid)', '', null, '¿?', 'SOCIEDAD INVENTADA SL · B00000000', null],
    [91004, 'INVENTADA CUATRO', 'Código de Cegid', '', 91004, '¿?', 91004, null],
    [91005, 'INVENTADA CINCO', 'NIF (hay propuesta, falta confirmar)', '', null, '¿?', '00000000A', null],
    [99999, '(no se sabe)', 'Cliente desconocido', '', null, '¿?', null, null],
  ]), '1 Quién es el cliente')
  XLSX.utils.book_append_sheet(wb, hoja('2 · Dirección', CAB2, [
    ['91001', 'INVENTADA UNO', 'CL INVENTADA 1 2 B', 'MADRID', '28001', 'Madrid (Madrid)', null, null],
    ['91002', 'INVENTADA DOS', 'Calle Inventada Larga 2, 4F, Madrid, Carab', 'MADRID', null, 'Madrid (Madrid)', 'aviso', 28002],
    ['91003', 'INVENTADA TRES', 'CL INVENTADA 3', 'BARCELONA', null, null, 'aviso', 8001],
    ['91004', 'INVENTADA CUATRO', 'CL INVENTADA 4', 'ALBCOBENDAS', '28100', 'Alcobendas (Madrid)', 'aviso', 'Es Alcobendas'],
    ['91005', 'INVENTADA CINCO', 'CL INVENTADA , 5, INT - 28001 -', 'MADRID', '28001', 'Madrid (Madrid)', 'del texto', 'correcto, quitarlo del nombre'],
    ['91006', 'INVENTADA SEIS', null, null, null, null, 'sin dirección', 'Calle Inventada 6, p03, 28001 Madrid'],
    ['91007', 'INVENTADA SIETE', 'CL INVENTADA 7', 'MADRID', '28001', 'Madrid (Madrid)', 'nombre encontrado: OTRA', 'correcto otra calle'],
    ['91008', 'INVENTADA OCHO', 'CL INVENTADA 8', 'MADRID', '28001 / 28002', 'Madrid (Madrid)', 'dos CP', null],
    ['91009', 'INVENTADA NUEVE', 'Calle Inventada 9, España , Madrid , 28001', 'MADRID', '28001', 'Madrid (Madrid)', 'del texto', 'es correcto'],
    ['91010', 'INVENTADA DIEZ', 'CL INVENTADA 10', 'MADRID', '28001', 'Madrid (Madrid)', null, 'no sé, preguntad'],
  ]), '2 Dirección a confirmar')
  XLSX.utils.book_append_sheet(wb, hoja('3 · No urgente', CAB3, [
    [91001, 'INVENTADA UNO', 'Teléfono', '600 000 000', null],
    [91001, 'INVENTADA UNO', 'Correo', null, 'Prueba@Ejemplo.invalid'],
    [91002, 'INVENTADA DOS', 'Teléfono', null, null],
  ]), '3 No urgente')
  return wb
}

const CAT: Catalogo = {
  municipios: {
    '28001': [{ municipio: 'Madrid', municipioDireccion: 'Madrid', tramos: 10 }],
    '28002': [{ municipio: 'Madrid', municipioDireccion: 'Madrid', tramos: 10 }],
    '28100': [{ municipio: 'Alcobendas', municipioDireccion: 'Alcobendas', tramos: 10 }],
    '08001': [{ municipio: 'Barcelona', municipioDireccion: 'Barcelona', tramos: 10 }],
  },
  provincias: { 28: 'Madrid', '08': 'Barcelona' },
}
const dato = (campo: Dato['campo'], ficha: string | null, qbo: string | null = null): Dato =>
  ({ campo, ficha, fuentes: qbo ? { qbo } : {}, coinciden: true, propuesta: null, fuente: null, porque: '', ojo: null, opciones: [], estado: 'mirar' })
const cliente = (codigo: number | null, datos: Dato[] = [], partyId = `p${codigo}`): Cliente =>
  ({ partyId, codigo, nombre: `CLIENTE INVENTADO ${codigo ?? 'SIN CODIGO'}`, seFactura: true, estado: 'mirar', notaNombre: null, datos })
const DATOS: DatosClientes = {
  resumen: { total: 0, bien: 0, solos: 0, mirar: 0, datosSolos: 0, porCampo: {} },
  clientes: [
    cliente(91001, [dato('nombre', 'EMPRESA INVENTADA UNO SL', 'EMPRESA INVENTADA UNO SL'), dato('calle', 'Calle Vieja 1')]),
    cliente(91002, [dato('nif', 'X0000000T')]),
    cliente(91003), cliente(null, [{ ...dato('codigo_cegid', null), propuesta: '91004' }], 'p91004'),
    cliente(91005), cliente(91006), cliente(91007), cliente(91008), cliente(91009), cliente(91010),
  ],
  bitrix: { copiar: false, porque: '' },
}

describe('R23k · las piezas', () => {
  it('código postal, NIF y ciudad', () => {
    expect(codigoPostal('8010')).toBe('08010')
    expect(codigoPostal('28001')).toBe('28001')
    expect(codigoPostal('28031 / 28051')).toBeNull()
    expect(nifValido('00000000-t')).toBe('00000000T')
    expect(nifValido('00000000A')).toBeNull()
    expect(nifValido('X0000000T')).toBe('X0000000T')
    expect(nifValido('B00000000')).toBe('B00000000')
    expect(ciudadDelCp('28100', 'alcobendas', CAT)).toEqual({ ciudad: 'Alcobendas' })
    expect(ciudadDelCp('28100', 'Getafe', CAT)).toHaveProperty('porque')
    expect(ciudadDelCp('99999', null, CAT)).toHaveProperty('porque')
  })
  it('la calle sola: sin el trozo cortado, sin el código postal y sin la ciudad', () => {
    expect(limpiarCalle('Avenida Inventada de Prueba 81, 4F, Mad', '28051', 'Madrid', 'Madrid')).toBe('Avenida Inventada de Prueba 81, 4F')
    expect(limpiarCalle('Calle Inventada Prueba 78 Bajo B, Madrid,', '28039', 'Madrid', 'Madrid')).toBe('Calle Inventada Prueba 78 Bajo B')
    expect(limpiarCalle('Calle Inventada 3 piso 4 c, Madrid, Carab', '28044', 'Madrid', 'Madrid')).toBe('Calle Inventada 3 piso 4 c')
    expect(limpiarCalle('CL DEL INVENTO , 30, INT, 1, IZQ - 28015 -', '28015', 'Madrid', 'Madrid')).toBe('CL DEL INVENTO, 30, INT, 1, IZQ')
    expect(limpiarCalle('C/ INVENTADA 1, Piso 1, Puerta D, 28850,', '28850', 'Torrejón de Ardoz', 'Madrid')).toBe('C/ INVENTADA 1, Piso 1, Puerta D')
    expect(limpiarCalle('CALLE INVENTADA', '28011', 'Madrid', 'Madrid')).toBe('CALLE INVENTADA')
  })
})

describe('R23k · el Excel inventado contra las fichas', () => {
  const filas = filasDelLibro(XLSX, libro())
  const l = leerRespuestas(filas, DATOS, CAT)
  const de = (codigo: string) => Object.fromEntries(l.cambios.filter((c) => c.codigo === codigo).map((c) => [c.campo, c.nuevo]))
  const no = (codigo: string) => l.noEntendidos.find((x) => x.codigo === codigo)

  it('lee las tres hojas, desde la fila de «Código»', () => {
    expect(filas.filter((f) => f.hoja === 'quien')).toHaveLength(6)
    expect(filas.filter((f) => f.hoja === 'direccion')).toHaveLength(10)
    expect(filas.filter((f) => f.hoja === 'noUrgente')).toHaveLength(3)
    expect(filas[0].fila).toBe(5)
  })
  it('hoja 1: nombre, NIF, «nombre · NIF» (con sociedad) y «mantener el código»', () => {
    expect(de('91002').nif).toBe('00000000T')
    expect(de('91003')).toMatchObject({ nombre: 'SOCIEDAD INVENTADA SL', nif: 'B00000000', tipo: 'company' })
    expect(de('91004')).toMatchObject({ codigo_cegid: '91004' })
    expect(l.cambios.find((c) => c.codigo === '91004')?.partyId).toBe('p91004')
    expect(no('91005')?.porque).toContain('no es un NIF que valga')
    expect(l.sinRespuesta.map((x) => x.codigo)).toContain('99999')
  })
  it('lo que QBO ya confirmó con el mismo valor no se vuelve a guardar', () => {
    expect(de('91001').nombre).toBeUndefined()
    expect(l.yaEstaban).toBe(1)
  })
  it('hoja 2: cada clase de respuesta', () => {
    expect(de('91001')).toMatchObject({ calle: 'CL INVENTADA 1 2 B', cp: '28001', ciudad: 'Madrid', provincia: 'Madrid' })
    expect(l.cambios.find((c) => c.codigo === '91001' && c.campo === 'calle')?.antes).toBe('Calle Vieja 1')
    expect(de('91002')).toMatchObject({ calle: 'Calle Inventada Larga 2, 4F', cp: '28002', ciudad: 'Madrid' })
    expect(de('91003')).toMatchObject({ calle: 'CL INVENTADA 3', cp: '08001', ciudad: 'Barcelona', provincia: 'Barcelona' })
    expect(de('91004')).toMatchObject({ cp: '28100', ciudad: 'Alcobendas' })
    expect(de('91005')).toMatchObject({ calle: 'CL INVENTADA, 5, INT', cp: '28001' })
    expect(de('91006')).toMatchObject({ calle: 'Calle Inventada 6, p03', cp: '28001', ciudad: 'Madrid', provincia: 'Madrid' })
    expect(de('91009')).toMatchObject({ calle: 'Calle Inventada 9', cp: '28001' })
  })
  it('lo que no se entiende no se guarda y dice por qué', () => {
    for (const c of ['91007', '91008', '91010']) expect(de(c)).toEqual({})
    expect(no('91007')?.porque).toContain('correcto')
    expect(no('91008')?.porque).toContain('no es uno solo')
    expect(no('91010')?.porque).toBeTruthy()
    expect(no('91007')?.partyId).toBe('p91007')
  })
  it('hoja 3: el teléfono de ERP10 si no hay respuesta; el correo escrito', () => {
    expect(de('91001')).toMatchObject({ telefono: '600000000', correo: 'prueba@ejemplo.invalid' })
    expect(l.sinRespuesta.some((x) => x.codigo === '91002' && x.que === 'Teléfono')).toBe(true)
  })
  it('la pregunta y el resumen', () => {
    expect(preguntaGuardar(l)).toBe(`Vas a guardar ${l.cambios.length} datos en ${l.fichas} fichas. ¿Guardar?`)
    expect(resumenLectura(l)).toContain('filas sin entender')
  })
  it('un Excel que no es el de QBO, en palabras', () => {
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['x']]), 'Hoja1')
    expect(() => filasDelLibro(XLSX, wb)).toThrow(/no es el de las respuestas de QBO/)
  })
})
