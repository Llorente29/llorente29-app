// tests/unit/modules/conta/lcn1/erp10Laboral.test.ts
//
// LCN1 · El cliente del laboral de Cegid (API DiezNOM, _shared/erp10Laboral.ts) contra un DOBLE de la API (respuestas
// inventadas según su Swagger; nunca contra Cegid): la lista blanca contra TODAS las rutas del Swagger
// (rutas-diezNom.txt, 93 operaciones, leídas el 26/12), el login, el token caducado, el Error 5, el 204, el JSON dentro de
// una cadena y que ninguna clave ni token sale en un error.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  BASE_DIEZNOM, ClienteDiezNom, codigoDiezNom, FalloDiezNom, fraseProbadoLaboral, inventarioLaboral, recuento, SIN_PERMISO,
} from '../../../../../supabase/functions/_shared/erp10Laboral'

const claves = { client_id: 'id-de-prueba', client_secret: 'secreto-de-prueba', username: 'usuario-de-prueba', password: 'clave-de-prueba' }
type Init = { method: string; headers: Record<string, string>; body?: string }
type R = { status: number; body?: unknown }

function doble(o: { login?: R[]; lite?: R[] } = {}) {
  const llamadas: { method: string; ruta: string; auth?: string; body: Record<string, unknown> | null }[] = []
  const login = [...(o.login ?? [])]
  const lite = [...(o.lite ?? [])]
  let tokens = 0
  const fetch = async (url: string, init: Init) => {
    const ruta = url.replace(BASE_DIEZNOM, '')
    llamadas.push({ method: init.method, ruta, auth: init.headers.Authorization, body: init.body ? JSON.parse(init.body) : null })
    const r = ruta === '/api/Auth/login'
      ? login.shift() ?? { status: 200, body: { auth_token: `TOKEN-${++tokens}`, expires_in: 7200 } }
      : lite.shift() ?? { status: 200, body: { resultadosTotales: 6, datos: [[{ codigo: 1, nombre: 'PERSONA DE PRUEBA' }]] } }
    return { status: r.status, text: async () => (r.body === undefined ? '' : typeof r.body === 'string' ? r.body : JSON.stringify(r.body)) }
  }
  return { llamadas, fetch }
}
const cliente = (d: ReturnType<typeof doble>) => new ClienteDiezNom({ claves, codigoEmpresa: 1234, fetch: d.fetch })
const error = async (p: Promise<unknown>) => { try { await p } catch (x) { return x as FalloDiezNom } throw new Error('no ha fallado') }

const PASAN = [
  'GET /api/Company/getEmpresa', 'GET /api/Company/getListado', 'GET /api/Employees/getEmpleado', 'GET /api/Employees/getEmpleados',
  'GET /api/Employees/getEmpleadosLITE', 'GET /api/Payroll/getListadoNominas/{codigoEmpresa}/{anio}/{mes}',
  'GET /api/Payroll/getNomina/{codigoEmpresa}/{anio}/{mes}/{codigoTrabajador}/{codigoContratacion}',
  'GET /api/Payroll/getPDFNomina/{anio}/{mes}/{codigoTrabajador}/{codigoEmpresa}/{codigoContratacion}',
  'GET /api/Payroll/totalNominas/{codigoEmpresa}',
  'GET /api/Stats/GetResumenMovimientos/{anio}/{mes}', 'GET /api/WorkPlace/getListado/{codigoEmpresa}', 'POST /api/Auth/login',
  'GET /api/TimeRegistration/getListadoRegistrosHorarios',
]

describe('LCN1 · la lista blanca del laboral de Cegid', () => {
  const rutas = readFileSync(new URL('./rutas-diezNom.txt', import.meta.url), 'utf8').trim().split('\n')
  it('de TODAS las rutas del Swagger solo pasan el login y las lecturas pedidas', () => {
    expect(rutas).toHaveLength(93)
    const pasan = rutas.filter((l) => { const [m, ruta] = l.split(' '); return ClienteDiezNom.puede(m, ruta.replace(/\{[^}]+\}/g, '7')) })
    expect(pasan.sort()).toEqual([...PASAN].sort())
  })
  it('compara el camino entero', () => {
    for (const ruta of ['/api/Employees/getEmpleadosLITE2', '/api/Employees/getEmpleado/1', '/api/Company/getEmpresa/../DeleteCompania/1',
      '/api/WorkPlace/getListado/abc', '/api/Payroll/getListadoNominas/1/2026', '/api/employees/getempleados']) {
      expect(ClienteDiezNom.puede('GET', ruta), ruta).toBe(false)
    }
    expect(ClienteDiezNom.puede('GET', '/api/Employees/getEmpleadosLITE?empresa=1')).toBe(true)
    expect(ClienteDiezNom.puede('POST', '/api/Auth/login?x=1')).toBe(false)
    expect(ClienteDiezNom.puede('DELETE', '/api/Employees/getEmpleado')).toBe(false)
    expect(ClienteDiezNom.puede('PUT', '/api/Auth/login')).toBe(false)
  })
  it('una ruta que no puede salir no gasta ni el login', async () => {
    const d = doble()
    await expect(cliente(d).get('/api/Advance/GetListado/1')).rejects.toThrow('no sale')
    expect(d.llamadas).toHaveLength(0)
  })
})

describe('LCN1 · el cliente', () => {
  it('entra una vez con las claves y el código de la empresa, y cuenta los trabajadores', async () => {
    const d = doble()
    expect(await cliente(d).probar()).toEqual({ trabajadores: 6 })
    expect(d.llamadas).toHaveLength(2)
    expect(d.llamadas[0]).toMatchObject({ method: 'POST', ruta: '/api/Auth/login', body: { userName: 'usuario-de-prueba', password: 'clave-de-prueba', clientId: 'id-de-prueba', clientSecret: 'secreto-de-prueba', codigoEmpresa: 1234 } })
    expect(d.llamadas[1]).toMatchObject({ method: 'GET', ruta: '/api/Employees/getEmpleadosLITE?empresa=1234', auth: 'Bearer TOKEN-1' })
  })
  it('con el token caducado vuelve a entrar una sola vez', async () => {
    const d = doble({ lite: [{ status: 401 }] })
    expect(await cliente(d).probar()).toEqual({ trabajadores: 6 })
    expect(d.llamadas.map((l) => l.method)).toEqual(['POST', 'GET', 'POST', 'GET'])
    expect(d.llamadas[3].auth).toBe('Bearer TOKEN-2')
    const siempre = doble({ lite: [{ status: 401 }, { status: 401 }] })
    await expect(cliente(siempre).probar()).rejects.toThrow('(401)')
    expect(siempre.llamadas).toHaveLength(4)
  })
  it('con el Error 5 no reintenta y dice que no es la contraseña', async () => {
    for (const status of [400, 401]) {
      const d = doble({ login: [{ status, body: { error: 'invalid_clientId', error_description: 'Error 5 - Cliente no autorizado' } }] })
      const x = await error(cliente(d).probar())
      expect(x.message).toBe(SIN_PERMISO)
      expect(d.llamadas).toHaveLength(1)
    }
  })
  it('tampoco reintenta si el Error 5 llega en la lectura', async () => {
    const d = doble({ lite: [{ status: 401, body: { error_description: 'Error 5 - Cliente no autorizado' } }] })
    expect((await error(cliente(d).probar())).message).toBe(SIN_PERMISO)
    expect(d.llamadas.map((l) => l.method)).toEqual(['POST', 'GET'])
  })
  it('unas claves mal dan otra frase, también de un solo intento', async () => {
    const d = doble({ login: [{ status: 400, body: {} }] })
    await expect(cliente(d).probar()).rejects.toThrow('no son correctos')
    expect(d.llamadas).toHaveLength(1)
  })
  it('si Cegid contesta una página, dice que su servidor no está, sin enseñarla', async () => {
    const html = '<!DOCTYPE html><html><head><title>Microsoft Azure Web App - Unavailable</title></head></html>'
    for (const d of [doble({ login: [{ status: 403, body: html }] }), doble({ lite: [{ status: 403, body: html }] })]) {
      expect((await error(cliente(d).probar())).message).toBe('El servidor de Cegid no está disponible (403).')
    }
  })
  it('de una entrada fallida apunta lo que contestó Cegid, con las claves tapadas', async () => {
    const d = doble({ login: [{ status: 500, body: { message: 'fallo con clave-de-prueba' } }] })
    const c = cliente(d)
    await error(c.probar())
    expect(c.entradaFallida).toBe('500 {"message":"fallo con …"}')
  })
  it('204 es cero trabajadores', async () => {
    expect(await cliente(doble({ lite: [{ status: 204 }] })).probar()).toEqual({ trabajadores: 0 })
  })
  it('lee el JSON dentro de una cadena', async () => {
    const d = doble({
      login: [{ status: 200, body: JSON.stringify(JSON.stringify({ auth_token: 'tok' })) }],
      lite: [{ status: 200, body: JSON.stringify(JSON.stringify({ datos: [[{ codigo: 1 }, { codigo: 2 }]] })) }],
    })
    expect(await cliente(d).probar()).toEqual({ trabajadores: 2 })
  })
  it('una respuesta que no es una lista falla, no cuenta cero', async () => {
    await expect(cliente(doble({ lite: [{ status: 200, body: 'hola' }] })).probar()).rejects.toThrow('no con una lista')
  })
  it('ninguna clave ni token sale en un error', async () => {
    const sinToken = { message: 'clave-de-prueba secreto-de-prueba id-de-prueba usuario-de-prueba' }
    const eco = { message: `${sinToken.message} TOKEN-1` }
    const casos = [
      doble({ login: [{ status: 500, body: sinToken }] }),
      doble({ login: [{ status: 200, body: { token: 'TOKEN-SECRETO' } }] }),
      doble({ lite: [{ status: 500, body: eco }] }),
    ]
    for (const d of casos) {
      const x = await error(cliente(d).probar())
      expect(x).toBeInstanceOf(FalloDiezNom)
      expect(x.message).not.toMatch(/de-prueba|TOKEN/)
    }
  })
  it('el código de empresa y la frase', () => {
    expect(codigoDiezNom('1234')).toBe(1234)
    expect(codigoDiezNom('12A')).toBeNull()
    expect(codigoDiezNom(null)).toBeNull()
    expect(codigoDiezNom('0')).toBeNull()
    expect(fraseProbadoLaboral(1234, 'Empresa Ejemplo, S.L.', 6)).toBe('Conectada con el laboral de Cegid: 1234 · Empresa Ejemplo, S.L., 6 trabajadores.')
    expect(fraseProbadoLaboral(7, null, 1)).toBe('Conectada con el laboral de Cegid: 7, 1 trabajador.')
  })
})

describe('LCN1 · «campos»: qué viene relleno, sin ningún valor', () => {
  it('cuenta los rellenos: vacío y lista vacía no; 0 y false sí, que si no la cuenta diría el valor', () => {
    expect(recuento([{ a: 'x', b: 0, c: [], d: false }, { a: ' ', b: 2, c: [1], d: null }, { '12345678 Z': 1 }])).toEqual({
      filas: 3, campos: { a: 1, b: 2, c: 1, d: 1 },
    })
  })

  const api = (rutas: Record<string, R>) => {
    const pedidas: string[] = []
    const fetch = async (url: string) => {
      const ruta = url.replace(BASE_DIEZNOM, '')
      pedidas.push(ruta)
      const r = ruta === '/api/Auth/login' ? { status: 200, body: { auth_token: 'T' } } : rutas[ruta.split('?')[0]] ?? { status: 204 }
      return { status: r.status, text: async () => (r.body === undefined ? '' : JSON.stringify(r.body)) }
    }
    return { pedidas, cliente: new ClienteDiezNom({ claves, codigoEmpresa: 7, fetch }) }
  }

  it('recorre ficha, contrato, la última nómina y el PDF, y no devuelve ningún dato', async () => {
    const d = api({
      '/api/Employees/getEmpleadosLITE': { status: 200, body: { datos: [[{ codigo: 3, nombre: 'PERSONA DE PRUEBA' }]] } },
      '/api/Employees/getEmpleado': { status: 200, body: { codigo: 3, nombre: 'PERSONA DE PRUEBA', iban: '', detalleContrataciones: [{ porcentajeIRPF: 12.34, detalleConceptosSalariales: [{ imp: 987.65 }], detallePagasExtraordinarias: [] }] } },
      '/api/Payroll/getListadoNominas/7/2026/11': { status: 200, body: { datos: [[{ codigoTrabajador: 3, codigoContratacionTrabajador: 1, importeLiquido: 876.54 }]] } },
      '/api/Payroll/getNomina/7/2026/11/3/1': { status: 200, body: { totalDevengado: 999.99, detalleConceptosNominas: [{ total: 55.5 }] } },
      '/api/Payroll/getPDFNomina/2026/11/3/7/1': { status: 200, body: 'JVBERi0xLjQK' },
      '/api/TimeRegistration/getListadoRegistrosHorarios': { status: 500 },
    })
    const i = await inventarioLaboral(d.cliente, 7, new Date('2026-12-28T08:00:00Z'))
    expect(i.trabajadores).toBe(1)
    expect(i.ficha.campos).toMatchObject({ nombre: 1, iban: 0 })
    expect(i.contratos.campos.porcentajeIRPF).toBe(1)
    expect(i.conceptosDelContrato).toEqual({ filas: 1, campos: { imp: 1 } })
    expect(i.pagasExtra.filas).toBe(0)
    expect(i.nominas.mes).toBe('2026-11')
    expect(i.nominas.conceptos.campos.total).toBe(1)
    expect(i.pdf).toEqual({ estado: 200, bytes: 12, esPdf: true })
    expect(i.fallos).toEqual(['registro horario: Cegid no ha dado la lectura (500).'])
    expect(JSON.stringify(i)).not.toMatch(/PERSONA|12\.34|987|876|999|55\.5|JVBER/)
  })

  it('«datos: null» es una lista vacía y sigue al mes anterior; lo que no es lista, falla', async () => {
    const d = api({
      '/api/Employees/getEmpleadosLITE': { status: 200, body: { resultadosTotales: 80, datos: [[{ codigo: 3 }]] } },
      '/api/Payroll/getListadoNominas/7/2026/12': { status: 200, body: { datos: null, resultadosTotales: 0 } },
      '/api/Payroll/getListadoNominas/7/2026/11': { status: 200, body: { datos: [[{ totalDevengado: 1 }]] } },
      '/api/TimeRegistration/getListadoRegistrosHorarios': { status: 200, body: { mensaje: 'x' } },
    })
    const i = await inventarioLaboral(d.cliente, 7, new Date('2026-12-28T08:00:00Z'))
    expect(i.trabajadores).toBe(80)
    expect(i.nominas.mes).toBe('2026-11')
    expect(i.fallos).toEqual(['registro horario: Cegid ha contestado, pero no con una lista.'])
    const e = api({ '/api/Employees/getEmpleadosLITE': { status: 200, body: { mensaje: 'x' } } })
    await expect(inventarioLaboral(e.cliente, 7, new Date())).rejects.toThrow('no con una lista')
  })

  it('si la entrada falla, falla entera', async () => {
    const d = doble({ login: [{ status: 500 }] })
    await expect(inventarioLaboral(cliente(d), 1234, new Date())).rejects.toThrow('Cegid no ha dejado entrar (500)')
  })
})
