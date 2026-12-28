// tests/unit/modules/conta/laboral/listadoCegid.test.ts
//
// LAB3c · El lector del «Listado de trabajadores» de Cegid, con un listado INVENTADO que tiene la misma forma que el real:
// títulos encima, cabecera en la fila 6 con «Coeficiente» en la 5, «Nombre» dos veces, columnas de descripción sin título,
// ceros que son «sin dato», códigos postales sin su cero y una persona en dos empresas. Ningún dato real.

import * as XLSX from 'xlsx'
import { describe, expect, it } from 'vitest'
import { ErrorDeListado, avisoDeColumna, fechaDeSerie, leerListado, proponerMapeo } from '@/modules/conta/laboral/importar/listadoCegid'
import { desgloseDelEnsayo, estaPorDecidir, faltaPorDecir, filasSinContratoNiAfiliacion, filtrarFilas, textoDeTraidas } from '@/modules/conta/laboral/importar/listadoRevision'

const CAB = ['Empresa', 'Nombre', 'CIF', '', 'Código', 'Ctr.', 'Nombre', 'N.I.F.', 'Nº afiliación', 'Alta', 'Final', 'Antiguedad', 'Nacimiento',
  'Domicilio', 'C.P.', 'Población', 'Provincia', 'Teléfono', 'Tel. móvil', 'Correo electrónico', 'IBAN', 'Contrato', 'Nacion.',
  'Nivel formativo', ' ', 'Centro', ' ', 'Convenio', ' ', 'Categoría', ' ', 'Puesto', ' ', 'T. Parcial', 'Sexo', 'Minusv.', 'Grupo', ' ', 'C.N.O.']

function persona(emp: string, cod: string, nombre: string, extra: Partial<Record<string, unknown>> = {}): unknown[] {
  const base: Record<string, unknown> = {
    Empresa: emp, 'Nombre#1': `EMPRESA INVENTADA ${emp}`, CIF: `B000000${emp}`, Código: cod, 'Ctr.': '1', 'Nombre#2': nombre, 'N.I.F.': `0000000${cod}Z`,
    'Nº afiliación': '000000000000', Alta: new Date(2024, 2, 4), Final: null, Antiguedad: null, Nacimiento: new Date(1990, 0, 15),
    Domicilio: 'CALLE INVENTADA 1', 'C.P.': '28001', Población: 'MADRID', Provincia: 'MADRID', Teléfono: '', 'Tel. móvil': '', 'Correo electrónico': '', IBAN: '',
    Contrato: '0', 'Nacion.': '724', 'Nivel formativo': '0', 'Nivel formativo#2': '', Centro: '0', 'Centro#2': '', Convenio: '0', 'Convenio#2': '',
    Categoría: '0', 'Categoría#2': 'Sin categoría', Puesto: '0', 'Puesto#2': '', 'T. Parcial': 0, Sexo: 'Mujer', 'Minusv.': '0', Grupo: '0', 'Grupo#2': '', 'C.N.O.': '0',
    ...extra,
  }
  let n1 = 0; let n2 = 0; let nf = 0; let ce = 0; let co = 0; let ca = 0; let pu = 0; let gr = 0
  return CAB.map((c) => {
    if (c === 'Nombre') return base[n1++ === 0 ? 'Nombre#1' : 'Nombre#2']
    if (c === 'Nivel formativo') return base['Nivel formativo']
    if (c === 'Centro') return base.Centro
    if (c === 'Convenio') return base.Convenio
    if (c === 'Categoría') return base.Categoría
    if (c === 'Puesto') return base.Puesto
    if (c === 'Grupo') return base.Grupo
    if (c === ' ') { nf++; return [base['Nivel formativo#2'], base['Centro#2'], base['Convenio#2'], base['Categoría#2'], base['Puesto#2'], base['Grupo#2']][nf - 1] }
    void n2; void ce; void co; void ca; void pu; void gr
    return base[c] ?? null
  })
}

function listado(filas: unknown[][], antes: unknown[][] = []): Uint8Array {
  const aoa: unknown[][] = [
    ['', '', '', '', '', 'LISTADO INVENTADO'], [], ['Empresas: de la 1 a la 99'], [],
    ...antes,
    CAB.map((_, i) => (i === 33 ? 'Coeficiente' : null)),
    CAB, [],
    ...filas,
  ]
  // La fila de «Coeficiente» va justo encima de la cabecera.
  const libro = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(aoa, { cellDates: true }), 'Datos')
  return new Uint8Array(XLSX.write(libro, { type: 'array', bookType: 'xlsx', cellDates: true }))
}

const FILAS = [
  persona('1', '1', 'ANA INVENTADA UNO', { Contrato: '200', Convenio: '115', 'Convenio#2': 'HOSTELERIA INVENTADA', 'T. Parcial': 0.5, 'Puesto#2': 'COCINERA INVENTADA', Puesto: '7', 'C.P.': '8001', Grupo: '4', 'Grupo#2': 'Ayudantes' }),
  persona('1', '2', 'BEA INVENTADA DOS', { Final: new Date(2027, 4, 21), Centro: '1', 'Centro#2': 'LOCAL INVENTADO' }),
  persona('2', '1', 'ANA INVENTADA UNO', { Teléfono: '910000000' }),   // la misma persona, en otra empresa
]

describe('leerListado (listado inventado con la forma del de Cegid)', () => {
  const l = leerListado(listado(FILAS), 'listado.xlsx')

  it('encuentra la cabecera, junta «Coeficiente» con «T. Parcial» y no inventa filas', () => {
    expect(l.filaCabecera).toBe(6)
    expect(l.filas).toHaveLength(3)
    expect(l.columnas).toContain('Coeficiente T. Parcial')
    expect(l.filas.map((f) => f.fila)).toEqual([8, 9, 10])
  })

  it('distingue los dos «Nombre» y da título a las descripciones sin título', () => {
    expect(l.columnas).toContain('Empresa · Nombre')
    expect(l.columnas).toContain('Nombre')
    expect(l.columnas).toContain('Centro (descripción)')
    expect(l.columnas).toContain('Grupo (descripción)')
    expect(new Set(l.columnas).size).toBe(l.columnas.length)
  })

  it('el 0 de Cegid es «sin dato»; las fechas salen AAAA-MM-DD; el código postal recupera su cero', () => {
    const a = l.filas[0].datos
    expect(a['Contrato']).toBe('200')
    expect(a['Nº afiliación']).toBeUndefined()
    expect(a['Convenio']).toBe('115')
    expect(a['Alta']).toBe('2024-03-04')
    expect(a['Nacimiento']).toBe('1990-01-15')
    expect(a['C.P.']).toBe('08001')
    expect(a['Coeficiente T. Parcial']).toBe('0.5')
    expect(l.filas[1].datos['Contrato']).toBeUndefined()
    expect(l.filas[1].datos['Coeficiente T. Parcial']).toBeUndefined()
    expect(l.filas[1].datos['Final']).toBe('2027-05-21')
    expect(l.filas[0].datos['Código']).toBe('1')
  })

  it('una persona en dos empresas son dos filas', () => {
    expect(l.filas[0].datos['N.I.F.']).toBe(l.filas[2].datos['N.I.F.'])   // el mismo NIF inventado en dos empresas
    expect(l.filas.map((f) => f.datos['Empresa'])).toEqual(['1', '1', '2'])
  })

  it('deja fuera los totales, las filas que solo dicen la empresa y las vacías', () => {
    const r = leerListado(listado([FILAS[0], ['TOTAL EMPRESA 1', null, null, null, null, 2], [], FILAS[1]]), 'l.xlsx')
    expect(r.filas).toHaveLength(2)
    expect(r.fuera.totales).toBe(1)
  })

  it('un número de Excel en una columna de fecha es una fecha', () => {
    expect(fechaDeSerie(45355)).toBe('2024-03-04')
  })

  it('un PDF o algo que no es una tabla se dice con palabras de oficina', () => {
    expect(() => leerListado(new TextEncoder().encode('%PDF-1.4 inventado'), 'listado.pdf')).toThrow(/XLS/)
    expect(() => leerListado(new TextEncoder().encode('hola\nque tal'), 'listado.csv')).toThrow(ErrorDeListado)
  })

  it('un CSV con punto y coma también se lee', () => {
    const csv = ['Empresa;Nombre;CIF;Código;Nombre;N.I.F.;Alta', '1;EMPRESA X;B1;1;PERSONA X;11111111A;04/03/2024', '1;EMPRESA X;B1;2;PERSONA Y;22222222B;05/03/2024'].join('\n')
    const r = leerListado(new TextEncoder().encode(csv), 'l.csv')
    expect(r.filas).toHaveLength(2)
    expect(r.columnas).toContain('Empresa · Nombre')
  })
})

describe('proponerMapeo', () => {
  const m = proponerMapeo(leerListado(listado(FILAS), 'l.xlsx').columnas)
  it('reconoce lo que Cegid llama de cada manera', () => {
    expect(m['Empresa']).toBe('empresa_codigo')
    expect(m['Empresa · CIF']).toBe('empresa_nif')
    expect(m['Código']).toBe('trabajador_codigo')
    expect(m['Nombre']).toBe('nombre')
    expect(m['N.I.F.']).toBe('nif')
    expect(m['Nº afiliación']).toBe('naf')
    expect(m['Final']).toBe('contrato_fin')   // un «Final» futuro es el fin previsto, no una baja
    expect(m['Coeficiente T. Parcial']).toBe('coef_parcial')
    expect(m['Puesto (descripción)']).toBe('puesto')
    expect(m['Centro (descripción)']).toBe('centro')
    expect(m['Convenio']).toBe('convenio')
    expect(m['Grupo']).toBe('grupo_cotizacion')
    expect(m['C.N.O.']).toBe('ocupacion')
  })
  it('lo que no reconoce queda sin asignar, y cada dato sale de una sola columna', () => {
    expect(m['Empresa · Nombre']).toBe('')
    expect(m['Ctr.']).toBe('')
    expect(m['Bonif.1º'] ?? '').toBe('')
    const usados = Object.values(m).filter(Boolean)
    expect(new Set(usados).size).toBe(usados.length)
  })
  it('falta por decir lo mínimo', () => {
    expect(faltaPorDecir({ a: 'nombre' }).map((f) => f.dato)).toEqual(['empresa', 'trabajador'])
    expect(faltaPorDecir(m)).toEqual([])
  })
})

describe('el paso «Revisar»', () => {
  const r = { filas: 10, acciones: { crear: 5, completar: 1, igual: 1, espera_empresa: 2, duda: 1, ignorar: 0 }, empresas: { crear: 2, completar: 1, espera_empresa: 1 },
    con_diferencias: 0, con_avisos: 0, centros_sin_casar: [], ya_no_vienen: [], huella: 'x' }
  it('el desglose suma la cifra principal', () => {
    const d = desgloseDelEnsayo(r)
    expect(d.grupos.reduce((n, g) => n + g.n, 0)).toBe(d.total)
    expect(d.cuadra).toBe(true)
  })
  it('se filtra por estado y por texto, sin esconder nada con «todas»', () => {
    const filas = [
      { id: 'a', fila_n: 1, accion: 'crear' as const, mensajes: [], diferencias: 0, elegido: null },
      { id: 'b', fila_n: 2, accion: 'duda' as const, mensajes: ['No se entiende la fecha'], diferencias: 0, elegido: null },
    ]
    const texto = (n: number) => (n === 1 ? 'Empresa 1 ANA' : 'Empresa 2 BEA')
    expect(filtrarFilas(filas, 'todos', '', texto)).toHaveLength(2)
    expect(filtrarFilas(filas, 'duda', '', texto)).toHaveLength(1)
    expect(filtrarFilas(filas, 'con_aviso', '', texto)).toHaveLength(1)
    expect(filtrarFilas(filas, 'todos', 'ana', texto)).toHaveLength(1)
  })
  it('lo traído se dice con números', () => {
    expect(textoDeTraidas({ creadas: 98, empresas: 41, completadas: 0, iguales: 0, esperan: 30, dudas: 2, apartadas: 0, filas: 130 }))
      .toBe('Creadas 98 fichas en 41 empresas. 30 esperan a que su empresa esté en Sumied. 2 con dudas.')
  })
})

describe('sin contrato ni afiliación (regla 9: no ensucian el número de trabajadores)', () => {
  const l = leerListado(listado(FILAS), 'l.xlsx')
  const sin = filasSinContratoNiAfiliacion(l.filas, 'Contrato', 'Nº afiliación')
  it('solo cuenta quien no trae ninguno de los dos', () => {
    // FILAS: la primera trae contrato; la segunda y la tercera, ninguno de los dos (la afiliación inventada es 0).
    expect([...sin]).toEqual([9, 10])
    expect(filasSinContratoNiAfiliacion(l.filas, undefined, 'Nº afiliación').size).toBe(0)
  })
  const f = (fila_n: number, accion: 'crear' | 'ignorar', elegido: { accion?: string } | null) => ({ id: `f${fila_n}`, fila_n, accion, mensajes: [], diferencias: 0, elegido })
  const filas = [f(8, 'crear', null), f(9, 'ignorar', { accion: 'ignorar' }), f(10, 'ignorar', { accion: 'ignorar' }), f(11, 'ignorar', { accion: 'ignorar' })]
  it('«por decidir» sale de las apartadas y el desglose sigue sumando', () => {
    const r = { filas: 4, acciones: { crear: 1, completar: 0, igual: 0, espera_empresa: 0, duda: 0, ignorar: 3 }, empresas: { crear: 1, completar: 0, espera_empresa: 0 },
      con_diferencias: 0, con_avisos: 0, centros_sin_casar: [], ya_no_vienen: [], huella: 'x' }
    const por = filas.filter((x) => estaPorDecidir(x, sin)).length
    expect(por).toBe(2)
    const d = desgloseDelEnsayo(r, por)
    expect(d.grupos.find((g) => g.estado === 'por_decidir')?.n).toBe(2)
    expect(d.grupos.find((g) => g.estado === 'ignorar')?.n).toBe(1)
    expect(d.cuadra).toBe(true)
  })
  it('se filtran aparte de las demás apartadas', () => {
    const texto = () => ''
    expect(filtrarFilas(filas, 'por_decidir', '', texto, sin).map((x) => x.fila_n)).toEqual([9, 10])
    expect(filtrarFilas(filas, 'ignorar', '', texto, sin).map((x) => x.fila_n)).toEqual([11])
  })
})

describe('la propuesta con las cabeceras exactas del listado de Julio (27/12)', () => {
  // Solo los nombres de las columnas, tal como los saca el lector (42 del Excel, 41 con datos). Ningún valor.
  const COLUMNAS = ['Empresa', 'Empresa · Nombre', 'Empresa · CIF', 'Código', 'Ctr.', 'Nombre', 'N.I.F.', 'Nº afiliación', 'Alta', 'Final', 'Antiguedad', 'Nacimiento',
    'Domicilio', 'C.P.', 'Población', 'Provincia', 'Teléfono', 'Tel. móvil', 'Correo electrónico', 'IBAN', 'Contrato', 'Nacion.', 'Nivel formativo',
    'Nivel formativo (descripción)', 'Centro', 'Centro (descripción)', 'Convenio', 'Convenio (descripción)', 'Categoría', 'Categoría (descripción)', 'Puesto',
    'Puesto (descripción)', 'Coeficiente T. Parcial', 'Bonif.1º', 'Bonif.2º', 'Bonif.3º', 'Sexo', 'Minusv.', 'Grupo', 'Grupo (descripción)', 'C.N.O.']
  const m = proponerMapeo(COLUMNAS)
  it('cada columna, a lo suyo', () => {
    expect(m).toEqual({
      'Empresa': 'empresa_codigo', 'Empresa · Nombre': '', 'Empresa · CIF': 'empresa_nif', 'Código': 'trabajador_codigo', 'Ctr.': '', 'Nombre': 'nombre',
      'N.I.F.': 'nif', 'Nº afiliación': 'naf', 'Alta': 'alta', 'Final': 'contrato_fin', 'Antiguedad': 'antiguedad', 'Nacimiento': 'nacimiento',
      'Domicilio': 'domicilio', 'C.P.': 'cp', 'Población': 'poblacion', 'Provincia': 'provincia', 'Teléfono': 'telefono', 'Tel. móvil': 'movil',
      'Correo electrónico': 'email', 'IBAN': 'iban', 'Contrato': 'contrato_codigo', 'Nacion.': 'nacionalidad', 'Nivel formativo': '',
      'Nivel formativo (descripción)': 'nivel_formativo', 'Centro': '', 'Centro (descripción)': 'centro', 'Convenio': 'convenio', 'Convenio (descripción)': '',
      'Categoría': 'categoria', 'Categoría (descripción)': '', 'Puesto': '', 'Puesto (descripción)': 'puesto', 'Coeficiente T. Parcial': 'coef_parcial',
      'Bonif.1º': '', 'Bonif.2º': '', 'Bonif.3º': '', 'Sexo': 'sexo', 'Minusv.': 'discapacidad', 'Grupo': 'grupo_cotizacion', 'Grupo (descripción)': '', 'C.N.O.': 'ocupacion',
    })
  })
  it('una columna que no es lo que se dijo se avisa por sus ejemplos (un desplegable movido sin querer)', () => {
    expect(avisoDeColumna('poblacion', ['17', '319', '335'])).toMatch(/texto/)
    expect(avisoDeColumna('poblacion', ['MADRID', 'GETAFE'])).toBeNull()
    expect(avisoDeColumna('empresa_codigo', ['17', '319', '335'])).toBeNull()
    expect(avisoDeColumna('contrato_fin', ['2027-05-21'])).toBeNull()
    expect(avisoDeColumna('alta', ['MADRID'])).toMatch(/fechas/)
    expect(avisoDeColumna('', ['x'])).toBeNull()
  })
})
