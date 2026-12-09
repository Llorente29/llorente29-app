// tests/conta/h55/claveInterna.test.ts
//
// H55b · ocr-albaran reconoce la llamada interna con la clave de servicio en sus dos formatos: la
// antigua (JWT, SUPABASE_SERVICE_ROLE_KEY) y la nueva (sb_secret_…, SUPABASE_SECRET_KEYS). El 09/12 el
// workflow «Comparar modelos» mandó la nueva y el modo «comparar» contestó 403.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { revisarClave } from '../../../supabase/functions/conta-bitrix-leer/clave'

const fuente = readFileSync('supabase/functions/ocr-albaran/index.ts', 'utf8')
const ANTIGUA = 'eyJhbGciOiJIUzI1NiJ9.e30.firma-inventada'
// Inventadas y partidas, como en claveRecuento.test.ts: enteras, la comprobación de secretos las tomaría por de verdad.
const secreta = (resto: string) => 'sb_' + 'secret_' + resto
const NUEVA = secreta('0'.repeat(24))
const claves = { antigua: ANTIGUA, nuevas: JSON.stringify({ default: NUEVA }) }

describe('la llamada interna de ocr-albaran', () => {
  it('compara con las dos claves del proyecto, no solo con la antigua', () => {
    expect(fuente).toContain("revisarClave(internalKey, { antigua: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', nuevas: Deno.env.get('SUPABASE_SECRET_KEYS') ?? '' })")
    expect(fuente).not.toMatch(/internalKey === serviceKey/)
  })
  it('la antigua y la nueva valen; otra, no (y no se dice cuál era)', () => {
    expect(revisarClave(ANTIGUA, claves).vale).toBe(true)
    expect(revisarClave(NUEVA, claves).vale).toBe(true)
    const otra = secreta('1'.repeat(24))
    const r = revisarClave(otra, claves)
    expect(r.vale).toBe(false)
    expect('porque' in r && r.porque).not.toContain(otra)
  })
  it('el 403 de «comparar» dice por qué, sin la clave', () => {
    expect(fuente).toContain("jsonResponse(403, { error: 'Solo llamada interna', porque: 'porque' in clave ? clave.porque : null })")
  })
})
