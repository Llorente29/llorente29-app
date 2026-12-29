// tests/unit/modules/conta/crm/avisosSw.test.ts
//
// El push de public/sw.js: en WebKit (iPhone, iPad, Safari) se enseña siempre, porque tres push sin notificación quitan la
// suscripción; en los demás, no se enseña si Sumied está abierto y a la vista.
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
const SAFARI_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0'

async function empujar(userAgent: string, aLaVista: boolean) {
  const oyentes: Record<string, (e: unknown) => void> = {}
  const showNotification = vi.fn(async () => undefined)
  const self = {
    navigator: { userAgent },
    location: { origin: 'https://app.sumied.com' },
    addEventListener: (tipo: string, f: (e: unknown) => void) => { oyentes[tipo] = f },
    clients: { matchAll: async () => [{ visibilityState: aLaVista ? 'visible' : 'hidden', focused: aLaVista }] },
    registration: { showNotification },
  }
  new Function('self', readFileSync('public/sw.js', 'utf8'))(self)
  let espera: Promise<unknown> = Promise.resolve()
  oyentes.push({ data: { json: () => ({ titulo: 'Sumied · Chat', cuerpo: 'Hola' }) }, waitUntil: (p: Promise<unknown>) => { espera = p } })
  await espera
  return showNotification.mock.calls.length
}

describe('sw.js · avisos en el móvil', () => {
  it.each([['iPhone', IPHONE], ['Safari de Mac', SAFARI_MAC]])('%s: se enseña también con Sumied a la vista', async (_n, ua) => {
    expect(await empujar(ua, true)).toBe(1)
    expect(await empujar(ua, false)).toBe(1)
  })
  it.each([['Chrome de Android', ANDROID], ['Firefox', FIREFOX]])('%s: solo si Sumied no está a la vista', async (_n, ua) => {
    expect(await empujar(ua, true)).toBe(0)
    expect(await empujar(ua, false)).toBe(1)
  })
})
