// tests/unit/modules/conta/f25/analiticaSabida.test.tsx
//
// F25 · La analítica no se inventa: useAnalitica dice si ya se sabe. Mientras el marco no la sabe, `sabida` es
// false (la ficha recibida espera en vez de pintar Local/Marca «por si acaso»); sabida, los ejes de la empresa;
// fuera del marco, o con el marco de antes (que no lo dice), como siempre.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MarcoContexto, useAnalitica, type Marco } from '@/modules/conta/marco/nuevo/contexto'

function leer(marco: Partial<Marco> | null): ReturnType<typeof useAnalitica> {
  let visto: ReturnType<typeof useAnalitica> | null = null
  const Mira = () => { visto = useAnalitica(); return null }
  renderToStaticMarkup(marco ? <MarcoContexto.Provider value={marco as Marco}><Mira /></MarcoContexto.Provider> : <Mira />)
  return visto!
}

describe('useAnalitica · si ya se sabe', () => {
  it('mientras el marco no la sabe, no está sabida', () => {
    expect(leer({ analitica: null, analiticaSabida: false }).sabida).toBe(false)
  })
  it('sabida y apagada: ni Local ni Marca', () => {
    expect(leer({ analitica: { local: null, marca: null, plataforma: null }, analiticaSabida: true }))
      .toEqual({ local: null, marca: null, plataforma: null, sabida: true })
  })
  it('sabida con Local encendido: solo Local, con su nombre', () => {
    const a = leer({ analitica: { local: { nombre: 'Tienda', plural: 'Tiendas' }, marca: null, plataforma: null }, analiticaSabida: true })
    expect([a.local?.nombre, a.marca, a.sabida]).toEqual(['Tienda', null, true])
  })
  it('fuera del marco, y con el marco que no lo dice, como antes: sabida', () => {
    expect(leer(null).sabida).toBe(true)
    expect(leer({ analitica: null }).sabida).toBe(true)
  })
})
