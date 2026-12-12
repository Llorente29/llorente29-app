import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { MARCAS } from '../../../../../supabase/functions/_shared/marcas'
import { indexDeMarca } from '../../../../../build/indexDeMarca'
import { abiertaComoAplicacion, esSafari, estadoInstalar } from '../../../../../src/modules/conta/nucleo/aplicacion'

const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const EDGE = CHROME + ' Edg/131.0.0.0'

describe('Sumied instalable · el manifiesto va por dominio', () => {
  const html = readFileSync('index.html', 'utf8')
  it('app.sumied.com sirve el index de Sumied con el manifiesto de Sumied; Folvy sigue con el suyo', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.json" />')
    const h = indexDeMarca(html, MARCAS.sumied, 'https://app.sumied.com')
    expect(h).toContain('<link rel="manifest" href="/marcas/sumied/manifest.json" />')
    expect(h).not.toContain('href="/manifest.json"')
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as { rewrites: { source: string; has?: { type: string; value: string }[]; destination: string }[] }
    const r = vercel.rewrites.find((x) => x.has?.some((c) => c.type === 'host' && c.value === 'app.sumied.com') && x.source === '/(.*)')
    expect(r?.destination).toBe('/marcas/sumied/index.html')
  })
  it('el manifiesto de Sumied: su nombre, arranca en Contabilidad, su ventana sin barra y sus iconos PNG', () => {
    const m = JSON.parse(readFileSync('public/marcas/sumied/manifest.json', 'utf8'))
    expect(m).toMatchObject({ name: 'Sumied', short_name: 'Sumied', start_url: '/conta/inicio', display: 'standalone' })
    expect(m.display_override).toEqual(['window-controls-overlay', 'standalone'])
    const png = m.icons.filter((i: { type: string }) => i.type === 'image/png')
    expect(png.map((i: { sizes: string; purpose: string }) => `${i.sizes}/${i.purpose}`)).toEqual(['192x192/any', '512x512/any', '512x512/maskable'])
    for (const i of m.icons) expect(() => readFileSync(`public${i.src}`)).not.toThrow()
  })
  it('el de Folvy no cambia', () => {
    const f = JSON.parse(readFileSync('public/manifest.json', 'utf8'))
    expect(f.name).toBe('Folvy')
    expect(f.start_url).toBe('/')
  })
})

describe('Sumied instalable · qué ofrece el menú', () => {
  it('instalada, se puede instalar, Safari o nada', () => {
    expect(estadoInstalar({ instalada: true, hayAviso: true, ua: CHROME })).toBe('instalada')
    expect(estadoInstalar({ instalada: false, hayAviso: true, ua: EDGE })).toBe('instalable')
    expect(estadoInstalar({ instalada: false, hayAviso: false, ua: SAFARI })).toBe('safari')
    expect(estadoInstalar({ instalada: false, hayAviso: false, ua: CHROME })).toBe('no')
  })
  it('Safari no es Chrome ni Edge', () => {
    expect(esSafari(SAFARI)).toBe(true)
    expect(esSafari(CHROME)).toBe(false)
    expect(esSafari(EDGE)).toBe(false)
  })
  it('abierta en su ventana (standalone o con la barra de título)', () => {
    const w = (q: string) => ({ matchMedia: (x: string) => ({ matches: x === q }) as MediaQueryList })
    expect(abiertaComoAplicacion(w('(display-mode: standalone)'))).toBe(true)
    expect(abiertaComoAplicacion(w('(display-mode: window-controls-overlay)'))).toBe(true)
    expect(abiertaComoAplicacion(w('(display-mode: browser)'))).toBe(false)
  })
})
