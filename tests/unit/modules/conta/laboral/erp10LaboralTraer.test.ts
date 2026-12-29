// tests/unit/modules/conta/laboral/erp10LaboralTraer.test.ts
//
// LAB3f · Los trabajadores de una empresa por la conexión con el laboral de Cegid (_shared/erp10LaboralTraer.ts), contra un
// DOBLE de la API con personas inventadas (nunca contra Cegid): qué sale en cada columna, que un 0 o un vacío no se manda y
// se dice, qué contrato se elige, que una lista a medias o una ficha que falla paran, las tandas, y que solo salen lecturas.

import { describe, expect, it } from 'vitest'
import { BASE_DIEZNOM, ClienteDiezNom } from '../../../../../supabase/functions/_shared/erp10Laboral'
import { COLUMNAS_CONEXION, COLUMNAS_CONTRATOS, contratoDe, filaDeFicha, leerTrabajadores, situacion, type ContextoEmpresa } from '../../../../../supabase/functions/_shared/erp10LaboralTraer'
import { avisosDeLectura, codigoDelNombre, contarAcciones, contenidoDeLectura, empresasDeLaConexion, filasDeContratos, filasPorAclarar, juntarContratos, listadoDeLectura, nombreDeLectura, personaDeContrato, resumenDeVacios, sueldoEnCegid } from '@/modules/conta/laboral/importar/conexionCegid'
import { resumenDeVuelta, type EmpresaVuelta } from '@/modules/conta/laboral/importar/actualizar'
import { actualizarEmpresa, unirRepetidas, type BaseQueTrae, type FilaEnsayada, type LecturaCegid } from '../../../../../supabase/functions/_shared/erp10LaboralLote'

const HOY = '2026-12-28'
type Fila = Record<string, unknown>
const contrato = (x: Fila = {}): Fila => ({
  numeroContratacion: 1, fechaAlta: 20240301, fechaBaja: 0, codigoContrato: 200, codigoCategoria: 208, porcentajeIRPF: 12.5, coeficienteProporcionTiempoParcial: 0.5,
  grupoCotizacion: 5, centroTrabajo: 1, puestoTrabajo: 'CAMARERA', codigoOcupacion: 5120,
  detalleConceptosSalariales: [{ codigoConcepto: 1, descripcionConcepto: 'SALARIO BASE', imp: 1200.5, modalidadCobro: 1 }, { codigoConcepto: 9, descripcionConcepto: 'PLUS INVENTADO', imp: 0, modalidadCobro: 1 }], ...x,
})
const ficha = (codigo: number, x: Fila = {}): Fila => ({
  codigo, nombre: 'PERSONA', apellido1: 'INVENTADA', apellido2: `N${codigo}`, tipoVia: 'CL', nombreVia: 'INVENTADA', numeroVia: '3', escalera: '', piso: '2', puerta: 'B', codigoPostal: 8001,
  poblacion: 'VILLA INVENTADA', provincia: 'INVENTADA', telefonos: '', telefonoMovil: '600000000', email: 'persona@ejemplo.test', nif: '00000000T', numeroAfiliacion: '280000000001',
  fechaAlta: 20240301, fechaBaja: 0, categoria: 208, convenio: 12, codigoContrato: 200, fechaAntiguedad: 20240301, fechaNacimiento: 19900215, sexo: 2, centroTrabajo: 1, iban: 'ES0000000000000000000000',
  nacionalidad: 724, nivelFormativo: 23, detalleContrataciones: [contrato()], ...x,
})
/** Cada una con su NIF y su afiliación, inventados. */
const suya = (codigo: number, x: Fila = {}): Fila => ficha(codigo, { nif: `0000000${codigo}T`, numeroAfiliacion: `28000000000${codigo}`, ...x })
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
/** La base de mentira: «crear» a todos (o «igual», si ya están), y lo elegido manda. */
function baseDoble(como: 'crear' | 'igual' = 'crear') {
  const filas = new Map<string, FilaEnsayada & { hoja: string }>()
  const hecho: string[] = []
  const suma = () => {
    const n = { crear: 0, completar: 0, igual: 0, espera_empresa: 0, duda: 0, ignorar: 0 }
    for (const f of filas.values()) {
      f.accion = f.elegido?.accion === 'ignorar' ? 'ignorar' : f.hoja === 'contratos' ? 'igual' : como
      n[f.accion]++
    }
    return { filas: filas.size, acciones: n, empresas: { crear: 1, completar: 0, espera_empresa: 0 }, con_diferencias: 0, con_avisos: 0, centros_sin_casar: [], ya_no_vienen: [], huella: 'h' }
  }
  const base: BaseQueTrae = {
    abrir: async () => ({ id: 'L', repetido: false, estado: 'abierto' }), mapear: async () => undefined,
    cargar: async (_l, xs, _n, hoja) => {
      for (const x of xs) filas.set(`${hoja}${x.fila}`, { id: `${hoja}${x.fila}`, hoja, fila_n: x.fila, accion: null, mensajes: [], diferencias: 0, otroContrato: false, situacion: false, elegido: null, contrato: hoja === 'trabajadores' && como === 'crear' && x.datos['Inicio del contrato'] ? 'crear' : null })
    },
    ensayar: async (_l, n) => { expect(n).toBe(filas.size); return suma() },
    elegir: async (_l, id, accion) => { filas.get(id)!.elegido = accion ? { accion } : null },
    filas: async (_l, hoja) => [...filas.values()].filter((f) => f.hoja === hoja).map((f) => ({ ...f })),
    aplicar: async () => { hecho.push('aplicar') }, deshacer: async () => { hecho.push('deshacer') },
  }
  return { base, hecho }
}
const leer = (d: ReturnType<typeof doble>, x: Partial<Parameters<typeof leerTrabajadores>[1]> = {}) =>
  leerTrabajadores(d.api, { empresa: 1140, nombre: 'Empresa Inventada', conBajas: false, desde: 0, hoy: HOY, queda: () => true, ...x })

describe('LAB3f · una ficha de Cegid en las columnas del listado', () => {
  it('lo que viene relleno, en su columna', () => {
    const { datos } = filaDeFicha(ficha(7), ctx, HOY)
    expect(datos).toMatchObject({
      Empresa: '1140', 'NIF de la empresa': 'B00000000', Código: '7', Nombre: 'PERSONA', Nacimiento: '1990-02-15', 'Código postal': '08001', Domicilio: 'CL INVENTADA 3 2 B',
      Alta: '2024-03-01', 'Número de contrato en Cegid': '1', Contrato: '200', 'Parcialidad': '0.5', 'Grupo de cotización': '5', Ocupación: '5120', Categoría: '208', Convenio: '12',
      Centro: 'OBRADOR', 'Cuenta de cotización': '28000000001', 'IRPF del contrato (%)': '12.5', 'Nivel formativo': '23', 'Nacionalidad': '724',
    })
    expect(datos.Baja).toBeUndefined()
    expect(JSON.parse(datos['Sueldo del contrato']!)).toEqual([{ codigo: 1, nombre: 'SALARIO BASE', importe: 1200.5, modalidad: 1 }])
  })

  it('un 0 o un vacío no se manda y se dice', () => {
    const { datos, vacio } = filaDeFicha(ficha(7, {
      iban: '  ', numeroAfiliacion: '000000000000', nif: '', nacionalidad: 0, fechaNacimiento: 0, codigoPostal: 0, convenio: 0, email: null, telefonoMovil: '0', nombreVia: '', tipoVia: 'CL',
      detalleContrataciones: [contrato({ porcentajeIRPF: 0, coeficienteProporcionTiempoParcial: 0, grupoCotizacion: 0, codigoOcupacion: 0, detalleConceptosSalariales: [] })],
    }), ctx, HOY)
    for (const c of ['IBAN', 'Afiliación', 'NIF', 'Nacionalidad', 'Nacimiento', 'Código postal', 'Convenio', 'Correo', 'Móvil', 'Domicilio', 'Parcialidad', 'Grupo de cotización', 'Ocupación', 'IRPF del contrato (%)', 'Sueldo del contrato'] as const) {
      expect(datos[c], c).toBeUndefined()
    }
    expect(vacio).toEqual(expect.arrayContaining(['IBAN', 'número de afiliación', 'NIF', 'nacionalidad', 'fecha de nacimiento', 'código postal', 'convenio', 'correo', 'teléfono', 'domicilio', 'parcialidad', 'grupo de cotización', 'ocupación (CNO)', '% de IRPF', 'conceptos del sueldo']))
    expect(Object.values(datos)).not.toContain('0')
  })

  it('el importe a 0 de un concepto se dice; sexo, nacionalidad y parcialidad ya van a su casilla; el sueldo y el IRPF, aparte', () => {
    const { datos, vacio } = filaDeFicha(ficha(7), ctx, HOY)
    expect(vacio).toEqual(['importe de «PLUS INVENTADO»'])
    expect(datos['Sexo']).toBe('Mujer')
    const dato = Object.fromEntries(COLUMNAS_CONEXION)
    expect([dato['Sexo'], dato['Nacionalidad'], dato['Parcialidad']]).toEqual(['sexo', 'nacionalidad', 'coef_parcial'])
    for (const c of ['Número de contrato en Cegid', 'Sueldo del contrato', 'IRPF del contrato (%)']) expect(dato[c], c).toBe('')
    // Cegid: 1 hombre, 2 mujer. Otra clave no se inventa.
    expect(filaDeFicha(ficha(7, { sexo: 1 }), ctx, HOY).datos['Sexo']).toBe('Hombre')
    const rara = filaDeFicha(ficha(7, { sexo: 3 }), ctx, HOY)
    expect(rara.datos['Sexo']).toBeUndefined()
    expect(rara.avisos.join(' ')).toContain('clave 3')
    // Una parcialidad fuera de 0 a 1 no se trae ni se adivina.
    const fuera = filaDeFicha(ficha(7, { detalleContrataciones: [{ ...ficha(7).detalleContrataciones[0], coeficienteProporcionTiempoParcial: 500 }] }), ctx, HOY)
    expect(fuera.datos['Parcialidad']).toBeUndefined()
    expect(fuera.avisos.join(' ')).toContain('no está entre 0 y 1')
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
    expect(filaDeFicha(ficha(7, { detalleContrataciones: [hoy, contrato({ numeroContratacion: 4, fechaAlta: 20250101 })] }), ctx, HOY).avisos).toEqual(['Tiene 2 contratos en vigor a la vez.'])
    // El que Cegid no ha cerrado también viene; si la persona ya está de baja, acaba con ella.
    const dos = { detalleContrataciones: [contrato({ numeroContratacion: 2, fechaAlta: 20250101 }), contrato({ fechaAlta: 20240301 })] }
    const suyos = (x: Fila) => filaDeFicha(ficha(7, { ...dos, ...x }), ctx, HOY).contratos.map((c) => [c['Inicio del contrato'], c['Final del contrato']])
    expect(suyos({})).toEqual([['2025-01-01', undefined], ['2024-03-01', undefined]])
    expect(suyos({ fechaBaja: 20250630 })).toEqual([['2025-01-01', '2025-06-30'], ['2024-03-01', '2025-06-30']])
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

  it('«Actualizar con Cegid»: trae lo claro, deja fuera lo dudoso con su motivo, y todo suma', async () => {
    // 1 entra; 2 y 5, sin contrato ni afiliación (un socio, un administrador), también; 3, con la baja antes del alta; 4, se ha dicho que no; 6, borrada en Sumied.
    const sin = { detalleContrataciones: [], codigoContrato: 0, numeroAfiliacion: '' }
    const t = await leer(doble([suya(1), suya(2, sin), suya(3, { fechaBaja: 20200101 }), suya(4), suya(5, sin), suya(6)]), { conBajas: true })
    const l = { ...t, columnas: COLUMNAS_CONEXION, columnasContratos: COLUMNAS_CONTRATOS } as unknown as LecturaCegid
    const b = baseDoble()
    const dicho = { traer: new Set([5]), noTraer: new Set([4]), borrados: new Set([6]) }
    const r = await actualizarEmpresa(b.base, { id: 'e', codigo: '1140', nombre: 'Empresa Inventada' }, l, dicho)
    expect(r).toMatchObject({ estado: 'hecha', lote: 'L', cuenta: { personas: 6, crear: 3, completar: 0, igual: 0, revisar: 2, noTraer: 1, contratos: 1 } })
    expect(r.revisar.map((p) => [p.codigo, p.que])).toEqual([[3, 'por_aclarar'], [4, 'no'], [6, 'borrada']])
    expect(JSON.stringify(r), 'lo que se guarda no nombra a nadie').not.toMatch(/PERSONA|INVENTADA|\d{8}T/)
    expect(b.hecho).toEqual(['aplicar'])
    // La vez siguiente, todos los que entraron están igual: no se trae nada y lo leído se queda solo porque hay a quien mirar.
    const otra = baseDoble('igual')
    const r2 = await actualizarEmpresa(otra.base, { id: 'e', codigo: '1140', nombre: 'Empresa Inventada' }, l, { ...dicho, borrados: new Set() })
    expect(r2.cuenta).toMatchObject({ personas: 6, igual: 4, revisar: 1, noTraer: 1, crear: 0 })
    expect(otra.hecho).toEqual([])
    const nadie = baseDoble('igual')
    expect(await actualizarEmpresa(nadie.base, { id: 'e', codigo: '1140', nombre: 'x' }, { ...l, filas: l.filas.slice(0, 1) }, { traer: new Set(), noTraer: new Set(), borrados: new Set() })).toMatchObject({ lote: null, revisar: [] })
    expect(nadie.hecho, 'sin nada que traer ni que mirar, lo leído se borra').toEqual(['deshacer'])
  })

  it('quien se llama igual que alguien de Sumied se pregunta por eso, aunque no tenga contrato; y un sí viejo no revive a quien se borró', async () => {
    const sin = { detalleContrataciones: [], codigoContrato: 0, numeroAfiliacion: '' }
    const t = await leer(doble([suya(1, sin), suya(2)]), { conBajas: true })
    const l = { ...t, columnas: COLUMNAS_CONEXION, columnasContratos: COLUMNAS_CONTRATOS } as unknown as LecturaCegid
    const b = baseDoble()
    const huellas: string[] = []
    const base: BaseQueTrae = {
      ...b.base, abrir: async (n, h, ...x) => { huellas.push(h); return b.base.abrir(n, h, ...x) },
      filas: async (lote, hoja) => (await b.base.filas(lote, hoja)).map((f) => (f.id === 'trabajadores1' && f.accion === 'crear' ? { ...f, accion: 'duda' as const, mensajes: ['Hay una ficha con el mismo nombre y sin código de Cegid. Si es la misma persona, ponle el NIF y vuelve a ensayar; si no, elige crearla.'] } : f)),
    }
    const dicho = { traer: new Set([2]), noTraer: new Set<number>(), borrados: new Set([2]) }
    const r = await actualizarEmpresa(base, { id: 'e', codigo: '1140', nombre: 'x' }, l, dicho)
    expect(r.revisar.map((p) => [p.codigo, p.que])).toEqual([[1, 'mismo_nombre'], [2, 'borrada']])
    expect(r.cuenta).toMatchObject({ personas: 2, revisar: 2, crear: 0 })
    await actualizarEmpresa(base, { id: 'e', codigo: '1140', nombre: 'x' }, l, dicho)
    expect(huellas[0], 'cada lectura va en su lote').not.toBe(huellas[1])
  })

  it('Sumied queda como Cegid: solo se frena lo decidido en Sumied, y un contrato nuevo no es una duda si el de antes también viene', async () => {
    const t = await leer(doble([suya(1, { detalleContrataciones: [contrato({ numeroContratacion: 2, fechaAlta: 20260101 }), contrato({ fechaBaja: 20251231 })] }), suya(2)]), { conBajas: true })
    const l = { ...t, columnas: COLUMNAS_CONEXION, columnasContratos: COLUMNAS_CONTRATOS } as unknown as LecturaCegid
    const nada = { traer: new Set<number>(), noTraer: new Set<number>(), borrados: new Set<number>() }
    const con = (abiertoDesde: string) => {
      const b = baseDoble('igual')
      const cargadas: number[] = []
      const base: BaseQueTrae = {
        ...b.base, cargar: async (lote, xs, nuevo, hoja) => { if (hoja === 'contratos') cargadas.push(...xs.map((x) => x.fila)); return b.base.cargar(lote, xs, nuevo, hoja) },
        filas: async (lote, hoja) => (await b.base.filas(lote, hoja)).map((f) => (f.id === 'trabajadores1' ? { ...f, otroContrato: true, abiertoDesde } : f)),
      }
      return { base, cargadas }
    }
    const suyo = con('2024-03-01')
    expect((await actualizarEmpresa(suyo.base, { id: 'e', codigo: '1140', nombre: 'x' }, l, nada)).cuenta).toMatchObject({ otroContrato: 0 })
    expect(suyo.cargadas.filter((n) => personaDeContrato(n) === 1)).toHaveLength(2)
    const ajeno = con('2019-01-01')
    expect((await actualizarEmpresa(ajeno.base, { id: 'e', codigo: '1140', nombre: 'x' }, l, nada)).cuenta, 'si Cegid no lo tiene, se pregunta').toMatchObject({ otroContrato: 1 })
    expect(ajeno.cargadas.filter((n) => personaDeContrato(n) === 1)).toEqual([])
  })

  it('dos fichas de Cegid con el mismo NIF son una persona: la que sigue de alta, con los contratos de las dos', async () => {
    const baja = { fechaAlta: 20230101, fechaBaja: 20231231, detalleContrataciones: [contrato({ fechaAlta: 20230101, fechaBaja: 20231231 })] }
    const t = await leer(doble([suya(1), suya(2, { ...baja, nif: '00000009T', numeroAfiliacion: '280000000003' }), suya(3, { nif: '00000009T' }), suya(4, { nif: '' }), suya(5, { nif: '' }), suya(6, { nif: '00000001T', fechaNacimiento: 19910101 })]), { conBajas: true })
    const l = { ...t, columnas: COLUMNAS_CONEXION, columnasContratos: COLUMNAS_CONTRATOS } as unknown as LecturaCegid
    const { lectura, repetidas } = unirRepetidas(l, HOY)
    expect(repetidas).toBe(1)
    expect(lectura.filas.map((f) => f.codigo), 'sin NIF, o con el de otro mal puesto, no se junta a nadie').toEqual([1, 3, 4, 5, 6])
    expect([lectura.total, lectura.deAlta, lectura.deBaja]).toEqual([5, 5, 0])
    const c = lectura.filas[1].contratos
    expect(c.map((k) => [k['Código'], k['Inicio del contrato'], k['Final del contrato'], k['Número de contrato']])).toEqual([['3', '2024-03-01', undefined, '1'], ['3', '2023-01-01', '2023-12-31', undefined]])
    const r = await actualizarEmpresa(baseDoble().base, { id: 'e', codigo: '1140', nombre: 'x' }, l, { traer: new Set(), noTraer: new Set(), borrados: new Set() }, HOY)
    expect(r.cuenta).toMatchObject({ personas: 5, deAlta: 5, deBaja: 0, repetidas: 1 })
    const otroNombre = (sufijo: string[]) => ({ ...lectura, filas: l.filas.slice(1, 3).map((f, i) => ({ ...f, datos: { ...f.datos, Nombre: `OTRO ${i}`, 'Afiliación': sufijo[i] } })) }) as LecturaCegid
    expect(unirRepetidas(otroNombre(['', '280000000003']), HOY).repetidas, 'mismo NIF y mismo nacimiento, con el nombre escrito de otra manera').toBe(1)
    expect(unirRepetidas(otroNombre(['280000000004', '280000000003']), HOY).repetidas, 'pero con dos afiliaciones distintas, no').toBe(0)
    expect(unirRepetidas(lectura, HOY).lectura, 'sin repetidas, tal cual').toBe(lectura)
  })

  it('una empresa sin nadie no guarda nada, y sin la ficha de la empresa no se trae a nadie', async () => {
    const l = { ...(await leer(doble([]))), columnas: COLUMNAS_CONEXION, columnasContratos: COLUMNAS_CONTRATOS } as unknown as LecturaCegid
    const b = baseDoble()
    expect(await actualizarEmpresa(b.base, { id: 'e', codigo: '1', nombre: 'x' }, l, { traer: new Set(), noTraer: new Set(), borrados: new Set() })).toEqual({ estado: 'sin_nadie', lote: null, cuenta: null, revisar: [] })
    const t = { ...(await leer(doble([ficha(1)], { empresa: null }))), columnas: COLUMNAS_CONEXION, columnasContratos: COLUMNAS_CONTRATOS } as unknown as LecturaCegid
    await expect(actualizarEmpresa(b.base, { id: 'e', codigo: '1', nombre: 'x' }, t, { traer: new Set(), noTraer: new Set(), borrados: new Set() })).rejects.toThrow('ficha de la empresa')
    expect(b.hecho).toEqual([])
    expect(codigoDelNombre(nombreDeLectura({ nombre: 'Bar (Centro)', codigo: '1140' }))).toBe('1140')
  })

  it('la cifra de la pantalla suma su desglose, y lo deshecho no cuenta', () => {
    const cuenta = { personas: 5, deAlta: 4, deBaja: 1, crear: 2, completar: 1, igual: 0, revisar: 1, noTraer: 1, contratos: 6, otroContrato: 0, situacion: 0, sinCentro: 0, repetidas: 1, vacios: { IBAN: 3 } }
    const e = (id: string, estado: EmpresaVuelta['estado'], c: typeof cuenta | null, hecha_en = '2026-12-28T10:05:00Z'): EmpresaVuelta => ({ id, codigo: id, nombre: id, estado, motivo: null, cuenta: c, hecha_en, traidos: [] })
    const r = resumenDeVuelta({
      conexion: true, abre: true, revisar: [], vuelta: { pedida_en: '2026-12-28T10:00:00Z', acabada_en: null, automatica: false, cada_dia: true, espera_hasta: null },
      empresas: [e('1', 'hecha', cuenta), e('2', 'fallo', cuenta, '2026-12-27T10:00:00Z'), e('3', 'deshecha', cuenta), e('4', 'sin_nadie', null), e('5', 'pendiente', null)],
    })
    expect(r.personas).toBe(10)
    expect(r.enSumied + r.revisar + r.noTraer).toBe(r.personas)
    expect(r.deAlta + r.deBaja).toBe(r.personas)
    expect(r.conGente + r.sinNadie + r.fallos + r.pendientes + r.deshechas).toBe(r.empresas)
    expect(r.repetidas).toBe(2)
    expect([r.nuevas, r.contratos, r.enMarcha, r.vacios.IBAN], 'de la vuelta de ayer no cuenta lo nuevo').toEqual([2, 6, true, 6])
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
