// tests/unit/modules/conta/laboral/erp10LaboralTraer.test.ts
//
// LAB3f · Los trabajadores de una empresa por la conexión con el laboral de Cegid (_shared/erp10LaboralTraer.ts), contra un
// DOBLE de la API con personas inventadas (nunca contra Cegid): qué sale en cada columna, que un 0 o un vacío no se manda y
// se dice, qué contrato se elige, que una lista a medias o una ficha que falla paran, las tandas, y que solo salen lecturas.

import { describe, expect, it } from 'vitest'
import { BASE_DIEZNOM, ClienteDiezNom } from '../../../../../supabase/functions/_shared/erp10Laboral'
import { COLUMNAS_CONEXION, contratoDe, filaDeFicha, leerTrabajadores, type ContextoEmpresa } from '../../../../../supabase/functions/_shared/erp10LaboralTraer'
import { contenidoDeLectura, empresasDeLaConexion, listadoDeLectura, resumenDeFaltas, sueldoEnCegid } from '@/modules/conta/laboral/importar/conexionCegid'

const HOY = '2026-12-28'
type Fila = Record<string, unknown>
const contrato = (x: Fila = {}): Fila => ({
  numeroContratacion: 1, fechaAlta: 20240301, fechaBaja: 0, codigoContrato: 200, codigoCategoria: 208, porcentajeIRPF: 12.5, coeficienteProporcionTiempoParcial: 500,
  grupoCotizacion: 5, centroTrabajo: 1, puestoTrabajo: 'CAMARERA', codigoOcupacion: 5120,
  detalleConceptosSalariales: [{ codigoConcepto: 1, descripcionConcepto: 'SALARIO BASE', imp: 1200.5, modalidadCobro: 1 }, { codigoConcepto: 9, descripcionConcepto: 'PLUS INVENTADO', imp: 0, modalidadCobro: 1 }], ...x,
})
const ficha = (codigo: number, x: Fila = {}): Fila => ({
  codigo, nombre: 'PERSONA', apellido1: 'INVENTADA', apellido2: `N${codigo}`, tipoVia: 'CL', nombreVia: 'INVENTADA', numeroVia: '3', escalera: '', piso: '2', puerta: 'B', codigoPostal: 8001,
  poblacion: 'VILLA INVENTADA', provincia: 'INVENTADA', telefonos: '', telefonoMovil: '600000000', email: 'persona@ejemplo.test', nif: '00000000T', numeroAfiliacion: '280000000001',
  fechaAlta: 20240301, fechaBaja: 0, categoria: 208, convenio: 12, codigoContrato: 200, fechaAntiguedad: 20240301, fechaNacimiento: 19900215, sexo: 2, centroTrabajo: 1, iban: 'ES0000000000000000000000',
  nacionalidad: 724, nivelFormativo: 23, detalleContrataciones: [contrato()], ...x,
})
const EMPRESA: Fila = { codigo: 1140, nombre: 'EMPRESA INVENTADA SL', cif: 'B00000000', cuentaCotizacion: '28000000001', cuentasCotizacionPorCentro: false, centrosDeTrabajo: [{ numeroCentro: 1, nombreCentro: 'OBRADOR', cuentaCotizacion: '28000000002' }] }
const ctx: ContextoEmpresa = { codigo: 1140, nombre: 'Empresa Inventada', nif: 'B00000000', cuenta: '28000000001', cuentaPorCentro: false, centros: new Map([[1, { numeroCentro: 1, nombreCentro: 'OBRADOR', cuentaCotizacion: '28000000002' }]]) }

function doble(fichas: Fila[], o: { total?: number; porPagina?: number; empresa?: Fila | null; mala?: number } = {}) {
  const pedidas: string[] = []
  const fetch = async (url: string, init: { method: string }) => {
    const ruta = url.replace(BASE_DIEZNOM, '')
    pedidas.push(`${init.method} ${ruta}`)
    const da = (status: number, body?: unknown) => ({ status, text: async () => (body === undefined ? '' : JSON.stringify(body)) })
    if (ruta === '/api/Auth/login') return da(200, { auth_token: 'T' })
    const q = new URLSearchParams(ruta.split('?')[1] ?? '')
    if (ruta.startsWith('/api/Employees/getEmpleadosLITE')) {
      const n = Number(q.get('$skip') ?? 0)
      const lite = fichas.map(({ codigo, fechaBaja }) => ({ codigo, fechaBaja }))
      return da(200, { resultadosTotales: o.total ?? fichas.length, datos: [lite.slice(n, n + (o.porPagina ?? 1000))] })
    }
    if (ruta.startsWith('/api/Employees/getEmpleado?')) {
      const c = Number(q.get('codigoTrabajador'))
      return c === o.mala ? da(500, 'x') : da(200, fichas.find((f) => f.codigo === c))
    }
    if (ruta.startsWith('/api/Company/getEmpresa')) return o.empresa === null ? da(400, 'x') : da(200, o.empresa ?? EMPRESA)
    if (ruta.startsWith('/api/WorkPlace/')) return da(200, { datos: [] })
    return da(404)
  }
  const api = new ClienteDiezNom({ claves: { client_id: 'a', client_secret: 'b', username: 'c', password: 'd' }, codigoEmpresa: 1140, fetch })
  return { api, pedidas }
}
const leer = (d: ReturnType<typeof doble>, x: Partial<Parameters<typeof leerTrabajadores>[1]> = {}) =>
  leerTrabajadores(d.api, { empresa: 1140, nombre: 'Empresa Inventada', conBajas: false, desde: 0, hoy: HOY, queda: () => true, ...x })

describe('LAB3f · una ficha de Cegid en las columnas del listado', () => {
  it('lo que viene relleno, en su columna', () => {
    const { datos } = filaDeFicha(ficha(7), ctx, HOY)
    expect(datos).toMatchObject({
      Empresa: '1140', 'NIF de la empresa': 'B00000000', Código: '7', Nombre: 'PERSONA', Nacimiento: '1990-02-15', 'Código postal': '08001', Domicilio: 'CL INVENTADA 3 2 B',
      Alta: '2024-03-01', 'Número de contrato': '1', Contrato: '200', Parcialidad: '500', 'Grupo de cotización': '5', Ocupación: '5120', Categoría: '208', Convenio: '12',
      Centro: 'OBRADOR', 'Cuenta de cotización': '28000000001', 'IRPF del contrato (%)': '12.5', 'Nivel formativo': '23', Nacionalidad: '724',
    })
    expect(datos.Baja).toBeUndefined()
    expect(JSON.parse(datos['Sueldo del contrato']!)).toEqual([{ codigo: 1, nombre: 'SALARIO BASE', importe: 1200.5, modalidad: 1 }])
  })

  it('un 0 o un vacío no se manda y se dice', () => {
    const { datos, falta } = filaDeFicha(ficha(7, {
      iban: '  ', numeroAfiliacion: '000000000000', nif: '', nacionalidad: 0, fechaNacimiento: 0, codigoPostal: 0, convenio: 0, email: null, telefonoMovil: '0', nombreVia: '', tipoVia: 'CL',
      detalleContrataciones: [contrato({ porcentajeIRPF: 0, coeficienteProporcionTiempoParcial: 0, grupoCotizacion: 0, codigoOcupacion: 0, detalleConceptosSalariales: [] })],
    }), ctx, HOY)
    for (const c of ['IBAN', 'Afiliación', 'NIF', 'Nacionalidad', 'Nacimiento', 'Código postal', 'Convenio', 'Correo', 'Móvil', 'Domicilio', 'Parcialidad', 'Grupo de cotización', 'Ocupación', 'IRPF del contrato (%)', 'Sueldo del contrato'] as const) {
      expect(datos[c], c).toBeUndefined()
    }
    expect(falta).toEqual(expect.arrayContaining(['IBAN', 'número de afiliación', 'NIF', 'nacionalidad', 'fecha de nacimiento', 'código postal', 'convenio', 'correo', 'teléfono', 'domicilio', 'parcialidad', 'grupo de cotización', 'ocupación (CNO)', '% de IRPF', 'conceptos del sueldo']))
    expect(Object.values(datos)).not.toContain('0')
  })

  it('el importe a 0 de un concepto se dice; el sexo, que viene en clave, no se da por sabido', () => {
    const { datos, falta } = filaDeFicha(ficha(7), ctx, HOY)
    expect(falta).toContain('importe de «PLUS INVENTADO»')
    expect(datos['Sexo (clave de Cegid)']).toBe('2')
    expect(Object.fromEntries(COLUMNAS_CONEXION)['Sexo (clave de Cegid)']).toBe('')
  })

  it('a jornada completa, un 0 de parcialidad no es un hueco', () => {
    const { falta } = filaDeFicha(ficha(7, { detalleContrataciones: [contrato({ codigoContrato: 100, coeficienteProporcionTiempoParcial: 0 })] }), ctx, HOY)
    expect(falta).not.toContain('parcialidad')
  })

  it('una fecha que no se entiende no se manda ni da de baja a nadie', () => {
    const { datos, falta } = filaDeFicha(ficha(7, { fechaBaja: 20261399 }), ctx, HOY)
    expect(datos.Baja).toBeUndefined()
    expect(falta).toContain('fecha de baja (no se entiende)')
  })

  it('de varios contratos, el último en vigor; sin ninguno, el último y se dice', () => {
    const viejo = contrato({ numeroContratacion: 1, fechaAlta: 20200101, fechaBaja: 20211231 })
    const vivo = contrato({ numeroContratacion: 2, fechaAlta: 20220101, fechaBaja: 20270131 })
    expect(contratoDe([viejo, vivo], HOY)).toMatchObject({ contrato: { numeroContratacion: 2 }, vivos: 1 })
    const f = filaDeFicha(ficha(7, { detalleContrataciones: [vivo, viejo] }), ctx, HOY)
    expect(f.datos).toMatchObject({ 'Número de contrato': '2', 'Final del contrato': '2027-01-31', 'Otros contratos en Cegid': '1' })
    expect(filaDeFicha(ficha(7, { detalleContrataciones: [viejo] }), ctx, HOY).falta).toContain('contrato en vigor (el último ya acabó)')
    expect(filaDeFicha(ficha(7, { detalleContrataciones: [vivo, contrato({ numeroContratacion: 3 })] }), ctx, HOY).falta.join()).toContain('tiene 2 y se trae el último')
  })
})

describe('LAB3f · la empresa entera', () => {
  it('sin pedirlo, los de baja se cuentan y no se leen; pidiéndolo, vienen todos', async () => {
    const fs = [ficha(1), ficha(2, { fechaBaja: 20250101 }), ficha(3, { fechaBaja: 20270101 })]
    const d = doble(fs)
    const t = await leer(d)
    expect(t).toMatchObject({ total: 3, deAlta: 2, deBaja: 1, pedidos: 2, sigue: null, avisos: [] })
    expect(t.filas.map((f) => f.codigo)).toEqual([1, 3])
    expect(d.pedidas.some((p) => p.includes('codigoTrabajador=2'))).toBe(false)
    expect((await leer(doble(fs), { conBajas: true })).filas).toHaveLength(3)
  })

  it('solo salen lecturas (y el login)', async () => {
    const d = doble([ficha(1)])
    await leer(d)
    expect(d.pedidas.filter((p) => !p.startsWith('GET '))).toEqual(['POST /api/Auth/login'])
  })

  it('por páginas, con orden y hasta el último', async () => {
    const d = doble([5, 4, 3, 2, 1].map((n) => ficha(n)), { porPagina: 2 })
    expect((await leer(d)).filas.map((f) => f.codigo)).toEqual([1, 2, 3, 4, 5])
    expect(d.pedidas.filter((p) => p.includes('$skip=')).every((p) => p.includes('$orderby=codigo'))).toBe(true)
  })

  it('se acaba el tiempo: sigue desde el último código, sin repetir ni saltar', async () => {
    const fs = [1, 2, 3].map((n) => ficha(n))
    const uno = await leer(doble(fs), { queda: () => false })
    expect(uno.filas.map((f) => f.codigo)).toEqual([1])
    expect(uno.sigue).toBe(1)
    expect((await leer(doble(fs), { desde: 1 })).filas.map((f) => f.codigo)).toEqual([2, 3])
  })

  it('una lista a medias, una ficha que falla u otra empresa paran', async () => {
    await expect(leer(doble([ficha(1)], { total: 4 }))).rejects.toThrow('hay 4 trabajadores y ha dado 1')
    await expect(leer(doble([ficha(1), ficha(2)], { mala: 2 }))).rejects.toThrow()
    await expect(leer(doble([ficha(1)], { empresa: { ...EMPRESA, codigo: 9 } }))).rejects.toThrow('ha contestado con la 9')
  })

  it('sin la ficha de la empresa se sigue por su código, y se dice', async () => {
    const t = await leer(doble([ficha(1)], { empresa: null }))
    expect(t.avisos.join()).toContain('NIF de la empresa')
    expect(t.filas[0].datos['NIF de la empresa']).toBeUndefined()
    expect(t.filas[0].datos.Centro).toBe('Centro 1')
  })
})

describe('LAB3f · en la pantalla', () => {
  it('lo leído es un listado con las columnas ya dichas, y sus huecos se cuentan por persona', async () => {
    const t = await leer(doble([ficha(1, { iban: '' }), ficha(2, { iban: '', email: '' })]))
    const l = { ...t, columnas: COLUMNAS_CONEXION.map(([a, b]) => [a, b] as [string, string]) } as Parameters<typeof listadoDeLectura>[0]
    const { leido, mapeo, falta } = listadoDeLectura(l)
    expect(leido.filas.map((f) => f.fila)).toEqual([1, 2])
    expect(mapeo.Afiliación).toBe('naf')
    expect(falta.get(2)).toContain('correo')
    expect(resumenDeFaltas(l)).toEqual(expect.arrayContaining([{ que: 'IBAN', n: 2 }, { que: 'correo', n: 1 }, { que: 'sexo', n: 2 }, { que: 'importe de algún concepto del sueldo', n: 2 }]))
    expect(contenidoDeLectura(l)).toBe(contenidoDeLectura(JSON.parse(JSON.stringify(l))))
    expect(sueldoEnCegid(leido.filas[0].datos).replace(/\s/g, ' ')).toBe('SALARIO BASE 1.200,50 € · IRPF 12,5 %')
    expect(sueldoEnCegid({})).toBe('')
  })

  it('cada dato sale de una sola columna y ninguna se repite', () => {
    const datos = COLUMNAS_CONEXION.map(([, d]) => d).filter(Boolean)
    expect(new Set(datos).size).toBe(datos.length)
    expect(new Set(COLUMNAS_CONEXION.map(([c]) => c)).size).toBe(COLUMNAS_CONEXION.length)
  })

  it('solo empresas abiertas y con código numérico', () => {
    expect(empresasDeLaConexion([
      { id: 'a', codigo: '0012', nombre: 'Zeta', company_id: 'x' }, { id: 'b', codigo: '7', nombre: null, company_id: 'y' },
      { id: 'c', codigo: '9', nombre: 'Sin abrir', company_id: null }, { id: 'd', codigo: 'A1', nombre: 'Rara', company_id: 'z' },
    ])).toEqual([{ id: 'b', codigo: '7', nombre: 'Empresa 7' }, { id: 'a', codigo: '12', nombre: 'Zeta' }])
  })
})
