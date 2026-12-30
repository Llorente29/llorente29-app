import { describe, expect, it } from 'vitest'
import {
  correoDelBorrador, crearBorrador, leerPeticion, SIN_PERMISO_BORRADOR, type PeticionBorrador,
} from '../../../../../supabase/functions/conta-crm-correo-gmail/borrador.ts'
import {
  paginaDeGoogle, permisosBastan, PERMISO_ENVIAR, PERMISO_LEER, PERMISO_REDACTAR,
} from '../../../../../supabase/functions/conta-crm-correo-gmail/correo.ts'

const CRED = { clientId: 'id', clave: 'clave' }
const pide = (x: Record<string, unknown> = {}) => leerPeticion({ para: ['uno@example.org'], asunto: 'Asunto', texto: 'Hola\n\nAdiós <b>', ...x })

describe('el permiso de borradores es aparte y opcional', () => {
  it('solo se pide cuando se pide', () => {
    const scope = (borradores?: boolean) => new URL(paginaDeGoogle(CRED, 'https://x/f', 's', null, borradores)).searchParams.get('scope')
    expect(scope()).toBe(`${PERMISO_LEER} ${PERMISO_ENVIAR}`)
    expect(scope(true)).toBe(`${PERMISO_LEER} ${PERMISO_ENVIAR} ${PERMISO_REDACTAR}`)
  })
  it('sin él, el buzón se conecta igual', () => {
    expect(permisosBastan(`${PERMISO_LEER} ${PERMISO_ENVIAR}`)).toBeNull()
  })
})

describe('la petición', () => {
  it('pide dirección, asunto y texto, y no calla una dirección mal escrita', () => {
    expect(pide({ para: [] })).toMatch(/a quién/)
    expect(pide({ para: ['uno@example.org', 'mal'] })).toMatch(/bien escrita: mal/)
    expect(pide({ cc: 'x@' })).toMatch(/bien escrita/)
    expect(pide({ asunto: ' ' })).toMatch(/asunto/)
    expect(pide({ texto: '' })).toMatch(/texto/)
  })
  it('sin html, el texto con la letra de los avisos y escapado', () => {
    const p = pide() as PeticionBorrador
    expect(p.html).toContain('Lato')
    expect(p.html).toContain('Adiós &lt;b&gt;')
    expect(p.html).not.toContain('cid:logo')
  })
  it('el correo lleva la copia y el logo dentro', () => {
    const p = pide({ cc: 'dos@example.org', empresa: 'e' }) as PeticionBorrador
    const raw = correoDelBorrador(p, 'contacto@example.org', 'Despacho', { tipo: 'image/png', bytes: new Uint8Array([1, 2, 3]) }, 'bor-1')
    expect(raw).toContain('To: uno@example.org\r\nCc: dos@example.org\r\n')
    expect(raw).toContain('From: "Despacho" <contacto@example.org>')
    expect(raw).toContain('Content-ID: <logo>')
  })
})

describe('Google', () => {
  const con = (estado: number, cuerpo: unknown) => {
    const llamadas: string[] = []
    const f = async (url: string) => { llamadas.push(url); return new Response(JSON.stringify(cuerpo), { status: estado }) }
    return { f, llamadas }
  }
  it('solo crea un borrador: nunca llama a enviar', async () => {
    const { f, llamadas } = con(200, { id: 'r1' })
    expect(await crearBorrador(f, 't', 'x')).toEqual({ ok: true, id: 'r1' })
    expect(llamadas).toEqual(['https://gmail.googleapis.com/gmail/v1/users/me/drafts'])
  })
  it('sin permiso, lo dice con lo que hay que pulsar', async () => {
    const { f } = con(403, { error: { message: 'Request had insufficient authentication scopes.' } })
    expect(await crearBorrador(f, 't', 'x')).toEqual({ ok: false, porque: SIN_PERMISO_BORRADOR })
  })
})
