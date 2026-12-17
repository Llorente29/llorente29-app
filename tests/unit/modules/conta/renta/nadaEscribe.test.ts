// Renta · P1 · «Nada escribe» (diseño de la primera pantalla, §6.1–6.3). Recorre src/modules/conta/renta/pantalla/ y falla si
// aparece una escritura, un `.rpc(` fuera de la lista blanca, una importación de facturación, cobros o `party`, o un aviso.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const RAIZ = 'src/modules/conta/renta/pantalla'
/** Las únicas funciones que la pantalla podrá llamar (P2 en adelante; solo `select`, `stable`). En P1 no llama ninguna. */
const LISTA_BLANCA = ['conta_renta_lista', 'conta_renta_ficha', 'conta_renta_ejercicios']

const ficheros = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n)
  return statSync(p).isDirectory() ? ficheros(p) : /\.(ts|tsx)$/.test(n) ? [p] : []
})
const leidos = () => ficheros(RAIZ).map((f) => ({ f, t: readFileSync(f, 'utf8') }))
/** Sin comentarios: los comentarios pueden nombrar lo prohibido para decir que no se hace. */
const sinComentarios = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

describe('Renta · nada escribe', () => {
  it('hay ficheros que mirar', () => { expect(leidos().length).toBeGreaterThanOrEqual(6) })
  it('ni insert, update, upsert ni delete', () => {
    for (const { f, t } of leidos()) expect(sinComentarios(t), f).not.toMatch(/\.(insert|update|upsert|delete)\s*\(/)
  })
  it('ningún .rpc( fuera de la lista blanca', () => {
    for (const { f, t } of leidos()) for (const m of sinComentarios(t).matchAll(/\.rpc\(\s*['"`]([^'"`]+)['"`]/g)) expect(LISTA_BLANCA, f).toContain(m[1])
  })
  it('sin base: en P1 la pantalla no importa el cliente de Supabase ni hace fetch', () => {
    for (const { f, t } of leidos()) {
      expect(sinComentarios(t), f).not.toMatch(/from ['"]@\/lib\/supabase['"]|\bfetch\s*\(|\.from\(\s*['"]/)
    }
  })
  it('nada cobra: no importa facturación, cobros ni party', () => {
    for (const { f, t } of leidos()) expect(sinComentarios(t), f).not.toMatch(/from ['"][^'"]*(factur|cobro|party)[^'"]*['"]/i)
  })
  it('nada avisa: ni correo, ni WhatsApp, ni push, ni Bitrix', () => {
    for (const { f, t } of leidos()) expect(sinComentarios(t), f).not.toMatch(/from ['"][^'"]*(avisos|whatsapp|correo|push|bitrix|canal)[^'"]*['"]|Notification\(|sendBeacon|navigator\.share/i)
  })
  it('ningún dato personal real: sin documento de identidad en los ejemplos (T11)', () => {
    const t = readFileSync(join(RAIZ, 'ejemplos.ts'), 'utf8')
    expect(t).not.toMatch(/\b\d{8}[A-Z]\b|\b[XYZ]\d{7}[A-Z]\b|\bES\d{2}\s?\d{4}/)
  })
  it('el motor no se toca: la pantalla solo lo importa', () => {
    for (const { f, t } of leidos()) expect(t, f).not.toMatch(/motor\/[a-z0-9]+['"]\s*;?\s*\n.*=\s/)
  })
})
