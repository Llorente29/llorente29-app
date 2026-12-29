// PAU4 (29/12) · El aviso del cambio, también a la dirección que tiene GoCardless si es otra. Datos inventados.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buzonDe, otraDireccion, segundaDireccion } from '../../../../../supabase/functions/conta-cobro-aviso/segundaDireccion'

type Fila = Record<string, unknown>
const base = (tablas: Record<string, Fila[]>, rota?: string) => ({
  from(tabla: string) {
    let filas = tablas[tabla] ?? []
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => { filas = filas.filter((f) => f[c] === v); return q },
      maybeSingle: async () => (tabla === rota ? { data: null, error: { message: 'sin conexión' } } : { data: filas[0] ?? null, error: null }),
    }
    return q
  },
})
const tablas = (correo: string | null) => ({
  conta_cobro_cliente: [{ company_id: 'E1', party_id: 'P1', gc_cliente_id: 'CU1' }, { company_id: 'E1', party_id: 'P2', gc_cliente_id: null }],
  conta_gc_cliente: [{ company_id: 'E2', gc_id: 'CU1', correo: 'otra-empresa@example.com' }, { company_id: 'E1', gc_id: 'CU1', correo }],
})

describe('PAU4 · la segunda dirección del aviso', () => {
  it('el mismo buzón escrito de otra forma no es otra dirección', () => {
    expect(buzonDe(' Ana.Prueba+cobros@GMAIL.com')).toBe('anaprueba@gmail.com')
    expect(otraDireccion('anaprueba@gmail.com', 'ana.prueba@googlemail.com')).toBeNull()
    expect(otraDireccion('ana@example.com', 'ANA@example.com ')).toBeNull()
    expect(otraDireccion('ana.prueba@example.com', 'anaprueba@example.com')).toBe('anaprueba@example.com')
    expect(otraDireccion('ana@gmail.com', 'ana@example.com')).toBe('ana@example.com')
  })
  it('sin dirección que valga, ninguna: ni vacía, ni dos juntas, ni con saltos', () => {
    for (const x of [null, undefined, '', 'sin-arroba', 'a@example.com, b@example.com', 'a@example.com\r\nBcc: b@example.com', '<a@example.com>']) expect(otraDireccion('ana@example.com', x)).toBeNull()
  })
  it('la lee del cliente de GoCardless de ESTA empresa', async () => {
    expect(await segundaDireccion(base(tablas('gc@example.com')), 'E1', 'P1', 'ficha@example.com')).toBe('gc@example.com')
    expect(await segundaDireccion(base(tablas(null)), 'E1', 'P1', 'ficha@example.com')).toBeNull()
    for (const p of ['P2', 'P9']) expect(await segundaDireccion(base(tablas('gc@example.com')), 'E1', p, 'ficha@example.com')).toBeNull()
  })
  it('si no se puede leer, falla: el aviso no sale a medias', async () => {
    for (const t of ['conta_cobro_cliente', 'conta_gc_cliente']) await expect(segundaDireccion(base(tablas('gc@example.com'), t), 'E1', 'P1', 'ficha@example.com')).rejects.toThrow(/no se ha podido leer.*sin conexión/)
  })
  it('el envío: solo de verdad, después de apuntar el aviso, en correo aparte y con un apunte que no es otro «aviso_cargo»', () => {
    const f = readFileSync('supabase/functions/conta-cobro-aviso/index.ts', 'utf8')
    const copia = f.indexOf('if (segunda && !prueba && deVerdad)')
    expect(f.split("p_tipo: 'aviso_cargo',")).toHaveLength(2)
    expect(copia).toBeGreaterThan(f.indexOf("p_tipo: 'aviso_cargo',"))
    expect(f.indexOf("p_tipo: 'aviso_cargo_copia'")).toBeGreaterThan(copia)
    expect(f).toContain('{ ...correo, para: segunda, clave: `c2-${recibo}-g` }')
    expect(f).not.toMatch(/\b(Bcc|Cc):/)
  })
})
