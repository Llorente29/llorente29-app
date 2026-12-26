// tests/unit/modules/conta/barraPartida/barra.test.tsx
//
// 26/12 · La barra partida: dónde se parte, qué lleva cada lado, que «Descartar» no está con la acción principal, y que
// sin ella (el aspecto anterior) la barra de la ventana queda como estaba.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { dondeSeParte } from '@/modules/conta/nucleo/piezas/logica'
import { Ventana } from '@/modules/conta/nucleo/piezas/Ventana'
import { BarraDocumento, EnLaBarra } from '@/modules/conta/piel/barraPartida/BarraPartida'
import { PestanaContexto, type PestanaDeTrabajo } from '@/modules/conta/diseno/plantillas/pestana'
import { _reiniciarParaPruebas } from '@/modules/conta/piel/useAspecto'

const nada = () => {}
const pestana: PestanaDeTrabajo = { id: 'p', activa: true, ponerNombre: nada, ponerCambios: nada, esDeEstaPestana: () => true }
const ventana = (aspecto: 'hoy' | 'nuevo') => {
  _reiniciarParaPruebas(aspecto)
  return renderToStaticMarkup(<MemoryRouter><PestanaContexto.Provider value={pestana}><Ventana id="x" titulo="Prueba" pestanas={[]} alCerrar={nada}><p>dentro</p></Ventana></PestanaContexto.Provider></MemoryRouter>)
}

describe('dónde se parte la barra', () => {
  const barra = { izquierda: 0, derecha: 1366 }
  it('donde empieza el documento', () => expect(dondeSeParte(barra, 914)).toBe(452))
  it('con el documento debajo o la ficha plegada, no se parte', () => {
    expect(dondeSeParte(barra, 0)).toBeNull()
    expect(dondeSeParte(barra, 40)).toBeNull()
  })
  it('con el documento plegado o fuera, no se parte', () => expect(dondeSeParte(barra, 1366)).toBeNull())
  it('cuenta desde donde empieza la ventana, no la pantalla', () => expect(dondeSeParte({ izquierda: 300, derecha: 1300 }, 450)).toBeNull())
})

describe('la ventana', () => {
  it('con la piel nueva, la barra tiene sus huecos', () => {
    const h = ventana('nuevo')
    expect(h).toContain('pl-bp')
    expect(h).toContain('pl-bp-accion')
    expect(h).toContain('pl-bp-der')
  })
  it('con el aspecto anterior, la barra de siempre', () => expect(ventana('hoy')).not.toContain('pl-bp'))
})

describe('lo del documento', () => {
  const html = renderToStaticMarkup(<BarraDocumento pestanas={[{ id: 'doc', nombre: 'Documento' }, { id: 'mayor', nombre: 'Mayor de la cuenta', corto: 'Mayor' }]} ver="doc"
    zoom={{ valor: 100, menos: null, mas: nada }} completa={nada} menu={[{ texto: 'Cambiar el documento', hacer: nada }]} />)
  it('a la vista, las pestañas, la lupa y «Pantalla completa»', () => {
    for (const x of ['Documento', 'Mayor de la cuenta', 'Reducir', '100 %', 'Ampliar', 'Pantalla completa']) expect(html).toContain(x)
  })
  it('«Cambiar el documento», en los tres puntos y no a la vista', () => {
    expect(html).toContain('Más del documento')
    expect(html).not.toContain('Cambiar el documento')
  })
  it('fuera de una ventana, la acción se queda donde se escribe', () => {
    expect(renderToStaticMarkup(<EnLaBarra hueco="accion"><b>Contabilizar</b></EnLaBarra>)).toBe('<b>Contabilizar</b>')
    expect(renderToStaticMarkup(<EnLaBarra hueco="accion" soloEnBarra><b>Contabilizar</b></EnLaBarra>)).toBe('')
  })
})

describe('cada pantalla con su acción arriba, y lo que destruye fuera de ella', () => {
  const leer = (f: string) => readFileSync(resolve(__dirname, '../../../../../src/modules/conta', f), 'utf8')
  const enLaAccion = (f: string) => [...leer(f).matchAll(/<EnLaBarra hueco="accion"[^>]*>([\s\S]*?)<\/EnLaBarra>/g)].map((m) => m[1]).join('\n')
  it.each(['piel/recibidas/FichaPiel.tsx', 'nucleo/emitida/FichaEmitida.tsx', 'nucleo/emitida/ModificarEmitida.tsx', 'nucleo/asiento/AsientoGeneral.tsx',
    'nucleo/tesoreria/PantallaTesoreria.tsx', 'nucleo/conciliar/PantallaConciliar.tsx', 'nucleo/terceros/FichaTercero.tsx'])('%s', (f) => {
    const accion = enLaAccion(f)
    expect(accion).not.toBe('')
    expect(accion).not.toMatch(/Descartar|Borrar el borrador|>Anular/)
  })
})
