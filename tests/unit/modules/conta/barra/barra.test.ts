// tests/unit/modules/conta/barra/barra.test.ts
//
// Paso 2 de Sumied (20/12) · La capa común del sistema «El despacho que se hace solo» y la barra clara: apagada de fábrica
// (sin la fila, lo de hoy), por delante de la cinta y del núcleo cuando se enciende, cada sección lleva a una pantalla que
// existe, las fichas son las del lienzo aprobado y se leen con contraste.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CONTA, rutaConta } from '@/config/navegacion'
import { conBarra, cualPielBarra, INTERRUPTOR_BARRA } from '@/modules/conta/barra/interruptor'
import { SECCIONES_BARRA, seccionDeLaRuta } from '@/modules/conta/barra/mapaBarra'
import { textoFilaTrabajo } from '@/modules/conta/diseno/valores'

describe('Barra · el interruptor', () => {
  it('es por cuenta y se llama sumied_barra', () => expect(INTERRUPTOR_BARRA).toBe('sumied_barra'))
  it('apagado, sin saber o en el móvil: lo de hoy', () => {
    expect(conBarra({ encendido: false, movil: false })).toBe(false)
    expect(conBarra({ encendido: null, movil: false })).toBe(false)
    expect(conBarra({ encendido: true, movil: true })).toBe(false)
    expect(conBarra({ encendido: true, movil: false })).toBe(true)
  })
  it('comparar: ?piel=siempre solo vale con la barra encendida', () => {
    expect(cualPielBarra({ puede: false, pedida: 'siempre' })).toBe('hoy')
    expect(cualPielBarra({ puede: true, pedida: null })).toBe('barra')
    expect(cualPielBarra({ puede: true, pedida: 'siempre' })).toBe('comparando')
  })
  it('MarcoSegun: la barra va detrás de la pestaña y por delante de la cinta y del núcleo', () => {
    const txt = readFileSync('src/modules/conta/nucleo/MarcoSegun.tsx', 'utf8')
    const enPestana = txt.indexOf('if (enPestana) return')
    const barra = txt.indexOf("if (barra === 'barra') return <MarcoBarra>{children}</MarcoBarra>")
    expect(enPestana).toBeGreaterThan(0)
    expect(barra).toBeGreaterThan(enPestana)
    expect(barra).toBeLessThan(txt.indexOf("if (piel === 'cinta')"))
    expect(txt).toContain('<VolverALaBarra />')
  })
  it('la raíz de la barra lleva .cx-colores: fuera de .cx, sin ella no hay espacios ni línea (Julio, 20/12)', () => {
    expect(readFileSync('src/modules/conta/barra/MarcoBarra.tsx', 'utf8')).toContain('className="cx-colores s-despacho sb"')
  })
})

describe('Barra · las secciones', () => {
  const txt = readFileSync('src/modules/conta/module.tsx', 'utf8')
  const literales = new Set([...txt.matchAll(/path: '([^']*)'/g)].map((m) => m[1]))
  const claves = new Set([...txt.matchAll(/path: CONTA\.rutas\.([A-Za-z0-9]+)/g)].map((m) => m[1]))
  const deRutas = new Set(Object.entries(CONTA.rutas).filter(([k]) => claves.has(k)).map(([, v]) => v))

  it('las del lienzo, en su orden', () => {
    expect(SECCIONES_BARRA.map((s) => s.nombre)).toEqual(['Hoy', 'Bandeja', 'Clientes', 'Campañas', 'Crecimiento', 'Panel', 'Despacho'])
  })
  it('cada sección con ruta lleva a un path de module.tsx', () => {
    const rotas = SECCIONES_BARRA.filter((s) => s.ruta !== null && !literales.has(s.ruta) && !deRutas.has(s.ruta))
    expect(rotas.map((s) => `${s.id} → ${s.ruta}`)).toEqual([])
  })
  it('Hoy es el Inicio', () => expect(SECCIONES_BARRA[0].ruta).toBe(CONTA.rutas.inicio))
  it('la activa: la exacta y, si no, la del comienzo más largo', () => {
    expect(seccionDeLaRuta(rutaConta(CONTA.rutas.inicio), rutaConta)).toBe('hoy')
    expect(seccionDeLaRuta(rutaConta(CONTA.rutas.queEsperas), rutaConta)).toBe('bandeja')
    expect(seccionDeLaRuta(rutaConta(CONTA.rutas.tarifasGestoria), rutaConta)).toBe('despacho')
    expect(seccionDeLaRuta(rutaConta('crm/clientes'), rutaConta)).toBe('crecimiento')
    expect(seccionDeLaRuta(rutaConta(CONTA.rutas.libroDiario), rutaConta)).toBe(null)
  })
})

describe('Sistema · las fichas', () => {
  const css = readFileSync('src/modules/conta/diseno/tokens.css', 'utf8')
  const bloque = (selector: string) => {
    const i = css.indexOf(selector)
    expect(i, selector).toBeGreaterThan(0)
    return css.slice(i, css.indexOf('}', i))
  }
  const valor = (b: string, v: string) => new RegExp(`${v}:\\s*(#[0-9A-Fa-f]{6})`).exec(b)?.[1]?.toUpperCase()
  const claro = bloque('.s-despacho, .s-despacho .cx,')
  const oscuro = bloque(".s-despacho[data-tema='oscuro'], ")

  it('claro: las del lienzo', () => {
    expect([valor(claro, '--s-fondo'), valor(claro, '--s-superficie'), valor(claro, '--s-suave'), valor(claro, '--s-borde-decorativo'),
      valor(claro, '--s-tinta'), valor(claro, '--s-apoyo'), valor(claro, '--s-accion'), valor(claro, '--s-accion-suave'),
      valor(claro, '--s-ok'), valor(claro, '--s-duda'), valor(claro, '--s-falta'), valor(claro, '--s-oscuro')])
      .toEqual(['#F6F5F2', '#FFFFFF', '#F1EFEA', '#E3E1DB', '#17191F', '#5B616D', '#2450C8', '#EAF0FD', '#17744A', '#8A5000', '#B42318', '#121A2E'])
  })
  it('oscuro: las del lienzo', () => {
    expect([valor(oscuro, '--s-fondo'), valor(oscuro, '--s-superficie'), valor(oscuro, '--s-tinta'), valor(oscuro, '--s-accion'), valor(oscuro, '--s-ok'), valor(oscuro, '--s-falta')])
      .toEqual(['#0F1218', '#171B23', '#E9EBEF', '#8AACFF', '#62C897', '#F28B80'])
  })

  const lum = (h: string) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  const contraste = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
  for (const [nombre, b] of [['claro', claro], ['oscuro', oscuro]] as const) {
    it(`${nombre}: texto ≥ 4,5:1, controles ≥ 3:1`, () => {
      const v = (k: string) => valor(b, k) as string
      expect(contraste(v('--s-tinta'), v('--s-fondo'))).toBeGreaterThanOrEqual(4.5)
      expect(contraste(v('--s-apoyo'), v('--s-fondo'))).toBeGreaterThanOrEqual(4.5)
      expect(contraste(v('--s-sobre-accion'), v('--s-accion'))).toBeGreaterThanOrEqual(4.5)
      for (const [t, f] of [['--s-ok', '--s-ok-fondo'], ['--s-duda', '--s-duda-fondo'], ['--s-falta', '--s-falta-fondo']]) expect(contraste(v(t), v(f)), t).toBeGreaterThanOrEqual(4.5)
      expect(contraste(v('--s-borde-control'), v('--s-superficie'))).toBeGreaterThanOrEqual(3)
    })
  }
  it('la fila de trabajo dice cuántas aprueba', () => {
    expect(textoFilaTrabajo(12)).toEqual({ unaAUna: 'Una a una', aprobar: 'Aprobar 12' })
    expect(textoFilaTrabajo(1)).toEqual({ unaAUna: 'Revisar', aprobar: 'Aprobar' })
  })
})

// 21/12 · Las dos plantillas vivas: con las dos en la cuenta, la persona elige; sin elegir, la barra (como antes).
describe('plantilla (barra o cinta)', () => {
  it('sin la barra en la cuenta, nunca gana la barra', async () => {
    const { ganaLaBarra } = await import('@/modules/conta/barra/plantilla')
    expect(ganaLaBarra({ barra: false, cinta: true, elegida: 'barra' })).toBe(false)
  })
  it('con las dos y sin elegir, la barra (nadie ve un cambio sin pedirlo)', async () => {
    const { ganaLaBarra } = await import('@/modules/conta/barra/plantilla')
    expect(ganaLaBarra({ barra: true, cinta: true, elegida: null })).toBe(true)
  })
  it('con las dos y la cinta elegida, la cinta', async () => {
    const { ganaLaBarra } = await import('@/modules/conta/barra/plantilla')
    expect(ganaLaBarra({ barra: true, cinta: true, elegida: 'cinta' })).toBe(false)
  })
  it('elegir la cinta sin tenerla en la cuenta no aparta la barra', async () => {
    const { ganaLaBarra } = await import('@/modules/conta/barra/plantilla')
    expect(ganaLaBarra({ barra: true, cinta: false, elegida: 'cinta' })).toBe(true)
  })
  it('lo guardado que no se entiende no cuenta', async () => {
    const { plantillaGuardada } = await import('@/modules/conta/barra/plantilla')
    expect(plantillaGuardada('cinta')).toBe('cinta')
    expect(plantillaGuardada('otra')).toBeNull()
    expect(plantillaGuardada(null)).toBeNull()
  })
})
