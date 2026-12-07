// tests/unit/modules/conta/d1piel/marco.test.tsx
//
// D3 · El marco con el aspecto nuevo, igual que la maqueta aprobada: las iniciales de la persona, el icono de cada ventana
// abierta, la etiqueta de estado en la barra de título y la escalera de las ventanas. Y, sobre todo: SIN el interruptor,
// la ventana y la lista de lo abierto pintan exactamente lo de hoy (ni la etiqueta, ni el icono, ni la escalera).

import { afterEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { enEscalera, estadoDeLaRecibida, iniciales, tipoDePestana } from '@/modules/conta/piel/marco'
import { cambiarAspecto } from '@/modules/conta/piel/useAspecto'
import { PastillaVentana } from '@/modules/conta/piel/PiezasMarco'
import { VentanaDeTrabajo } from '@/modules/conta/nucleo/ventanas/VentanaDeTrabajo'
import { useVentanaDeTrabajo } from '@/modules/conta/nucleo/ventanas/contexto'
import { PestanasTrabajo } from '@/modules/conta/nucleo/PestanasTrabajo'


describe('D3 · lo que se calcula', () => {
  it('las iniciales: la primera letra de las dos primeras palabras', () => {
    expect(iniciales('Julio Gª Colón')).toBe('JG')
    expect(iniciales('ana')).toBe('A')
    expect(iniciales('  ')).toBe('')
    expect(iniciales(null)).toBe('')
    expect(iniciales('Tú')).toBe('T')
  })
  it('el icono de cada ventana abierta, por su clave', () => {
    expect(tipoDePestana('inicio')).toBe('inicio')
    expect(tipoDePestana('ficha:recibida')).toBe('ficha')
    expect(tipoDePestana('ficha:asiento')).toBe('ficha')
    expect(tipoDePestana('mayor:62900003')).toBe('mayor')
    expect(tipoDePestana('boton:recibidas')).toBe('lista')
  })
  it('la etiqueta de la recibida', () => {
    expect(estadoDeLaRecibida({ aMano: false, cargada: true, modo: 'escribir', leida: true })).toEqual({ texto: 'Leída por Sumied · revisar', tono: 'leida' })
    expect(estadoDeLaRecibida({ aMano: true, cargada: false, modo: 'escribir', leida: false })).toEqual({ texto: 'Nueva · a mano', tono: 'mano' })
    expect(estadoDeLaRecibida({ aMano: false, cargada: true, modo: 'escribir', leida: false })?.texto).toBe('Por revisar')
    expect(estadoDeLaRecibida({ aMano: false, cargada: true, modo: 'contabilizada', leida: true })?.texto).toBe('Contabilizada')
    expect(estadoDeLaRecibida({ aMano: false, cargada: true, modo: 'descartada', leida: true })?.texto).toBe('Descartada')
    expect(estadoDeLaRecibida({ aMano: false, cargada: false, modo: 'escribir', leida: false })).toBeNull()
  })
  it('la escalera: la de la maqueta con dos ventanas; con una, ninguna', () => {
    expect(enEscalera(0, 2)).toEqual({ top: 12, left: 14, right: 46, bottom: 40 })
    expect(enEscalera(1, 2)).toEqual({ top: 40, left: 44, right: 16, bottom: 14 })
    expect(enEscalera(0, 1)).toBeNull()
    expect(enEscalera(-1, 2)).toBeNull()
    expect(enEscalera(2, 2)).toBeNull()
  })
})

function pinta(aspecto: 'hoy' | 'nuevo', x: ReactNode): string {
  cambiarAspecto(aspecto)
  return renderToStaticMarkup(<MemoryRouter>{x}</MemoryRouter>)
}
afterEach(() => cambiarAspecto('hoy'))

const nada = () => {}
/** Lo que una pantalla ve de su ventana: si puede decir su estado. */
function MiraLaVentana() { return <p>{typeof useVentanaDeTrabajo()?.ponerEstado}</p> }
const ventana = (escalon?: { n: number; de: number }) => (
  <VentanaDeTrabajo llave="e1|x" titulo="Introducción de facturas recibidas" activa visible z={2} guardada={null} maximizadaGuardada={undefined} cerrable
    escalon={escalon} alActivar={nada} alMover={nada} alMinimizar={nada} alMaximizar={nada} alCerrar={nada}>
    <MiraLaVentana />
  </VentanaDeTrabajo>
)
const fila = (
  <PestanasTrabajo pestanas={[{ id: 'boton:recibidas', nombre: 'Facturas recibidas', conCambios: false, cerrable: true }, { id: 'ficha:recibida', nombre: 'Recibida 418', conCambios: false, cerrable: true }]}
    activa="ficha:recibida" ir={nada} cerrar={nada} abrirOtra={nada} cuenta={null} abrirMayor={nada} />
)
const LEIDA = { texto: 'Leída por Sumied · revisar', tono: 'leida' } as const

describe('D3 · sin el interruptor, la ventana y la fila de lo abierto, como hoy', () => {
  it('la ventana: con escalón, igual que sin él; ni escalera ni piezas nuevas; la pantalla no puede poner estado', () => {
    const conEscalon = pinta('hoy', ventana({ n: 1, de: 2 }))
    expect(conEscalon).toBe(pinta('hoy', ventana()))
    expect(conEscalon).not.toMatch(/pl-|data-escalera|--pl-/)
    expect(conEscalon).toContain('<p>undefined</p>')
  })
  it('la etiqueta de estado no pinta nada', () => {
    expect(pinta('hoy', <PastillaVentana estado={LEIDA} />)).toBe('')
  })
  it('la fila de lo abierto, sin iconos', () => {
    expect(pinta('hoy', fila)).not.toContain('pl-pestana-icono')
  })
})

describe('D3 · con el aspecto nuevo', () => {
  it('la ventana deja a la pantalla decir su estado y va en su sitio de la escalera', () => {
    const html = pinta('nuevo', ventana({ n: 1, de: 2 }))
    expect(html).toContain('<p>function</p>')
    expect(html).toContain('data-escalera="si"')
    expect(html).toContain('--pl-escalera-izquierda:44px')
  })
  it('con una sola ventana, sin escalera', () => {
    expect(pinta('nuevo', ventana({ n: 0, de: 1 }))).not.toContain('data-escalera')
  })
  it('la etiqueta de estado, en pastilla y con su tono', () => {
    const html = pinta('nuevo', <PastillaVentana estado={LEIDA} />)
    expect(html).toContain('class="pl-ventana-estado" data-tono="leida"')
    expect(html).toContain('Leída por Sumied · revisar')
    expect(pinta('nuevo', <PastillaVentana estado={null} />)).toBe('')
  })
  it('cada ventana abierta, con su icono', () => {
    expect(pinta('nuevo', fila).match(/pl-pestana-icono/g)?.length).toBe(2)
  })
})
