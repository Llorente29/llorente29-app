// tests/unit/modules/conta/cinta360/cinta360.test.ts
//
// Paso 2 de Sumied (20/12) · La piel de la cinta: apagada de fábrica (sin la fila, lo de hoy), cada botón de la cinta lleva
// a una pantalla que existe en module.tsx (o a ninguna, apagado), los recientes no se repiten ni crecen sin fin, y el
// Inicio no se inventa nada.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CONTA } from '@/config/navegacion'
import { conCinta, cualPiel, INTERRUPTOR_CINTA } from '@/modules/conta/cinta360/interruptor'
import { MODULOS_CINTA, moduloCinta, sinConsulta, todosLosBotones } from '@/modules/conta/cinta360/mapaCinta'
import { apuntar, leerGuardados, MAX_RECIENTES } from '@/modules/conta/cinta360/recientes'
import { cifraEmpresas, cifraPorMirar, cifraVencimientos, lineasDeHecho, unir } from '@/modules/conta/cinta360/inicioCinta'
import type { AvisoImpuesto } from '@/modules/conta/lib/plazosImpuestos'

describe('Cinta · el interruptor', () => {
  it('es por cuenta y se llama sumied_cinta', () => expect(INTERRUPTOR_CINTA).toBe('sumied_cinta'))
  it('apagado, sin saber o en el móvil: lo de hoy', () => {
    expect(conCinta({ encendido: false, movil: false })).toBe(false)
    expect(conCinta({ encendido: null, movil: false })).toBe(false)
    expect(conCinta({ encendido: true, movil: true })).toBe(false)
  })
  it('encendido en el ordenador: la cinta', () => expect(conCinta({ encendido: true, movil: false })).toBe(true))
  it('comparar: ?piel=siempre solo vale con la cinta encendida', () => {
    expect(cualPiel({ puede: false, pedida: 'siempre' })).toBe('hoy')
    expect(cualPiel({ puede: true, pedida: null })).toBe('cinta')
    expect(cualPiel({ puede: true, pedida: 'siempre' })).toBe('comparando')
    expect(cualPiel({ puede: true, pedida: 'otra' })).toBe('cinta')
  })
  it('module.tsx: con la cinta, el Inicio es Hoy y el resumen va aparte; lo de hoy sigue siendo el Inicio de siempre', () => {
    const txt = readFileSync('src/modules/conta/module.tsx', 'utf8')
    expect(txt).toContain("enMarco(<SegunCinta hoy={<InicioPage />} cinta={<HoyDespacho />} barra={<HoyDespacho />} />, '¿Cuánto llevo gastado en luz?')")
    expect(txt).toContain('cinta={<InicioCinta />}')
    // Y, desde el 26/12, Ajustes › Color del programa: solo donde el color se nota.
    expect(txt).toContain('cinta={<ColorPage />}')
    expect(txt.match(/<SegunCinta /g)).toHaveLength(3)
  })

  it('MarcoSegun: con la cinta, todas las pantallas en su marco, antes que el núcleo; comparando, el de siempre con el botón', () => {
    const txt = readFileSync('src/modules/conta/nucleo/MarcoSegun.tsx', 'utf8')
    const enPestana = txt.indexOf('if (enPestana) return')
    const cinta = txt.indexOf("if (piel === 'cinta') return <MarcoCinta>{children}</MarcoCinta>")
    expect(enPestana).toBeGreaterThan(0)
    expect(cinta).toBeGreaterThan(enPestana)
    expect(cinta).toBeLessThan(txt.indexOf("cualMarco({ encendido, movil }) === 'nucleo'"))
    expect(txt).toContain("{barra === 'comparando' ? <VolverALaBarra /> : piel === 'comparando' && <VolverALaCinta />}")
  })
})

describe('Cinta · el mapa', () => {
  const txt = readFileSync('src/modules/conta/module.tsx', 'utf8')
  const literales = new Set([...txt.matchAll(/path: '([^']*)'/g)].map((m) => m[1]))
  const claves = new Set([...txt.matchAll(/path: CONTA\.rutas\.([A-Za-z0-9]+)/g)].map((m) => m[1]))
  const deRutas = new Set(Object.entries(CONTA.rutas).filter(([k]) => claves.has(k)).map(([, v]) => v))

  // Las que llevan parámetros (`libros/:area/:accion`): el botón pone los suyos.
  const conParametros = [...deRutas].filter((r) => r.includes('/:')).map((r) => new RegExp(`^${r.replace(/:\w+/g, '[^/]+')}$`))

  it('cada botón con ruta lleva a un path de module.tsx', () => {
    const existe = (ruta: string) => literales.has(ruta) || deRutas.has(ruta) || conParametros.some((r) => r.test(ruta))
    const rotos = todosLosBotones().filter(({ boton }) => boton.ruta !== null && !existe(sinConsulta(boton.ruta)))
    expect(rotos.map(({ modulo, boton }) => `${modulo.id} › ${boton.id} → ${boton.ruta}`)).toEqual([])
  })
  it('ids sin repetir dentro de cada módulo, y cada grupo con algún botón', () => {
    for (const m of MODULOS_CINTA) {
      const ids = m.grupos.flatMap((g) => [...g.botones, ...(g.mas ?? [])].map((x) => x.id))
      expect(new Set(ids).size, m.id).toBe(ids.length)
      for (const g of m.grupos) expect(g.botones.length, `${m.id} › ${g.titulo}`).toBeGreaterThan(0)
    }
  })
  it('el primer botón de Inicio es el propio Inicio', () => expect(MODULOS_CINTA[0].grupos[0].botones[0].ruta).toBe(CONTA.rutas.inicio))
  it('un módulo que no existe cae en Inicio', () => expect(moduloCinta('no-existe').id).toBe('inicio'))
})

describe('Cinta · recientes', () => {
  it('lo último delante, sin repetir, como mucho cuatro', () => {
    let l = apuntar([], { ruta: 'a', nombre: 'A' })
    for (const x of ['b', 'c', 'd', 'e']) l = apuntar(l, { ruta: x, nombre: x })
    l = apuntar(l, { ruta: 'c', nombre: 'C' })
    expect(l.map((x) => x.ruta)).toEqual(['c', 'e', 'd', 'b'])
    expect(l).toHaveLength(MAX_RECIENTES)
  })
  it('lo guardado que no se entiende no rompe nada', () => {
    expect(leerGuardados(null)).toEqual([])
    expect(leerGuardados('{roto')).toEqual([])
    expect(leerGuardados('[{"ruta":1},{"ruta":"x","nombre":"X"}]')).toEqual([{ ruta: 'x', nombre: 'X' }])
  })
})

describe('Cinta · el Inicio', () => {
  const aviso = (modelo: string): AvisoImpuesto => ({ modelo, que: 'q', desde: '2027-01-01', hasta: '2027-01-20', domiciliado: '2027-01-15' })
  it('empresas: las inactivas, aparte', () => {
    expect(cifraEmpresas(3, 0, '/r')).toMatchObject({ valor: '3', pie: 'todas activas' })
    expect(cifraEmpresas(3, 1, '/r').pie).toBe('y 1 inactiva')
  })
  it('vencimientos: dice qué modelos y de qué empresa', () => {
    expect(cifraVencimientos([aviso('111'), aviso('115'), aviso('130')], 'Talleres Ficticio', '/r'))
      .toMatchObject({ valor: '3', pie: 'modelos 111, 115 y 130 de Talleres Ficticio' })
    expect(cifraVencimientos([], 'Talleres Ficticio', '/r').pie).toBe('nada de Talleres Ficticio')
  })
  it('por mirar: en rojo solo si hay algo por aclarar', () => {
    expect(cifraPorMirar({ paraMirar: 4, porAclarar: 0 }, '/r').tono).toBe('normal')
    expect(cifraPorMirar({ paraMirar: 4, porAclarar: 2 }, '/r')).toMatchObject({ tono: 'rojo', pie: 'y 2 por aclarar' })
  })
  it('esta noche: solo lo que ha pasado; sin saber, no sale', () => {
    expect(lineasDeHecho({ asientosSolos: 0, asientosParaRevisar: 0, datosDeLaEmpresa: 0, pasadasSolas: null })).toEqual([])
    expect(lineasDeHecho({ asientosSolos: 63, asientosParaRevisar: 1, datosDeLaEmpresa: 0, pasadasSolas: null }))
      .toEqual(['He contabilizado 63 asientos yo solo.', 'He dejado 1 asiento para que los revises.'])
  })
  it('unir', () => { expect(unir(['111'])).toBe('111'); expect(unir(['111', '303'])).toBe('111 y 303') })
})

describe('Cinta · el probador de colores', async () => {
  const { gamaGuardada, gamaLibre, GAMAS } = await import('@/modules/conta/cinta360/colores')
  it('una gama de la lista, un color libre o nada', () => {
    expect(gamaGuardada('petroleo')?.marca).toBe(GAMAS.find((g) => g.id === 'petroleo')?.marca)
    expect(gamaGuardada('#1A2B3C')?.marca).toBe('#1A2B3C')
    expect(gamaGuardada('rojo-fuego')).toBeNull()
    expect(gamaGuardada(null)).toBeNull()
    expect(gamaLibre('#12')).toBeNull()
  })
})
