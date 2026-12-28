// tests/unit/modules/conta/laboral/erp10LaboralTraer.test.ts
//
// LAB3f · Los trabajadores de una empresa por la conexión con el laboral de Cegid (_shared/erp10LaboralTraer.ts), contra un
// DOBLE de la API con personas inventadas (nunca contra Cegid): qué sale en cada columna, que un 0 o un vacío no se manda y
// se dice, qué contrato se elige, que una lista a medias o una ficha que falla paran, las tandas, y que solo salen lecturas.

import { describe, expect, it } from 'vitest'
import { BASE_DIEZNOM, ClienteDiezNom } from '../../../../../supabase/functions/_shared/erp10Laboral'
import { COLUMNAS_CONEXION, COLUMNAS_CONTRATOS, contratoDe, filaDeFicha, leerTrabajadores, situacion, type ContextoEmpresa } from '../../../../../supabase/functions/_shared/erp10LaboralTraer'
import { avisosDeLectura, codigoDelNombre, contarAcciones, contenidoDeLectura, empresasDeLaConexion, filasDeContratos, filasPorAclarar, juntarContratos, listadoDeLectura, nombreDeLectura, personaDeContrato, resumenDeVacios, sueldoEnCegid } from '@/modules/conta/laboral/importar/conexionCegid'

import { enOrden, sumar, traidosPorCodigo, type PasoEmpresa } from '@/modules/conta/laboral/importar/todas'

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
const ctx: ContextoEmpresa = { codigo: 1140, nombre: 'Empresa Inventada', nif: 'B00000000', nominas: null, cuenta: '28000000001', cuentaPorCentro: false, centros: new Map([[1, { numeroCentro: 1, nombreCentro: 'OBRADOR', cuentaCotizacion: '28000000002' }]]) }

function doble(fichas: Fila[], o: { total?: number; porPagina?: number; empresa?: Fila | null; mala?: number; nominas?: Fila[] | null } = {}) {
  const pedidas: string[] = []
  const fetch = async (url: string, init: { method: string }) => {
    const ruta = url.replace(BASE_DIEZNOM, '')
    pedidas.push(`${init.method} ${ruta}`)
    const da = (status: number, body?: unknown) => ({ status, text: async () => (body === undefined ? '' : JSON.stringify(body)) })
    if (ruta === '/api/Auth/login') return da(200, { auth_token: 'T' })
    const q = new URLSearchParams(ruta.split('?')[1] ?? '')
    if (ruta.startsWith('/api/Employees/getEmpleadosLITE')) {
      const n = Number(q.get('$skip') ?? 0)
      const lite = fichas.map(({ codigo, fechaAlta, fechaBaja }) => ({ codigo, fechaAlta, fechaBaja }))
      return da(200, { resultadosTotales: o.total ?? fichas.length, datos: [lite.slice(n, n + (o.porPagina ?? 1000))] })
    }
    if (ruta.startsWith('/api/Employees/getEmpleado?')) {
      const c = Number(q.get('codigoTrabajador'))
      return c === o.mala ? da(500, 'x') : da(200, fichas.find((f) => f.codigo === c))
    }
    if (ruta.startsWith('/api/Company/getEmpresa')) return o.empresa === null ? da(400, 'x') : da(200, o.empresa ?? EMPRESA)
    if (ruta.startsWith('/api/Payroll/getListadoNominas/1140/2026/11')) return o.nominas === null ? da(500, 'x') : da(200, { datos: [o.nominas ?? []] })
    if (ruta.startsWith('/api/Payroll/')) return da(204)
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
      Alta: '2024-03-01', 'Número de contrato en Cegid': '1', Contrato: '200', 'Parcialidad (como la da Cegid)': '500', 'Grupo de cotización': '5', Ocupación: '5120', Categoría: '208', Convenio: '12',
      Centro: 'OBRADOR', 'Cuenta de cotización': '28000000001', 'IRPF del contrato (%)': '12.5', 'Nivel formativo': '23', 'Nacionalidad (clave de Cegid)': '724',
    })
    expect(datos.Baja).toBeUndefined()
    expect(JSON.parse(datos['Sueldo del contrato']!)).toEqual([{ codigo: 1, nombre: 'SALARIO BASE', importe: 1200.5, modalidad: 1 }])
  })

  it('un 0 o un vacío no se manda y se dice', () => {
    const { datos, vacio } = filaDeFicha(ficha(7, {
      iban: '  ', numeroAfiliacion: '000000000000', nif: '', nacionalidad: 0, fechaNacimiento: 0, codigoPostal: 0, convenio: 0, email: null, telefonoMovil: '0', nombreVia: '', tipoVia: 'CL',
      detalleContrataciones: [contrato({ porcentajeIRPF: 0, coeficienteProporcionTiempoParcial: 0, grupoCotizacion: 0, codigoOcupacion: 0, detalleConceptosSalariales: [] })],
    }), ctx, HOY)
    for (const c of ['IBAN', 'Afiliación', 'NIF', 'Nacionalidad (clave de Cegid)', 'Nacimiento', 'Código postal', 'Convenio', 'Correo', 'Móvil', 'Domicilio', 'Parcialidad (como la da Cegid)', 'Grupo de cotización', 'Ocupación', 'IRPF del contrato (%)', 'Sueldo del contrato'] as const) {
      expect(datos[c], c).toBeUndefined()
    }
    expect(vacio).toEqual(expect.arrayContaining(['IBAN', 'número de afiliación', 'NIF', 'nacionalidad', 'fecha de nacimiento', 'código postal', 'convenio', 'correo', 'teléfono', 'domicilio', 'parcialidad', 'grupo de cotización', 'ocupación (CNO)', '% de IRPF', 'conceptos del sueldo']))
    expect(Object.values(datos)).not.toContain('0')
  })

  it('el importe a 0 de un concepto se dice; las claves sin confirmar no son de ninguna casilla de la ficha', () => {
    const { datos, vacio } = filaDeFicha(ficha(7), ctx, HOY)
    expect(vacio).toEqual(['importe de «PLUS INVENTADO»'])
    expect(datos['Sexo (clave de Cegid)']).toBe('2')
    const dato = Object.fromEntries(COLUMNAS_CONEXION)
    for (const c of ['Sexo (clave de Cegid)', 'Nacionalidad (clave de Cegid)', 'Parcialidad (como la da Cegid)', 'Número de contrato en Cegid', 'Sueldo del contrato', 'IRPF del contrato (%)']) expect(dato[c], c).toBe('')
  })

  it('a jornada completa, un 0 de parcialidad no es un hueco', () => {
    const { vacio } = filaDeFicha(ficha(7, { detalleContrataciones: [contrato({ codigoContrato: 100, coeficienteProporcionTiempoParcial: 0 })] }), ctx, HOY)
    expect(vacio).not.toContain('parcialidad')
  })

  it('una baja que no se entiende, o anterior al alta, aparta: ni de alta ni de baja sin que alguien lo diga', () => {
    const rara = filaDeFicha(ficha(7, { fechaBaja: 20261399 }), ctx, HOY)
    expect(rara.datos.Baja).toBeUndefined()
    expect(rara.aparta).toContain('No se entiende su fecha de baja')
    const reingreso = filaDeFicha(ficha(7, { fechaAlta: 20260901, fechaBaja: 20250630 }), ctx, HOY)
    expect(reingreso.datos.Baja).toBeUndefined()
    expect(reingreso.aparta).toContain('puede ser un reingreso')
    expect(situacion({ fechaAlta: 20260901, fechaBaja: 20250630 }, HOY).deAlta).toBe(true)
    expect(filaDeFicha(ficha(7, { fechaBaja: 20250630 }), ctx, HOY)).toMatchObject({ datos: { Baja: '2025-06-30' }, aparta: null })
  })

  it('de varios contratos, el que está en vigor hoy; una renovación ya apuntada no se adelanta', () => {
    const viejo = contrato({ numeroContratacion: 1, fechaAlta: 20200101, fechaBaja: 20211231 })
    const hoy = contrato({ numeroContratacion: 2, fechaAlta: 20220101, fechaBaja: 20261231 })
    const enero = contrato({ numeroContratacion: 3, fechaAlta: 20270101 })
    expect(contratoDe([viejo, hoy, enero], HOY)).toMatchObject({ contrato: { numeroContratacion: 2 }, estado: 'en vigor', vivos: 1 })
    const f = filaDeFicha(ficha(7, { detalleContrataciones: [enero, hoy, viejo] }), ctx, HOY)
    expect(f.datos).toMatchObject({ 'Inicio del contrato': '2022-01-01', 'Final del contrato': '2026-12-31' })
    expect(f.avisos).toEqual(['Tiene otro contrato que empieza el 01/01/2027: no se trae hasta entonces.'])
    expect(filaDeFicha(ficha(7, { detalleContrataciones: [viejo, enero] }), ctx, HOY).avisos).toEqual(['Su contrato empieza el 01/01/2027.'])
    expect(filaDeFicha(ficha(7, { detalleContrataciones: [viejo] }), ctx, HOY).avisos).toEqual(['Sigue de alta, pero su último contrato en Cegid ya acabó.'])
    expect(filaDeFicha(ficha(7, { detalleContrataciones: [hoy, contrato({ numeroContratacion: 4, fechaAlta: 20250101 })] }), ctx, HOY).avisos).toEqual(['Tiene 2 contratos en vigor a la vez: se trae el último.'])
  })

  it('los contratos que ya acabaron van detrás del que está en vigor, cada uno solo con lo suyo', () => {
    const f = filaDeFicha(ficha(7, { detalleContrataciones: [
      contrato({ numeroContratacion: 1, fechaAlta: 20200101, fechaBaja: 20201231, codigoContrato: 402, puestoTrabajo: 'AYUDANTE', centroTrabajo: 0 }),
      contrato({ numeroContratacion: 4, fechaAlta: 20240301 }),
      contrato({ numeroContratacion: 2, fechaAlta: 20220101, fechaBaja: 20220630 }), contrato({ numeroContratacion: 3, fechaAlta: 20220101, fechaBaja: 20221231 }),
      contrato({ numeroContratacion: 5, fechaAlta: 20230501, fechaBaja: 20230101 }), contrato({ numeroContratacion: 6, fechaAlta: 20270101 }),
    ] }), ctx, HOY)
    expect(f.contratos.map((c) => [c['Número de contrato'], c['Inicio del contrato'], c['Final del contrato']])).toEqual([
      ['4', '2024-03-01', undefined], ['3', '2022-01-01', '2022-12-31'], ['1', '2020-01-01', '2020-12-31']])
    expect(f.avisos).toEqual(['Tiene otro contrato que empieza el 01/01/2027: no se trae hasta entonces.', '2 contratos anteriores no se traen: sin fechas claras o con el mismo inicio que otro.'])
    expect(f.contratos[0]).toMatchObject({ Empresa: '1140', Código: '7', NIF: '00000000T', Convenio: '12', Centro: 'OBRADOR' })
    expect(f.contratos[2]).toEqual({ Empresa: '1140', Código: '7', NIF: '00000000T', 'Número de contrato': '1', Contrato: '402', 'Inicio del contrato': '2020-01-01', 'Final del contrato': '2020-12-31', 'Grupo de cotización': '5', Ocupación: '5120', Categoría: '208', Puesto: 'AYUDANTE' })
    expect(filaDeFicha(ficha(7, { detalleContrataciones: [] }), ctx, HOY).contratos).toEqual([])
  })

  it('un contrato que acaba antes de empezar no se manda así: se aparta y se dice', () => {
    const f = filaDeFicha(ficha(7, { detalleContrataciones: [contrato({ fechaAlta: 20250101, fechaBaja: 20240630 })] }), ctx, HOY)
    expect(f.aparta).toContain('acaba antes')
    expect(f.datos['Final del contrato']).toBeUndefined()
    expect(f.contratos[0]['Final del contrato']).toBeUndefined()
  })

  it('sin haber podido leer la empresa, la cuenta de cotización no se da por vacía', () => {
    const c = { ...ctx, centros: new Map(), cuenta: null }
    expect(filaDeFicha(ficha(7), c, HOY).vacio).not.toContain('cuenta de cotización')
    expect(filaDeFicha(ficha(7), { ...c, cuenta: '' }, HOY).vacio).toContain('cuenta de cotización')
  })
})

describe('LAB3f · la empresa entera', () => {
  it('sin pedirlo, los de baja se cuentan y no se leen; pidiéndolo, vienen todos', async () => {
    const fs = [ficha(1), ficha(2, { fechaBaja: 20250101 }), ficha(3, { fechaBaja: 20270101 })]
    const d = doble(fs)
    const t = await leer(d)
    expect(t).toMatchObject({ total: 3, deAlta: 2, deBaja: 1, pedidos: 2, sigue: null, avisos: ['En Cegid no hay ninguna nómina de los últimos cuatro meses con la que comparar.'] })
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
    expect(t.avisos.join()).toContain('No se ha podido leer la ficha de la empresa')
    expect(t.filas[0].datos['NIF de la empresa']).toBeUndefined()
    expect(t.filas[0].datos.Centro).toBe('Centro 1')
  })
})

describe('LAB3f · en la pantalla', () => {
  it('lo leído es un listado con las columnas ya dichas, y sus huecos se cuentan por persona', async () => {
    const t = await leer(doble([ficha(1, { iban: '' }), ficha(2, { iban: '', email: '' })]))
    const l = { ...t, columnas: COLUMNAS_CONEXION.map(([a, b]) => [a, b] as [string, string]), columnasContratos: COLUMNAS_CONTRATOS.map(([a, b]) => [a, b] as [string, string]) } as Parameters<typeof listadoDeLectura>[0]
    const { leido, mapeo } = listadoDeLectura(l)
    expect(leido.filas.map((f) => f.fila)).toEqual([1, 2])
    expect(mapeo.Afiliación).toBe('naf')
    expect(avisosDeLectura(l).get(2)!.join()).toContain('correo')
    expect(filasPorAclarar(l).size).toBe(0)
    expect(resumenDeVacios(l)).toEqual([{ que: 'IBAN', n: 2 }, { que: 'importe de algún concepto del sueldo', n: 2 }, { que: 'correo', n: 1 }])
    expect(contenidoDeLectura(l)).toBe(contenidoDeLectura(JSON.parse(JSON.stringify(l))))
  })

  it('cada persona, con su última nómina al lado; la liquidación no cuenta y un IRPF distinto se dice', async () => {
    const nomina = { codigoTrabajador: 1, codigoContratacionTrabajador: 1, totalDevengado: 1280.5, importeLiquido: 1000, porcIrpf: 14, liquidacion: false }
    const t = await leer(doble([ficha(1), ficha(2)], { nominas: [nomina, { ...nomina, codigoTrabajador: 2, liquidacion: true }] }))
    const s = sueldoEnCegid(t.filas[0].datos as Record<string, string>)
    expect(s.contrato.replace(/\s/g, ' ')).toBe('SALARIO BASE 1.200,50 € (cobro 1) · IRPF 12,5 %')
    expect(s.nomina.replace(/\s/g, ' ')).toBe('11/2026: devengado 1.280,50 € · IRPF 14 %')
    expect(t.filas[0].avisos).toEqual(['El IRPF del contrato (12,5 %) no es el de su última nómina (14 %).'])
    expect(t.filas[1].datos['Última nómina']).toBeUndefined()
    expect(sueldoEnCegid({})).toEqual({ contrato: '', nomina: '' })
    expect((await leer(doble([ficha(1)], { nominas: null }))).avisos.join()).toContain('No se han podido leer las nóminas')
  })

  it('sin nadie que leer no se pide nada más a Cegid', async () => {
    const d = doble([ficha(1, { fechaBaja: 20250630 })])
    expect(await leer(d)).toMatchObject({ total: 1, deAlta: 0, deBaja: 1, pedidos: 0, filas: [], sigue: null })
    expect(d.pedidas).toHaveLength(2)
  })

  it('una empresa que Cegid no da falla: nunca es una empresa sin trabajadores', async () => {
    const api = new ClienteDiezNom({ claves: { client_id: 'a', client_secret: 'b', username: 'c', password: 'd' }, codigoEmpresa: 1140,
      fetch: async (url) => (url.endsWith('/login') ? { status: 200, text: async () => '{"auth_token":"T"}' } : { status: 500, text: async () => 'x' }) })
    await expect(leerTrabajadores(api, { empresa: 1140, nombre: null, conBajas: true, desde: 0, hoy: HOY, queda: () => true })).rejects.toThrow()
  })

  it('el número de contrato de Cegid, solo a quien se crea; y quien no se trae, sin contratos', async () => {
    const t = await leer(doble([ficha(1), ficha(2), ficha(3)]))
    const l = { ...t, columnas: [], columnasContratos: [] } as Parameters<typeof filasDeContratos>[0]
    const f = filasDeContratos(l, new Map([[1, { nueva: true }], [3, { nueva: false }]]))
    expect(f.map((x) => [x.fila, x.datos['Número de contrato']])).toEqual([[1000, '1'], [3000, undefined]])
    expect(f.map((x) => personaDeContrato(x.fila))).toEqual([1, 3])
    // De alta en Sumied y de baja en Cegid: su final no viaja, o cerraría aquí el contrato sin que nadie lo diga.
    const baja = await leer(doble([ficha(1, { fechaBaja: 20250630, detalleContrataciones: [contrato({ fechaBaja: 20250630 }), contrato({ numeroContratacion: 2, fechaAlta: 20200101, fechaBaja: 20201231 })] })]), { conBajas: true })
    const finales = (situacion: boolean) => filasDeContratos({ ...l, filas: baja.filas } as typeof l, new Map([[1, { nueva: false, situacion }]])).map((x) => x.datos['Final del contrato'])
    expect(finales(false)).toEqual(['2025-06-30', '2020-12-31'])
    expect(finales(true)).toEqual([undefined, '2020-12-31'])
  })

  it('una persona y sus contratos cuentan como una: si cambia un contrato, se completa', () => {
    const base = { mensajes: [], diferencias: 0, elegido: null, otroContrato: false, contrato: null }
    const personas = [{ ...base, id: 'a', fila_n: 1, accion: 'crear' as const }, { ...base, id: 'b', fila_n: 2, accion: 'igual' as const }, { ...base, id: 'c', fila_n: 3, accion: 'ignorar' as const }, { ...base, id: 'd', fila_n: 4, accion: 'igual' as const, otroContrato: true }]
    const c = (fila_n: number, accion: 'completar' | 'igual' | 'duda') => ({ ...base, id: String(fila_n), fila_n, accion, contrato: accion === 'completar' ? 'crear' as const : null, mensajes: accion === 'duda' ? ['No cuadra.'] : [] })
    const j = juntarContratos(personas, [c(1000, 'completar'), c(1001, 'completar'), c(2000, 'igual'), c(2001, 'completar'), c(2002, 'duda')])
    expect(j.nuevos).toBe(3)
    expect(j.personas.map((p) => p.accion)).toEqual(['crear', 'completar', 'ignorar', 'igual'])
    expect(j.personas[1].mensajes).toEqual(['Un contrato suyo no entra: No cuadra.'])
    expect(j.personas[3].mensajes[0]).toContain('no se traen')
    expect(contarAcciones(j.personas)).toEqual({ crear: 1, completar: 1, igual: 1, espera_empresa: 0, duda: 0, ignorar: 1 })
  })

  it('todas las empresas: las cuentas suman las empresas y las personas', () => {
    const cuenta = { personas: 5, deAlta: 4, deBaja: 1, crear: 2, completar: 1, igual: 1, dudas: 0, porDecidir: 1, apartadas: 0, contratos: 6, otroContrato: 0, situacion: 0, conAvisos: 0, sinCentro: 0 }
    const traidos: { id: string; cuando: string | null }[] = []
    const { empresas, total } = sumar([{ estado: 'lista', cuenta, traidos }, { estado: 'traida', cuenta, traidos }, { estado: 'fallo', motivo: 'x', traidos }, { estado: 'sin_nadie', traidos }])
    expect(empresas).toMatchObject({ lista: 1, traida: 1, fallo: 1, sin_nadie: 1, pendiente: 0 })
    expect(total.personas).toBe(total.crear + total.completar + total.igual + total.dudas + total.porDecidir + total.apartadas)
    expect(codigoDelNombre(nombreDeLectura({ nombre: 'Bar (Centro)', codigo: '1140' }))).toBe('1140')
  })

  it('primero las que faltan y después las que fallaron; lo traído, del más antiguo al más nuevo', () => {
    const traidos: { id: string; cuando: string | null }[] = []
    const pasos = new Map<string, PasoEmpresa>([['a', { estado: 'fallo', traidos }], ['b', { estado: 'pendiente', traidos }], ['c', { estado: 'lista', traidos }], ['d', { estado: 'pendiente', traidos }]])
    expect(enOrden([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], pasos).map((e) => e.id)).toEqual(['b', 'd', 'a'])
    const lote = (id: string, estado: string, aplicado_at: string | null) => ({ id, codigo: '17', estado, aplicado_at })
    expect(traidosPorCodigo([lote('nuevo', 'aplicado', '2026-12-29'), lote('viejo', 'aplicado', '2026-12-28'), lote('otro', 'ensayado', null)]).get('17')?.map((t) => t.id)).toEqual(['viejo', 'nuevo'])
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
