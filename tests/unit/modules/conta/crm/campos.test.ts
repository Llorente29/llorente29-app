// tests/unit/modules/conta/crm/campos.test.ts
//
// CRM26 · Lo puro de los campos propios del cliente y de la importación (src/modules/conta/crm/clientes/campos/modelo.ts).
import { describe, expect, it } from 'vitest'
import {
  celdaTexto, DESTINO_NIF, DESTINO_NOMBRE, filasParaImportar, fraseFila, moverCampo, partir, proponerMapeo, resumenImportar, sumar,
  valorParaEditar, verValor, type Campo, type ResultadoImportar,
} from '@/modules/conta/crm/clientes/campos/modelo'

const campo = (clave: string, nombre: string, tipo: Campo['tipo'], opciones: Campo['opciones'] = []): Campo =>
  ({ id: `id-${clave}`, clave, nombre, tipo, opciones, sensible: false, oculto: false, orden: 0, seccion: null })
const CAMPOS = [
  campo('correo', 'Correo', 'correo'), campo('telefono', 'Teléfono', 'telefono'), campo('direccion', 'Dirección', 'texto_largo'),
  campo('tipo_cliente', 'Tipo de cliente', 'lista', [{ clave: 'autonomo', nombre: 'Autónomo' }, { clave: 'sociedad', nombre: 'Sociedad' }]),
  campo('fecha_alta', 'Fecha de alta en el despacho', 'fecha'),
]

describe('verValor', () => {
  it('enseña cada tipo como lo lee una persona', () => {
    expect(verValor(campo('f', 'F', 'fecha'), '2025-02-03')).toBe('03/02/2025')
    expect(verValor(campo('s', 'S', 'si_no'), true)).toBe('Sí')
    expect(verValor(campo('s', 'S', 'si_no'), false)).toBe('No')
    expect(verValor(CAMPOS[3], 'sociedad')).toBe('Sociedad')
    expect(verValor({ ...CAMPOS[3], tipo: 'lista_multiple' }, ['autonomo', 'otra'])).toBe('Autónomo, otra')
    expect(verValor(campo('n', 'N', 'numero'), 1234.5)).toBe((1234.5).toLocaleString('es-ES'))
    expect(verValor(campo('t', 'T', 'texto'), '')).toBeNull()
    expect(verValor(campo('t', 'T', 'texto'), null)).toBeNull()
  })
  it('prepara el valor para editarlo', () => {
    expect(valorParaEditar(campo('s', 'S', 'si_no'), false)).toBe('no')
    expect(valorParaEditar({ ...CAMPOS[3], tipo: 'lista_multiple' }, null)).toEqual([])
    expect(valorParaEditar(campo('f', 'F', 'fecha'), '2025-02-03')).toBe('2025-02-03')
  })
})

describe('moverCampo', () => {
  it('cambia de sitio con el vecino y no se sale de los bordes', () => {
    expect(moverCampo(CAMPOS, 'id-telefono', -1).slice(0, 2)).toEqual(['id-telefono', 'id-correo'])
    expect(moverCampo(CAMPOS, 'id-correo', -1)[0]).toBe('id-correo')
    expect(moverCampo(CAMPOS, 'id-fecha_alta', 1).at(-1)).toBe('id-fecha_alta')
  })
})

describe('proponerMapeo', () => {
  it('casa cabeceras por nombre, sinónimo o clave, sin repetir destino', () => {
    const m = proponerMapeo(['Razón social', 'CIF', 'E-mail', 'Móvil', 'Tipo de cliente', 'fecha_alta', 'Email', 'Notas'], CAMPOS)
    expect(m).toEqual([DESTINO_NOMBRE, DESTINO_NIF, 'correo', 'telefono', 'tipo_cliente', 'fecha_alta', '', ''])
  })
  it('no casa un campo oculto', () => {
    expect(proponerMapeo(['Dirección'], CAMPOS.map((c) => (c.clave === 'direccion' ? { ...c, oculto: true } : c)))).toEqual([''])
  })
})

describe('filasParaImportar', () => {
  it('reparte las columnas, salta las filas vacías y numera como el Excel', () => {
    const filas = filasParaImportar([
      ['Ana Inventada', '00000000T', 'ana@ejemplo.invalid', '600000000', 'Autónomo', new Date(2024, 1, 3), 'x'],
      ['', '', '', '', '', '', ''],
      ['Otra', '', '', '', '', '', ''],
    ], [DESTINO_NOMBRE, DESTINO_NIF, 'correo', 'telefono', 'tipo_cliente', 'fecha_alta', ''])
    expect(filas).toEqual([
      { n: 2, nombre: 'Ana Inventada', nif: '00000000T', correo: 'ana@ejemplo.invalid', telefono: '600000000', campos: { tipo_cliente: 'Autónomo', fecha_alta: '03/02/2024' } },
      { n: 4, nombre: 'Otra', nif: '', correo: '', telefono: '', campos: {} },
    ])
  })
  it('celdaTexto quita espacios y pasa fechas a día/mes/año', () => {
    expect(celdaTexto('  x ')).toBe('x')
    expect(celdaTexto(12)).toBe('12')
    expect(celdaTexto(null)).toBe('')
    expect(celdaTexto(new Date(2020, 0, 9))).toBe('09/01/2020')
  })
  it('parte en trozos', () => {
    expect(partir([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(partir([], 2)).toEqual([])
  })
})

describe('resultado', () => {
  const r = (x: Partial<ResultadoImportar>): ResultadoImportar =>
    ({ probar: true, filas: 0, nuevos: 0, completados: 0, errores: 0, avisos: 0, detalle: [], importacion: null, ...x })
  it('suma las partes y dice lo que pasa, con contenido', () => {
    const s = sumar([r({ filas: 500, nuevos: 400, completados: 99, errores: 1 }), r({ filas: 20, nuevos: 20, avisos: 2 })])
    expect(s).toMatchObject({ filas: 520, nuevos: 420, completados: 99, errores: 1, avisos: 2 })
    expect(resumenImportar(s)).toBe('Vista previa de 520 filas: 420 clientes nuevos, 99 ya existen y se completan, 1 fila no se importa, 2 con avisos.')
    expect(resumenImportar(r({ probar: false, filas: 1, nuevos: 1 }))).toBe('Importada 1 fila: 1 cliente dado de alta, 0 completados.')
  })
  it('explica cada fila', () => {
    expect(fraseFila({ n: 2, accion: 'completar', nombre: 'A', como: 'nif', puestos: 2, avisos: [] }, false)).toBe('Ya es cliente (por su NIF): 2 campos vacíos rellenados.')
    expect(fraseFila({ n: 2, accion: 'nuevo', nombre: 'A', avisos: [] }, true)).toBe('Se dará de alta como cliente nuevo.')
    expect(fraseFila({ n: 2, accion: 'error', nombre: null, error: 'Sin nombre: no se importa.', avisos: [] }, true)).toBe('Sin nombre: no se importa.')
  })
})
