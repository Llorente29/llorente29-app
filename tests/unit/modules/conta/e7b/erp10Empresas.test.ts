// tests/unit/modules/conta/e7b/erp10Empresas.test.ts
//
// E7b · El cliente de la lista de empresas de ERP10 (API DiezERP, _shared/erp10Empresas.ts) contra un DOBLE de la API
// (fetch inventado; nunca contra el ERP10 de QBO en una prueba): el login con las cuatro claves, solo las dos lecturas de
// la lista (ni /api/User ni nada más sale), las páginas ($skip como página o como filas), la forma corta (sin dirección,
// teléfonos, correos, contacto ni representante), las fechas y las frases. Todos los NIF, de ceros (T11).

import { describe, expect, it } from 'vitest'
import {
  BASE_DIEZERP, ClienteDiezErp, empresaErp10, fechaErp10, filasDePagina, fraseLeida, fraseProbado, nifLimpio,
} from '../../../../../supabase/functions/_shared/erp10Empresas'

const claves = { client_id: 'id-de-prueba', client_secret: 'secreto-de-prueba', username: 'usuario-de-prueba', password: 'clave-de-prueba' }
type Init = { method: string; headers: Record<string, string>; body?: string }

/** El doble de la API: login, getOwnCompany y getCompanies con `n` empresas, por páginas de `por` ($skip como página o como filas). */
function doble(o: { n: number; por: number; skip: 'pagina' | 'filas'; login?: number; loginDoble?: boolean; loginRaro?: boolean; paginas?: number; total?: number }) {
  const llamadas: { method: string; ruta: string; auth?: string; body: Record<string, unknown> | null }[] = []
  const empresa = (k: number) => ({
    codigo: 1000 + k, nifCif: `B-0000.${String(k).padStart(4, '0')}`, nombre: `EMPRESA ${k} DE PRUEBA SL`, nombreComercial: null,
    direccion: 'CALLE DE PRUEBA 1', codigoPostal: 28000, poblacion: 'MADRID', provincia: 'MADRID', telefonos: '000000000', email: 'prueba@example.com',
    nombrePersonaDeContacto: 'PERSONA DE PRUEBA', telefonoPersonaDeContacto: '000000000', emailPersonaDeContacto: 'p@example.com',
    nombreRepresentante: 'REPRESENTANTE DE PRUEBA', nifRepresentante: '00000000T', fechaAlta: 20190314, fechaBaja: k === 2 ? 20200101 : 0,
    disponeOpcionLaboral: k % 2 === 0, disponeOpcionObligaciones: true, disponeOpcionFiscal: k !== 3, tipoOpcionFiscal: (k % 4) + 1,
    disponeOpcionRenta: false, disponeOpcionFacturacion: k === 1, tipoOpcionFacturacion: 1, tipoActividad: 1, cnae: '0000', tipoEmpresa: 1,
  })
  const todas = Array.from({ length: o.n }, (_, k) => empresa(k))
  const fetch = async (url: string, init: Init) => {
    const ruta = url.replace(BASE_DIEZERP, '')
    llamadas.push({ method: init.method, ruta, auth: init.headers.Authorization, body: init.body ? JSON.parse(init.body) : null })
    const r = (status: number, body: unknown) => ({ status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) })
    if (ruta === '/api/Auth/login' && o.loginDoble) return r(200, JSON.stringify({ id: '77', auth_token: 'tok', expires_in: 7200 }))
    if (ruta === '/api/Auth/login' && o.loginRaro) return r(200, { id: '77', token: 'SECRETO-TOKEN' })
    if (ruta === '/api/Auth/login') return o.login ? r(o.login, { errors: { UserName: ['Usuario desconocido'] } }) : r(200, { id: '77', auth_token: 'tok', expires_in: 7200 })
    if (ruta === '/api/Company/getOwnCompany') return r(200, 1)
    const skip = Number(new URL(`https://x${ruta}`).searchParams.get('$skip'))
    const desde = o.skip === 'pagina' ? skip * o.por : skip
    // La API documenta «datos» como lista de listas: se devuelve así.
    return r(200, { resultadosTotales: o.total ?? o.n, numeroDePaginas: o.paginas ?? Math.ceil(o.n / o.por), paginaActual: skip, elementosPorPagina: o.por, datos: [todas.slice(desde, desde + o.por)] })
  }
  return { llamadas, fetch }
}

describe('E7b · la lista de ERP10 · el cliente', () => {
  it('entra con las cuatro claves y lee la lista entera ($skip como página)', async () => {
    const d = doble({ n: 450, por: 200, skip: 'pagina' })
    const c = new ClienteDiezErp({ claves, fetch: d.fetch })
    const l = await c.lista()
    expect(l.empresas).toHaveLength(450)
    expect(l.total).toBe(450)
    expect(d.llamadas[0]).toMatchObject({ method: 'POST', ruta: '/api/Auth/login', body: { userName: 'usuario-de-prueba', password: 'clave-de-prueba', clientId: 'id-de-prueba', clientSecret: 'secreto-de-prueba' } })
    expect(d.llamadas.slice(1).every((x) => x.method === 'GET' && x.auth === 'Bearer tok' && x.ruta.startsWith('/api/Company/getCompanies?$orderby=codigo&$skip='))).toBe(true)
    expect(d.llamadas).toHaveLength(4)
  })
  it('y si $skip resulta ser el número de filas, sigue así sin repetir ninguna', async () => {
    const d = doble({ n: 450, por: 200, skip: 'filas' })
    const l = await new ClienteDiezErp({ claves, fetch: d.fetch }).lista()
    expect(l.empresas).toHaveLength(450)
    expect(new Set(l.empresas.map((e) => e.codigo)).size).toBe(450)
    expect(d.llamadas.map((x) => x.ruta.split('$skip=')[1]).filter(Boolean)).toEqual(['0', '1', '201', '401'])
  })
  it('lee la última página aunque numeroDePaginas venga corto (1.549 empresas, 7 páginas de 200)', async () => {
    const d = doble({ n: 1549, por: 200, skip: 'pagina', paginas: 7 })
    const l = await new ClienteDiezErp({ claves, fetch: d.fetch }).lista()
    expect(l.empresas).toHaveLength(1549)
    expect(d.llamadas).toHaveLength(9)
  })
  it('si ERP10 da menos empresas de las que dice, no devuelve media lista', async () => {
    const d = doble({ n: 450, por: 200, skip: 'pagina', total: 500 })
    await expect(new ClienteDiezErp({ claves, fetch: d.fetch }).lista()).rejects.toThrow('tiene 500 empresas y solo ha dado 450')
  })
  it('solo sale el login y la lista: ni los usuarios del despacho ni nada más', async () => {
    expect(ClienteDiezErp.puede('GET', '/api/Company/getCompanies?$skip=0')).toBe(true)
    expect(ClienteDiezErp.puede('GET', '/api/Company/getOwnCompany')).toBe(true)
    expect(ClienteDiezErp.puede('POST', '/api/Auth/login')).toBe(true)
    expect(ClienteDiezErp.puede('GET', '/api/User/getUsers')).toBe(false)
    expect(ClienteDiezErp.puede('GET', '/api/Proceedings/getProceedings')).toBe(false)
    expect(ClienteDiezErp.puede('POST', '/api/Company/getCompanies')).toBe(false)
    const c = new ClienteDiezErp({ claves, fetch: doble({ n: 1, por: 200, skip: 'pagina' }).fetch })
    await expect(c.get('/api/User/getUsers')).rejects.toThrow(/solo lee la lista de empresas de ERP10/)
  })
  it('si no deja entrar, lo dice sin las claves', async () => {
    const c = new ClienteDiezErp({ claves, fetch: doble({ n: 1, por: 200, skip: 'pagina', login: 400 }).fetch })
    const e = await c.lista().catch((x: Error) => x)
    expect(e).toBeInstanceOf(Error)
    expect((e as Error).message).toMatch(/^ERP10 no ha dejado entrar \(400\)/)
    for (const v of Object.values(claves)) expect((e as Error).message).not.toContain(v)
  })
  it('entra aunque el login venga con el JSON dentro de una cadena', async () => {
    const p = await new ClienteDiezErp({ claves, fetch: doble({ n: 3, por: 200, skip: 'pagina', loginDoble: true }).fetch }).probar()
    expect(p.idCliente).toBe('77')
  })
  it('si el login da 200 sin auth_token, el error no enseña el cuerpo', async () => {
    const e = await new ClienteDiezErp({ claves, fetch: doble({ n: 1, por: 200, skip: 'pagina', loginRaro: true }).fetch }).lista().catch((x: Error) => x)
    expect((e as Error).message).toMatch(/\(200\)/)
    expect((e as Error).message).not.toContain('SECRETO-TOKEN')
  })
  it('«Probar»: el código del despacho y cuántas empresas', async () => {
    const p = await new ClienteDiezErp({ claves, fetch: doble({ n: 45, por: 200, skip: 'pagina' }).fetch }).probar()
    expect(p).toEqual({ idCliente: '77', despacho: 1, empresas: 45 })
    expect(fraseProbado(p)).toBe('Conectada con ERP10 (despacho 1): 45 empresas en la lista.')
  })
})

describe('E7b · la lista de ERP10 · la forma corta', () => {
  it('lo que guarda Sumied, y nada de dirección, teléfonos, correos, contacto ni representante', () => {
    const e = empresaErp10({ codigo: 1504, nifCif: ' b-0000 0000 ', nombre: 'PANADERÍA DE PRUEBA SL', poblacion: 'ÁVILA', provincia: 'ÁVILA',
      direccion: 'X', telefonos: 'X', email: 'X', nombrePersonaDeContacto: 'X', nombreRepresentante: 'X', nifRepresentante: '00000000T',
      fechaAlta: 20190314, fechaBaja: 0, disponeOpcionLaboral: false, disponeOpcionFiscal: true, tipoOpcionFiscal: 1, disponeOpcionObligaciones: true,
      disponeOpcionRenta: false, disponeOpcionFacturacion: true, tipoOpcionFacturacion: 1 })
    expect(e).toEqual({ codigo: '1504', nif: 'B00000000', nombre: 'PANADERÍA DE PRUEBA SL', comercial: null, poblacion: 'ÁVILA', provincia: 'ÁVILA',
      alta: '2019-03-14', baja: null, laboral: false, contabilidad: 'general', obligaciones: true, renta: false, facturacion: true, facturacionServicios: true })
    expect(JSON.stringify(e)).not.toMatch(/X|00000000T/)
  })
  it('la contabilidad: 1 General, 2 y 4 Directa, 3 Módulos; sin la opción fiscal, ninguna', () => {
    const c = (t: number, fiscal = true) => empresaErp10({ codigo: 1, disponeOpcionFiscal: fiscal, tipoOpcionFiscal: t })?.contabilidad
    expect([c(1), c(2), c(3), c(4), c(9), c(1, false)]).toEqual(['general', 'directa', 'modulos', 'directa', null, null])
    expect(empresaErp10({ codigo: 1, disponeOpcionFacturacion: true, tipoOpcionFacturacion: 2 })).toMatchObject({ facturacion: true, facturacionServicios: false })
  })
  it('sin código válido, fuera', () => {
    expect(empresaErp10({ nombre: 'SIN CÓDIGO' })).toBeNull()
    expect(empresaErp10({ codigo: 'no vale!' })).toBeNull()
  })
  it('las fechas: AAAAMMDD o días de Clarion; 0 y lo raro, sin fecha', () => {
    expect(fechaErp10(20190314)).toBe('2019-03-14')
    expect(fechaErp10('20261209')).toBe('2026-12-09')
    expect(fechaErp10(4 + 36159)).toBe('1900-01-01')
    expect(fechaErp10(72687)).toBe('2000-01-01')
    expect(fechaErp10(0)).toBeNull()
    expect(fechaErp10(20190231)).toBeNull()
    expect(fechaErp10(123)).toBeNull()
    expect(fechaErp10(null)).toBeNull()
  })
  it('«datos» como lista o como lista de listas', () => {
    expect(filasDePagina({ datos: [{ codigo: 1 }, { codigo: 2 }] })).toHaveLength(2)
    expect(filasDePagina({ datos: [[{ codigo: 1 }, { codigo: 2 }], [{ codigo: 3 }]] })).toHaveLength(3)
    expect(filasDePagina(null)).toEqual([])
    expect(nifLimpio(' b-12.345 ')).toBe('B12345')
  })
  it('lo que ha pasado al leer, en palabras', () => {
    expect(fraseLeida({ total: 45, nuevas: 39, cambiadas: 6, bajas: 2, faltan: 1, codigo_repetido: ['1559'] }))
      .toBe('Lista leída de ERP10: 45 empresas en ERP10, 39 nuevas, 6 con cambios, 2 de baja, 1 que ya no están en ERP10 (no se borran). Sin poner el código 1559: otra empresa del despacho ya lo tiene en Sumied.')
    expect(fraseLeida({ total: 1 })).toBe('Lista leída de ERP10: 1 empresa en ERP10.')
  })
})

describe('E7b · la lista de ERP10 · el servidor de Cegid caído', () => {
  it('una página en vez de datos se dice en una frase, sin el código de la página', async () => {
    const fetch = async () => ({ status: 403, text: async () => '<!DOCTYPE html><html><head><title>Unavailable</title></head></html>' })
    await expect(new ClienteDiezErp({ claves, fetch }).probar()).rejects.toThrow(/^El servidor de Cegid no está disponible \(403\)\.$/)
  })
})
