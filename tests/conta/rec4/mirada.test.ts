// tests/conta/rec4/mirada.test.ts
//
// REC4 · Cuántas carpetas tiene cada cliente, quién las usa y quién entra. Nombres, NIF y correos inventados.
import { describe, expect, it } from 'vitest'
import { compartidas, hallar, mirarTodas, mirarUna } from '../../../supabase/functions/_shared/drive/mirada'
import type { CarpetaVista, SinCarpeta } from '../../../supabase/functions/_shared/drive/rastreo'

const H = (id: string, nombre: string, padre: string | null = null): CarpetaVista => ({ id, nombre, padre, unidad: null })
const C = (id: string, nombre: string): SinCarpeta => ({ company_id: id, nombres: [nombre], comercial: null, nif: null, codigo: null })
const AHORA = Date.parse('2027-01-02T12:00:00Z')
type Cuerpo = Record<string, unknown>
const red = (raiz: Cuerpo, papeles: Cuerpo, hijas: Cuerpo = { files: [] }) => {
  const pedidas: { url: string; metodo: string }[] = []
  const f = (async (url: string, o?: RequestInit) => {
    pedidas.push({ url: decodeURIComponent(String(url)).replaceAll('+', ' '), metodo: o?.method ?? 'GET' })
    const u = pedidas.at(-1)!.url
    const j = u.includes('mimeType != ') ? papeles : u.includes('mimeType = ') ? hijas : raiz
    return new Response(JSON.stringify(j), { status: j.error ? 403 : 200 })
  }) as unknown as typeof fetch
  return { f, pedidas }
}

describe('REC4 · las carpetas de cada cliente', () => {
  it('la que usa Sumied y la otra, con lo que tienen dentro', () => {
    const r = hallar({ madre: 'M', clientes: [C('p1', 'Ana Inventada Prueba')], puestas: [{ party_id: 'p1', folder_id: 's' }], ocupadas: ['s'],
      carpetas: [H('M', 'CLIENTES'), H('s', 'ANA INVENTADA PRUEBA', 'M'), H('v', 'Archivo'), H('o', 'Inventada Prueba Ana', 'v'), H('o1', 'Facturas', 'o'), H('o2', '2026', 'o1')] })
    expect(r).toMatchObject([{ folder_id: 's', por: 'suya', en_clientes: true, ruta: 'CLIENTES', dentro: [] }, { folder_id: 'o', por: 'nombre', en_clientes: false, ruta: 'Archivo', dentro: ['o1', 'o2'] }])
  })
  it('la apuntada que ya no se ve sale igual', () => {
    expect(hallar({ madre: 'M', clientes: [], puestas: [{ party_id: 'p1', folder_id: 'x' }], ocupadas: ['x'], carpetas: [] })).toMatchObject([{ nombre: '(no se ve)', ruta: '' }])
  })
})

describe('REC4 · por dentro', () => {
  const persona = (correo: string, createdTime: string, x: Cuerpo = {}) => ({ createdTime, lastModifyingUser: { emailAddress: correo }, ...x })
  it('quién entra, y si le viene de arriba; también quien solo entra en una de dentro', async () => {
    const { f, pedidas } = red(
      { owners: [{ emailAddress: 'Despacho@Inventado.test' }], capabilities: { canAddChildren: true }, permissions: [
        { type: 'user', role: 'writer', emailAddress: 'cliente@inventado.test', permissionDetails: [{ inherited: true }, { inherited: false }] },
        { type: 'user', role: 'writer', emailAddress: 'arriba@inventado.test', permissionDetails: [{ inherited: true }] },
        { type: 'anyone', role: 'reader', permissionDetails: [{ inherited: false }] }] },
      { files: [] },
      { files: [{ permissions: [{ type: 'user', role: 'writer', emailAddress: 'solo-facturas@inventado.test', permissionDetails: [{ inherited: false }] }, { type: 'user', role: 'writer', emailAddress: 'arriba@inventado.test', permissionDetails: [{ inherited: true }] }] }] })
    const r = await mirarUna(f, 't', { party_id: 'p', folder_id: 'c', dentro: ['d'] }, AHORA)
    expect(r).toMatchObject({ dueno: 'despacho@inventado.test', se_puede_guardar: true, ficheros: 0, ultimo_en: null, fallo: null })
    expect(r.accesos.map((a) => [a.correo, a.rol, a.heredado, a.dentro])).toEqual([
      ['cliente@inventado.test', 'writer', false, false], ['arriba@inventado.test', 'writer', true, false], [null, 'reader', false, false], ['solo-facturas@inventado.test', 'writer', false, true]])
    expect(pedidas.every((p) => p.metodo === 'GET')).toBe(true)
  })
  it('lo que sube Sumied no cuenta como de una persona, y lo de hace más de seis meses no cuenta como uso', async () => {
    const { f } = red({}, { nextPageToken: 'x', files: [persona('equipo@inventado.test', '2027-01-02T09:00:00Z', { appProperties: { gdr1_sha256: 'a' } }), persona('Cliente@inventado.test', '2026-12-20T09:00:00Z', { modifiedTime: '2024-01-01T00:00:00Z' }), persona('viejo@inventado.test', '2022-01-01T00:00:00Z')] })
    expect(await mirarUna(f, 't', { party_id: 'p', folder_id: 'c', dentro: [] }, AHORA)).toMatchObject({
      ficheros: 3, hay_mas: true, ultimo_en: '2027-01-02T09:00:00Z', ultimo_por: 'Sumied', ultimo_persona_en: '2026-12-20T09:00:00Z', manos: [{ correo: 'cliente@inventado.test', n: 1 }] })
  })
  it('una que falla lo dice y no para a las demás; sin tiempo, no empieza', async () => {
    const { f } = red({ error: { message: 'sin permiso' } }, {})
    const filas = [{ party_id: 'p', folder_id: 'a', dentro: [] }, { party_id: 'p', folder_id: 'b', dentro: [] }]
    expect((await mirarTodas(f, 't', filas, () => 0, 1)).map((x) => x.fallo)).toEqual(['Drive: sin permiso', 'Drive: sin permiso'])
    expect(await mirarTodas(f, 't', filas, () => 2, 1)).toEqual([])
  })
})

describe('REC5 · las que comparten los clientes', () => {
  it('la primera que se ve de cada dueño, con lo de dentro; ni las de una unidad compartida ni las que cuelgan de otra', () => {
    const D = (id: string, nombre: string, padre: string | null, dueno: string | null, unidad: string | null = null): CarpetaVista => ({ id, nombre, padre, unidad, dueno })
    expect(compartidas([D('a', 'GESTOR', 'noSeVe', 'cliente@inventado.test'), D('b', 'Octubre', 'a', 'cliente@inventado.test'), D('M', 'CLIENTES', null, 'despacho@inventado.test'), D('c', 'De otro, ya dentro', 'M', 'cliente@inventado.test'), D('u', 'Unidad', null, null, 'U')]))
      .toEqual([{ folder_id: 'a', nombre: 'GESTOR', dueno: 'cliente@inventado.test', dentro: ['b'] }, { folder_id: 'M', nombre: 'CLIENTES', dueno: 'despacho@inventado.test', dentro: ['c'] }])
  })
})
