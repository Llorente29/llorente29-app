// tests/conta/h55/clavesComparar.test.ts
//
// H55c · El caso que falló (run 48329080397, 09/12 14:52): «Comparar modelos» mandaba en x-internal-key
// la clave antigua que da la API de Supabase (un JWT de service_role que la pasarela acepta), y no es la
// SUPABASE_SERVICE_ROLE_KEY que tiene la función: 403. Ahora manda la antigua solo a la pasarela y, en
// x-internal-key, la nueva (sb_secret_…), que la función tiene en SUPABASE_SECRET_KEYS.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { revisarClave } from '../../../supabase/functions/conta-bitrix-leer/clave'
// @ts-expect-error módulo .mjs sin tipos
import { clavesDeLaApi } from '../../../scripts/conta/h55/claves.mjs'

// Inventadas y partidas: enteras, la comprobación de secretos las tomaría por de verdad.
const secreta = (resto: string) => 'sb_' + 'secret_' + resto
const jwt = (firma: string) => 'eyJ' + 'hbGciOiJIUzI1NiJ9.e30.' + firma
const DE_LA_API = jwt('firma-de-la-api')        // la que da la API: la pasarela la acepta
const DE_LA_FUNCION = jwt('firma-de-la-funcion') // la que tiene la función en SUPABASE_SERVICE_ROLE_KEY
const NUEVA = secreta('0'.repeat(24))
const funcion = { antigua: DE_LA_FUNCION, nuevas: JSON.stringify({ default: NUEVA }) }
// Lo que contesta GET /v1/projects/<ref>/api-keys?reveal=true (la forma; las claves, inventadas).
const api = [
  { name: 'anon', type: 'legacy', api_key: jwt('anon') },
  { name: 'service_role', type: 'legacy', api_key: DE_LA_API },
  { name: 'default', type: 'publishable', api_key: 'sb_' + 'publishable_' + '1'.repeat(24) },
  { name: 'default', type: 'secret', api_key: NUEVA },
]

describe('las claves de «Comparar modelos»', () => {
  it('antes: la antigua de la API en x-internal-key no casa con la de la función (el 403)', () => {
    expect(revisarClave(DE_LA_API, funcion).vale).toBe(false)
  })
  it('ahora: la antigua va a la pasarela y la nueva a x-internal-key, que sí casa', () => {
    const c = clavesDeLaApi(api)
    expect(c.pasarela).toBe(DE_LA_API)
    expect(c.interna).toBe(NUEVA)
    expect(revisarClave(c.interna, funcion).vale).toBe(true)
  })
  it('con varias secretas, la «default»; sin ninguna, la antigua en las dos', () => {
    const otra = { name: 'otra', type: 'secret', api_key: secreta('2'.repeat(24)) }
    expect(clavesDeLaApi([otra, ...api]).interna).toBe(NUEVA)
    expect(clavesDeLaApi(api.slice(0, 2))).toEqual({ pasarela: DE_LA_API, interna: DE_LA_API })
  })
  it('sin la antigua no hay con qué pasar la pasarela: null', () => {
    expect(clavesDeLaApi(api.slice(2)).pasarela).toBeNull()
    expect(clavesDeLaApi(null)).toEqual({ pasarela: null, interna: null })
  })
  it('el workflow las usa así y no escribe ninguna en el registro', () => {
    const w = readFileSync('.github/workflows/comparar-modelos-ocr.yml', 'utf8')
    expect(w).toContain('-H "Authorization: Bearer $PASARELA" -H "x-internal-key: $INTERNA"')
    expect(w).toContain('node scripts/conta/h55/claves.mjs /tmp/claves.json /tmp > /dev/null')
    expect(w).toContain('echo "::add-mask::$PASARELA"')
    expect(w).toContain('echo "::add-mask::$INTERNA"')
  })
  it('la función crea su cliente con su propia clave de servicio, no con la que llega', () => {
    const f = readFileSync('supabase/functions/ocr-albaran/index.ts', 'utf8')
    expect(f).toContain("const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || internalKey.trim();")
  })
})
