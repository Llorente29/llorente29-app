// tests/unit/modules/conta/conector/conector.test.ts
//
// IAN1 · El conector de Sumied para la IA de cada usuario: el permiso (OAuth con PKCE), lo que ve la IA (seis consultas de
// solo leer) y lo que se le contesta (cifras del motor de siempre, identificadores tapados). Y que las direcciones públicas,
// la función y la base digan lo mismo.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  esUuid, hostDeSumied, huellaDe, iaDeLaVuelta, leerSolicitud, llaveDeLaCabecera, llaveNueva, metadatosDelRecurso, metadatosDelServidor, retoDe, RUTAS, volverCon, vueltasDelAlta,
} from '../../../../../supabase/functions/_shared/conector/oauth.ts'
import { atender, CONSULTAS, VERSIONES } from '../../../../../supabase/functions/_shared/conector/mcp.ts'
import { textoBusqueda, textoDeuda, textoDeudores, textoError, textoFicha, type EmpresaQueCobra } from '../../../../../supabase/functions/_shared/conector/respuestas.ts'
import { destinoDe } from './reescritura'

vi.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseEnabled: false }))
const { direccionDelConector, textoAlCambiar } = await import('@/modules/conta/conector/api')

const leer = (p: string) => readFileSync(resolve(__dirname, '../../../../..', p), 'utf8')
const CLAUDE = 'https://claude.ai/api/mcp/auth_callback'
const C = '1a010000-0000-4000-8000-000000000001'

describe('el permiso', () => {
  it('solo vuelve a Claude, a ChatGPT o a un programa de este ordenador', () => {
    expect(iaDeLaVuelta(CLAUDE)).toBe('Claude')
    expect(iaDeLaVuelta('https://claude.com/api/mcp/auth_callback')).toBe('Claude')
    expect(iaDeLaVuelta('https://chatgpt.com/connector_platform_oauth_redirect')).toBe('ChatGPT')
    expect(iaDeLaVuelta('http://localhost:33418/callback')).toBe('Un programa de este ordenador')
    for (const mala of ['https://claude.ai.ejemplo.invalid/api/mcp/auth_callback', 'https://claude.ai/otra', 'http://claude.ai/api/mcp/auth_callback', 'https://x@claude.ai/api/mcp/auth_callback',
      'https://claude.ai:8443/api/mcp/auth_callback', `${CLAUDE}#a`, 'https://localhost/callback', 'javascript:alert(1)', 'nada']) expect(iaDeLaVuelta(mala), mala).toBeNull()
  })
  it('el alta: de 1 a 5 vueltas y todas de la misma IA; el nombre lo pone Sumied', () => {
    expect(vueltasDelAlta([CLAUDE])).toEqual({ nombre: 'Claude', vueltas: [CLAUDE] })
    for (const mal of [[], [CLAUDE, 'https://ejemplo.invalid/'], [CLAUDE, 'http://localhost/cb'], [1], 'x', Array(6).fill(CLAUDE)]) expect(vueltasDelAlta(mal)).toBeNull()
  })
  it('la petición: con código, S256 y todo lo suyo; si falta algo, nada', () => {
    const q = { response_type: 'code', code_challenge_method: 'S256', client_id: C, redirect_uri: CLAUDE, code_challenge: 'a'.repeat(43), state: 'x y' }
    const s = leerSolicitud(new URLSearchParams(q))!
    expect(s).toEqual({ cliente: C, vuelta: CLAUDE, reto: 'a'.repeat(43), estado: 'x y' })
    expect(volverCon(s, { code: 'k' })).toBe(`${CLAUDE}?code=k&state=x+y`)
    for (const mal of [{ response_type: 'token' }, { code_challenge_method: 'plain' }, { client_id: 'x' }, { redirect_uri: 'https://ejemplo.invalid/' }, { code_challenge: 'corto' }])
      expect(leerSolicitud(new URLSearchParams({ ...q, ...mal }))).toBeNull()
  })
  it('las llaves: 256 bits, se guarda su huella; el reto, el del ejemplo de la norma (RFC 7636)', async () => {
    const k = llaveNueva()
    expect(k).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(llaveNueva()).not.toBe(k)
    expect(await huellaDe('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(await retoDe('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
    expect(await retoDe('corto')).toBeNull()
    expect(llaveDeLaCabecera(`Bearer ${k}`)).toBe(k)
    expect(llaveDeLaCabecera('Bearer eyJhbGciOi.x.y')).toBeNull()
    expect(esUuid(C)).toBe(true)
  })
  it('las direcciones salen del dominio de Sumied, nunca de uno de fuera', () => {
    expect(hostDeSumied('app.sumied.com')).toBe('app.sumied.com')
    expect(hostDeSumied('Ejemplo.sumied.com')).toBe('ejemplo.sumied.com')
    for (const mal of ['app.folvy.app', 'sumied.com.ejemplo.invalid', 'a.b.sumied.com', '', null]) expect(hostDeSumied(mal)).toBeNull()
    expect(metadatosDelRecurso('https://app.sumied.com').resource).toBe('https://app.sumied.com/mcp')
    expect(metadatosDelServidor('https://app.sumied.com')).toMatchObject({ issuer: 'https://app.sumied.com', code_challenge_methods_supported: ['S256'] })
    expect(direccionDelConector('ejemplo.sumied.com')).toBe('https://ejemplo.sumied.com/mcp')
    expect(direccionDelConector('localhost:5173')).toBe('https://app.sumied.com/mcp')
  })
})

describe('lo que habla con la IA', () => {
  const eco = vi.fn(async (c: string, v: string) => ({ texto: `${c}:${v}` }))
  const pide = (method: string, params?: unknown, id: unknown = 1) => atender({ jsonrpc: '2.0', id, method, params }, eco)
  it('se presenta con la versión que le piden o, si no la conoce, con la suya', async () => {
    expect((await pide('initialize', { protocolVersion: '2025-06-18' }))!.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'sumied' } })
    expect((await pide('initialize', { protocolVersion: '1999-01-01' }))!.result).toMatchObject({ protocolVersion: VERSIONES[0] })
  })
  it('seis consultas y todas de solo leer', async () => {
    const r = (await pide('tools/list'))!.result as { tools: typeof CONSULTAS }
    expect(r.tools.map((t) => t.name)).toEqual(['buscar_cliente', 'ver_ficha', 'ver_lo_que_debe', 'correo_cobro_pendiente', 'ver_quien_debe', 'ver_facturas'])
    expect(r.tools.every((t) => t.annotations.readOnlyHint && !t.annotations.destructiveHint)).toBe(true)
  })
  it('ejecuta la que existe, con su dato; sin él o con otra, lo dice', async () => {
    expect((await pide('tools/call', { name: 'ver_ficha', arguments: { cliente_id: C } }))!.result).toEqual({ content: [{ type: 'text', text: `ver_ficha:${C}` }], isError: false })
    expect((await pide('tools/call', { name: 'ver_ficha', arguments: {} }))!.result).toMatchObject({ isError: true })
    expect((await pide('tools/call', { name: 'borrar_cliente', arguments: {} }))!.error?.code).toBe(-32602)
    expect(eco).toHaveBeenCalledTimes(1)
    expect((await pide('tools/call', { name: 'ver_quien_debe' }))!.result).toEqual({ content: [{ type: 'text', text: 'ver_quien_debe:' }], isError: false })
    expect((await pide('tools/call', { name: 'ver_quien_debe', arguments: { persona: 3 } }))!.result).toMatchObject({ isError: true })
  })
  it('un aviso no se contesta; lo que no se entiende, error', async () => {
    expect(await atender({ jsonrpc: '2.0', method: 'notifications/initialized' }, eco)).toBeNull()
    expect((await atender('hola', eco))!.error?.code).toBe(-32600)
    expect((await pide('resources/list'))!.error?.code).toBe(-32601)
  })
})

describe('lo que se le contesta', () => {
  it('la búsqueda dice cuántos hay y si faltan', () => {
    const cl = { id: C, nombre: 'Peluquería Inventada SL', ciudad: null, estado: 'activo' }
    expect(textoBusqueda({ clientes: [cl], total: 1 }, 'pelu')).toBe(`1 cliente con «pelu»:\n- Peluquería Inventada SL · estado: activo · id: ${C}`)
    expect(textoBusqueda({ clientes: [cl], total: 40 }, 'pelu')).toContain('40 clientes con «pelu»; aquí van los 1 primeros')
    expect(textoBusqueda({ clientes: [], total: 0 }, 'zz')).toContain('No hay ningún cliente')
  })
  it('un id con pinta de número de la Seguridad Social no se tapa: la IA lo necesita entero', () => {
    const id = '1a010000-0000-4000-8000-123456789012'
    expect(textoBusqueda({ clientes: [{ id, nombre: 'Uno', ciudad: null, estado: null }], total: 1 }, 'uno')).toContain(id)
  })
  it('la ficha, por secciones y con los identificadores tapados', () => {
    const t = textoFicha({ cliente: 'Peluquería Inventada SL', filas: [
      { id: 'a', seccion: 'actividad', etiqueta: 'Nota', valor: 'Su DNI 12345678Z\nllamar' }, { id: 'b', seccion: 'datos', etiqueta: 'Ciudad', valor: 'Villaejemplo' }] }, '2026-12-22')
    expect(t).toBe('# Peluquería Inventada SL\nFicha en Sumied a 22/12/2026.\n\n## Datos\n- Ciudad: Villaejemplo\n\n## Actividad\n- Nota: Su DNI [DNI] llamar')
  })
  const cuota = (m: Record<string, unknown>) => ({ gc_id: 'PM1', recibo_id: null, party_id: C, cliente: 'X', mes: '2026-11', estado_gc: 'failed', fecha: '2026-11-05', devuelto_el: '2026-11-08', cent: 9000, ...m })
  const empresa = (cuotas: Record<string, unknown>[]): EmpresaQueCobra => ({ company_id: 'e', empresa: 'Asesoría Ejemplo', hoy: '2026-12-22', desde: '2026-11-01', cuotas, cobros_sin_cuota: [], ajustes: { recargo_cent: 200 } })
  it('la deuda: línea a línea, con el recargo y el total del motor de «Te deben»', () => {
    const t = textoDeuda('Peluquería Inventada SL', C, [{ e: empresa([cuota({}), cuota({ gc_id: 'deuda:1', estado_gc: 'deuda_anterior', fecha: '2026-06-01', devuelto_el: null, cent: 5000, concepto: 'Cuota de junio' })]) }], '2026-12-22')
    expect(t).toContain('Lo que debe a 22/12/2026: 142,00 €')
    expect(t).toContain('- Recibo de noviembre 2026, cargado el 05/11/2026, devuelto el 08/11/2026: 90,00 €; pendiente 90,00 €')
    expect(t).toContain('Cuota de junio')
    expect(t).toContain('Recargo por devolución (1 recibo): 2,00 €')
  })
  it('quién debe: de más a menos, sumando empresas, con la misma cuenta que cliente a cliente', () => {
    const D = '1a010000-0000-4000-8000-000000000002'
    const es = [empresa([cuota({}), cuota({ gc_id: 'PM2', party_id: D, cliente: 'Bar | Inventado', cent: 20000 }), cuota({ gc_id: 'PM3', party_id: 'z', cliente: 'Ya pagó', pagado_por: 'banco', pagado_el: '2026-11-20' })]),
      { ...empresa([cuota({ gc_id: 'PM4', fecha: '2026-11-02', cent: 1000 })]), company_id: 'e2' }]
    const t = textoDeudores({ persona: null, empresas: es }, '', '2026-12-22')
    expect(t).toContain('# Deuda de todo el despacho\nA 22/12/2026: 306,00 €, de 2 clientes.')
    expect(t).toContain('| Bar / Inventado | 202,00 € | 1 | 05/11/2026 |\n| X | 104,00 € | 2 | 02/11/2026 |')
    expect(t).not.toContain('Ya pagó')
    const uno = textoDeuda('X', C, es.map((e) => ({ e: { ...e, cuotas: e.cuotas.filter((c) => c.party_id === C) } })), '2026-12-22')
    expect(uno).toContain('Lo que debe a 22/12/2026: 104,00 €')
    expect(textoDeudores({ persona: 'Ana Inventada', cartera: 3, empresas: es }, 'ana', '2026-12-22')).toContain('# Deuda de los clientes que lleva Ana Inventada')
  })
  it('quién debe: si la persona no está clara, da los nombres y ninguna cifra', () => {
    expect(textoDeudores({ persona: null, varias: true, candidatos: ['Ana Uno', 'Ana Dos'], empresas: [] }, 'ana', '2026-12-22')).toBe('Hay varias personas con «ana». Pregunta cuál es:\n- Ana Uno\n- Ana Dos')
    expect(textoDeudores({ persona: null, varias: false, candidatos: ['Ana Uno'], empresas: [] }, 'zz', '2026-12-22')).toContain('Nadie del equipo se llama «zz»')
    expect(textoDeudores({ persona: 'Ana Uno', cartera: 0, empresas: [] }, 'ana', '2026-12-22')).toBe('En Sumied, Ana Uno no lleva a ningún cliente.')
    expect(textoDeudores({ persona: null, empresas: [] }, '', '2026-12-22')).toContain('no debe nada nadie')
  })
  it('sin deuda lo dice, y siempre dice qué cuenta', () => {
    expect(textoDeuda('X', C, [], '2026-12-22')).toMatch(/no tiene recibos ni deuda.*\n\nCuenta lo mismo que «Te deben»/)
    expect(textoDeuda('X', C, [{ e: empresa([]) }], '2026-12-22')).toContain('Lo que debe a 22/12/2026: 0,00 €')
  })
  it('los errores: en palabras, sin la marca ni el detalle de la base', () => {
    expect(textoError({ code: '42501', message: 'IAN1: ese despacho no es el que tienes abierto.' }, 'Asesoría Ejemplo')).toContain('Abre «Asesoría Ejemplo» en Sumied')
    expect(textoError({ code: 'P0002', message: 'IAN1: ese cliente no está en este despacho.' }, 'A')).toBe('Ese cliente no está en este despacho.')
    expect(textoError({ code: '42P01', message: 'relation "x" does not exist' }, 'A')).not.toContain('relation')
  })
  it('encender y apagar se confirman con contenido', () => {
    expect(textoAlCambiar(true, 0)).toContain('puede conectar ya su IA')
    expect(textoAlCambiar(false, 2)).toBe('Apagada. Se han cortado 2 conexiones.')
  })
})

describe('las direcciones, la función y la base dicen lo mismo', () => {
  const vercel = JSON.parse(leer('vercel.json')) as { rewrites: { source: string; has?: { type: string; value: string }[]; destination: string }[]; headers: { source: string }[] }
  const funcion = leer('supabase/functions/conta-conector/index.ts')
  const sql = leer('supabase/migrations/20261222T0030_ian1_conector_ia.sql')
  it('cada dirección pública va a la función (o a la página del permiso), solo en Sumied y antes del «todo lo demás»', () => {
    const va = (ruta: string, host = 'app.sumied.com') => destinoDe(vercel.rewrites, ruta, host)
    const F = 'https://xzmpnchlguibclvxyynt.supabase.co/functions/v1/conta-conector'
    expect(va(RUTAS.mcp)).toBe(`${F}/mcp?h=:marca`)
    expect(va(RUTAS.registro)).toBe(`${F}/registro?h=:marca`)
    expect(va(RUTAS.llave)).toBe(`${F}/llave?h=:marca`)
    expect(va(RUTAS.soltar)).toBe(`${F}/soltar?h=:marca`)
    expect(va('/.well-known/oauth-protected-resource', 'ejemplo.sumied.com')).toBe(`${F}/recurso?h=:marca`)
    expect(va('/.well-known/oauth-authorization-server')).toBe(`${F}/servidor?h=:marca`)
    expect(va(RUTAS.autorizar)).toBe('/conector.html')
    expect(va(RUTAS.mcp, 'app.folvy.app')).toBe('/index.html')
    expect(existsSync(resolve(__dirname, '../../../../..', 'conector.html'))).toBe(true)
    expect(leer('vite.config.ts')).toContain("'conector.html'")
  })
  it('la página del permiso no se puede meter dentro de otra', () => {
    expect(JSON.stringify(vercel.headers)).toContain("frame-ancestors 'none'")
  })
  const sql2 = leer('supabase/migrations/20261222T0330_ian2_correo_cobro.sql') + leer('supabase/migrations/20261222T0730_ian3_quien_debe.sql')
  const firma = leer('supabase/migrations/20261217T1615_crmp2_firma_despacho.sql')
  it('todo lo que la función pide a la base existe (regla 40)', () => {
    const pedidas = [...funcion.matchAll(/\.rpc\('([a-z_]+)'/g)].map((m) => m[1])
    expect(pedidas.length).toBeGreaterThan(12)
    for (const f of pedidas) expect(sql + sql2 + firma, f).toContain(`create or replace function public.${f}(`)
  })
  it('solo lee: la función no toca ninguna tabla por su cuenta', () => {
    expect(funcion).not.toMatch(/(admin|bd)\s*\.from\(|\.(insert|update|upsert)\(/)
  })
  it('las consultas corren con la sesión de la persona, no con la del servidor', () => {
    expect(funcion).toContain('consultarSumied(await comoLaPersona(')
    for (const f of ['conta_crm_conector_buscar', 'conta_crm_conector_ficha', 'conta_cobro_conector_deuda', 'conta_cobro_conector_correo', 'conta_cobro_conector_deudores']) {
      expect(leer('supabase/functions/_shared/conector/consultar.ts')).toContain(`bd.rpc('${f}'`)
      expect(sql + sql2).toMatch(new RegExp(`function public\\.${f}\\([^)]*\\) returns jsonb\\nlanguage plpgsql stable security invoker`))
    }
  })
  it('la vuelta atrás quita cada tabla y cada función de la tanda', () => {
    const vuelta = leer('supabase/vuelta-atras/20261222T0030_ian1_conector_ia.down.sql')
    for (const m of sql.matchAll(/create or replace function public\.([a-z_]+)\(/g)) expect(vuelta, m[1]).toContain(`drop function if exists public.${m[1]}(`)
    for (const m of sql.matchAll(/create table if not exists public\.([a-z_]+)/g)) expect(vuelta, m[1]).toContain(`drop table if exists public.${m[1]};`)
  })
})
