// tests/unit/modules/conta/renta/anterior.test.ts
//
// REN5 · El lector del modelo 100 y su vista previa. El texto imita el orden del PDF de la AEAT (rótulo, valor, casilla); las personas son inventadas (T11).
import { describe, expect, it } from 'vitest'
import { claveComunidad, fecha, leerModelo100, sinRepetir } from '@/modules/conta/renta/anterior/modelo100'
import { filasDe, fraseDeCarga, leerLote, quePasa, resumenDeRenta, TIPO_LOTE } from '@/modules/conta/renta/anterior/lote'

const cabecera = (n: number) => ['Agencia Tributaria', 'Teléfono: 00 000 00 00', 'sede.agenciatributaria.gob.es', 'Modelo', '100', 'Impuesto sobre la Renta de las Personas Físicas', 'Ejercicio 2025', String(n)]
const PORTADA = ['Presentación realizada el:', '14-05-2026 a las 10:11:12', 'Número de justificante:', '1000000000000', 'Impuesto sobre la Renta de las Personas Físicas', 'Ejercicio 2025']
const DECLARANTE = ['NIF', '00000000T', '0001', 'Apellidos y nombre', 'PRUEBA INVENTADA ANA', '0002', 'Sexo', 'M', '0005', 'Estado civil', '(2) Casado/a', '0007', 'Fecha de nacimiento', '01/05/1980', '0010']
const CONYUGE = ['NIF', '00000001R', '0013', 'Apellidos y nombre', 'INVENTADO UNO', '0014', 'Fecha de nacimiento', '03/02/1979', '0060']
const HIJOS = [
  'NIF', '00000002W', '0075', 'Apellidos y nombre', 'INVENTADA DOS', '0076', 'Fecha de nacimiento', '07/06/2015', '0077', 'Clave de discapacidad', '(1) Igual o superior al 33 % e inferior al 65 %', '0079', 'Vinculación', '(B) Otra', '0080',
  'Apellidos y nombre', 'INVENTADO TRES', '0076', 'Fecha de nacimiento', '09/10/2020', '0077']
const CASAS = [
  'Contribuyente titular', 'Declarante', '0062', 'Porcentaje de propiedad', '50,00', '0063', 'Referencia catastral', '0000000AA0000A0000AA', '0066', 'Dirección del inmueble', 'CL INVENTADA 1', '0069', 'Vivienda habitual', 'X', '0070',
  'Contribuyente titular', 'Declarante', '0062', 'Porcentaje de propiedad', '100,00', '0063', 'Arrendamiento', 'X', '0075', 'Ingresos íntegros', '7.200,00', '0102', 'Rendimiento neto reducido.', '2.400,00', '0154',
  'Contribuyente titular.', 'CÓNYUGE', '0062', 'A disposición de sus titulares', 'X', '0073', 'Renta inmobiliaria imputada.', '310,50', '0089']
const COMUNIDAD = ['Tributación conjunta', 'X', '0069', 'en 2025', 'CASTILLA-LA MANCHA', '0070']
const pagina = (n: number, ...t: string[][]) => [...cabecera(n), ...t.flat(), String(n)]
const PDF = [PORTADA, pagina(2, DECLARANTE, CONYUGE, COMUNIDAD, HIJOS), pagina(3, CASAS, ['Resultado de la declaración', '-1.234,56', '0670'])]

describe('leerModelo100', () => {
  it('saca la familia, la comunidad, las casas y el resultado', () => {
    const r = leerModelo100(PDF)
    expect(r).toMatchObject({ nif: '00000000T', nombre: 'PRUEBA INVENTADA ANA', ejercicio: 2025, resultado: -123456 })
    expect(r.datos).toMatchObject({ modalidad: 'conjunta', comunidad: 'castilla_la_mancha', presentada: '2026-05-14', justificante: '1000000000000' })
    expect(r.datos.personas).toEqual([
      { papel: 'declarante', nombre: 'PRUEBA INVENTADA ANA', nif: '00000000T', nacimiento: '1980-05-01' },
      { papel: 'conyuge', nombre: 'INVENTADO UNO', nif: '00000001R', nacimiento: '1979-02-03' },
      { papel: 'descendiente', nombre: 'INVENTADA DOS', nif: '00000002W', nacimiento: '2015-06-07', discapacidad: 33, vinculacion: 'B' },
      // Un hijo sin NIF no se queda con el del anterior.
      { papel: 'descendiente', nombre: 'INVENTADO TRES', nacimiento: '2020-10-09' },
    ])
    expect(r.datos.casas).toEqual([{ uso: 'habitual', porcentaje: 50, referencia: '0000000AA0000A0000AA', direccion: 'CL INVENTADA 1' }, { uso: 'alquilada', porcentaje: 100, ingresos: 720000, neto: 240000 }, { uso: 'disposicion', imputada: 31050, delConyuge: true }])
  })
  it('un salto de página entre un rótulo y su valor no lo pierde', () => {
    const r = leerModelo100([PORTADA, pagina(2, DECLARANTE, ['Apellidos y nombre']), pagina(3, ['INVENTADO UNO', '0014', 'Resultado de la declaración', '10,00', '0670'])])
    expect(r.datos.personas[1]).toMatchObject({ papel: 'conyuge', nombre: 'INVENTADO UNO' })
  })
  it('dice por qué no se puede leer', () => {
    expect(() => leerModelo100([[], []])).toThrow('escaneado')
    expect(() => leerModelo100([Array.from({ length: 30 }, (_, k) => `Contrato ${k}`)])).toThrow('No es una declaración')
    expect(() => leerModelo100([pagina(2, Array.from({ length: 5 }, () => ['x', 'y', 'z']).flat())])).toThrow('NIF')
  })
  it('una fecha imposible no se guarda, y cada comunidad tiene su clave', () => {
    expect(fecha('31/02/2020')).toBeUndefined()
    expect(['MADRID', 'REGION DE MURCIA', 'CASTILLA Y LEÓN', 'COMUNITAT VALENCIANA', 'ILLES BALEARS', 'LA RIOJA', 'CATALUÑA', 'NINGUNA'].map(claveComunidad)).toEqual(['madrid', 'murcia', 'castilla_y_leon', 'valenciana', 'baleares', 'la_rioja', 'cataluna', null])
  })
  it('de una rectificativa se queda la última', () => {
    const a = leerModelo100(PDF), b = { ...a, resultado: 5, datos: { ...a.datos, presentada: '2026-06-01' } }
    expect(sinRepetir([b, a])).toEqual([b])
  })
})

describe('la vista previa', () => {
  const r = leerModelo100(PDF), otra = { ...r, nif: '00000001R', nombre: 'ZOE INVENTADA', ejercicio: 2024 }
  it('dice de quién es cada una y qué pasará, sin esconder las de otro año', () => {
    const f = filasDe([r, otra], [{ nif: '00000000T', cliente: 'x', cliente_nombre: 'Ana', activo: true, ya: true, abierta: true }], 2025)
    expect(f.map(quePasa)).toEqual(['Es la de 2024', 'ya estaba: se sustituye · renta abierta'])
    expect(quePasa(filasDe([r], [], 2025)[0])).toBe('sin ficha de cliente')
    expect(resumenDeRenta(r)).toBe('Conjunta · Castilla-La Mancha · cónyuge, 2 hijos · 3 inmuebles (1 alquilado)')
  })
  it('un fichero de rentas va entero o no va', () => {
    expect(leerLote(JSON.stringify({ tipo: TIPO_LOTE, rentas: [r] }))).toEqual([r])
    expect(() => leerLote(JSON.stringify({ tipo: TIPO_LOTE, rentas: [r, { ...r, nif: 'x' }] }))).toThrow('número 2')
    expect(() => leerLote('[]')).toThrow('No es un fichero de rentas')
    expect(() => leerLote('null')).toThrow('No es un fichero de rentas')
  })
  it('al guardar dice cuántas', () => {
    expect(fraseDeCarga({ nuevas: 302, sustituidas: 0, rellenadas: 1 }, 2025)).toBe('302 rentas de 2025 guardadas. 1 renta abierta de 2026 ya tiene la familia puesta.')
    expect(fraseDeCarga({ nuevas: 0, sustituidas: 1, rellenadas: 0 }, 2025)).toBe('1 sustituida.')
  })
})
