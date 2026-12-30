// PAU4 (29/12) · El aviso del cambio, también a la dirección que tiene GoCardless si es otra. Datos inventados.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buzonDe, otrasDirecciones, segundasDirecciones } from '../../../../../supabase/functions/conta-cobro-aviso/segundaDireccion'

type Fila = Record<string, unknown>
const base = (tablas: Record<string, Fila[]>, rota?: string) => ({
  from(tabla: string) {
    let filas = tablas[tabla] ?? []
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => { filas = filas.filter((f) => f[c] === v); return q },
      in: async (c: string, v: unknown[]) => (tabla === rota ? { data: null, error: { message: 'sin conexión' } } : { data: filas.filter((f) => v.includes(f[c])), error: null }),
    }
    return q
  },
})
const tablas = (...correos: (string | null)[]) => ({
  conta_gc_suscripcion: [...correos.map((_, i) => ({ company_id: 'E1', gc_id: `SB${i}`, gc_cliente_id: `CU${i}` })), { company_id: 'E1', gc_id: 'SBX', gc_cliente_id: null }],
  conta_gc_cliente: [{ company_id: 'E2', gc_id: 'CU0', correo: 'otra-empresa@example.com' }, ...correos.map((correo, i) => ({ company_id: 'E1', gc_id: `CU${i}`, correo }))],
})

describe('PAU4 · la segunda dirección del aviso', () => {
  it('el mismo buzón escrito de otra forma no es otra dirección', () => {
    expect(buzonDe(' Ana.Prueba+cobros@GMAIL.com')).toBe('anaprueba@gmail.com')
    expect(otrasDirecciones('anaprueba@gmail.com', ['ana.prueba@googlemail.com'])).toEqual([])
    expect(otrasDirecciones('ana@example.com', ['ANA@example.com '])).toEqual([])
    expect(otrasDirecciones('ana.prueba@example.com', ['anaprueba@example.com'])).toEqual(['anaprueba@example.com'])
    expect(otrasDirecciones('ana@gmail.com', ['ana@example.com'])).toEqual(['ana@example.com'])
  })
  it('sin dirección que valga, ninguna: ni vacía, ni dos juntas, ni con saltos', () => {
    for (const x of [null, undefined, '', 'sin-arroba', 'a@example.com, b@example.com', 'a@example.com\r\nBcc: b@example.com', '<a@example.com>']) expect(otrasDirecciones('ana@example.com', [x])).toEqual([])
  })
  it('las lee de los clientes de GoCardless a los que se les pausa, en ESTA empresa y sin repetir', async () => {
    const lee = (t: Record<string, Fila[]>, subs: string[]) => segundasDirecciones(base(t), 'E1', subs, 'ficha@example.com')
    expect(await lee(tablas('gc@example.com'), ['SB0'])).toEqual(['gc@example.com'])
    expect(await lee(tablas('gc@example.com', 'dos@example.com', 'GC@example.com', 'ficha@example.com'), ['SB0', 'SB1', 'SB2', 'SB3'])).toEqual(['gc@example.com', 'dos@example.com'])
    expect(await lee(tablas('gc@example.com', 'dos@example.com'), ['SB1'])).toEqual(['dos@example.com'])
    for (const [t, s] of [[tablas(null), ['SB0']], [tablas('gc@example.com'), []], [tablas('gc@example.com'), ['SBX']]] as const) expect(await lee(t, [...s])).toEqual([])
  })
  it('si no se puede leer, falla: el aviso no sale a medias', async () => {
    for (const t of ['conta_gc_suscripcion', 'conta_gc_cliente']) await expect(segundasDirecciones(base(tablas('gc@example.com'), t), 'E1', ['SB0'], 'ficha@example.com')).rejects.toThrow(/no se han? podido leer.*sin conexión/)
  })
  it('el envío: solo de verdad, después de apuntar el aviso, en correo aparte y con un apunte que no es otro «aviso_cargo»', () => {
    const f = readFileSync('supabase/functions/conta-cobro-aviso/index.ts', 'utf8')
    const copia = f.indexOf('if (!prueba && deVerdad) for (const [i, segunda]')
    expect(f.split("p_tipo: 'aviso_cargo',")).toHaveLength(2)
    expect(copia).toBeGreaterThan(f.indexOf("p_tipo: 'aviso_cargo',"))
    expect(f.indexOf("p_tipo: 'aviso_cargo_copia'")).toBeGreaterThan(copia)
    expect(f).toContain('{ ...correo, para: segunda, clave: `c2-${recibo}-g${i}` }')
    expect(f).not.toMatch(/\b(Bcc|Cc):/)
  })
  it('el que salió y no quedó apuntado se dice entero, también si después falla otra cosa, y no cuenta como «sin enviar»', () => {
    const f = readFileSync('supabase/functions/conta-cobro-aviso/index.ts', 'utf8')
    expect(f.split('${fraseSinApunte()}${fraseSinCopia()}')).toHaveLength(3)
    expect(f).toContain('ok: mal.length === 0 && sinApunte.length === 0')
  })
})
