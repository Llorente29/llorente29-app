// tests/unit/modules/conta/e7a/seleccionMilEmpresas.test.tsx
//
// E7a2 (08/12) · Un despacho con 1.000 empresas (Julio: «si hay 1000 clientes no sé cómo se va a poder ver»). Con 1.000
// filas inventadas se mide:
//   1. Buscar por código, nombre o NIF, tecla a tecla, es instantáneo (cada tecla, muy por debajo de un fotograma).
//   2. La rejilla pinta solo lo que se ve (y un hueco del alto del resto), no 1.000 filas; con pocas, todas, como siempre.
//   3. Las cuentas del tramo visible, el hueco y traer la marcada a la vista.
// Lo que se mide se escribe en la salida (console.info), para el PR.

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  FILTROS_DE_FABRICA, UMBRAL_VIRTUAL, contador, enFila, grupos, piezasDe, posiciones, rodarPara, tramo, type EmpresaLista,
} from '@/modules/conta/seleccion/modelo'
import { Rejilla } from '@/modules/conta/seleccion/piezas'

const PALABRAS = ['PANADERÍA', 'ASADOR', 'EVENTOS', 'ACADEMIA', 'TALLERES', 'REFORMAS', 'CLÍNICA', 'ÓPTICA', 'TRANSPORTES', 'FRUTAS']
const PUEBLOS = ['MADRID', 'GETAFE', 'MÓSTOLES', 'ALCORCÓN', 'TOLEDO', 'ÁVILA']
const mil: EmpresaLista[] = Array.from({ length: 1000 }, (_, k) => ({
  registro: `r${k}`, codigo: String(1001 + k), origen: 'erp10', empresa: k % 3 === 0 ? `e${k}` : null, cuenta: 'desp', cuentaNombre: 'Despacho de Prueba',
  nombre: `${PALABRAS[k % PALABRAS.length]} DE PRUEBA ${k} SL`, comercial: k % 4 === 0 ? `Comercial de Prueba ${k}` : null,
  nif: `B${String(k).padStart(8, '0')}`, poblacion: PUEBLOS[k % PUEBLOS.length], provincia: 'MADRID', activa: k % 17 !== 0,
  puedeAbrir: k % 3 === 0, contabilidadDesde: null, ejercicioAbierto: null, responsable: null, responsableNombre: null,
  fijada: k < 3, abiertaEn: k >= 3 && k < 7 ? `2026-12-08T0${k}:00:00Z` : null, ultimaEn: null, ultimaQuien: null, erp10: null, faltaEnErp10: null,
}))

const dec = (x: number, d: number) => String(Math.round(x * 10 ** d) / 10 ** d)
const ms = (f: () => void, veces = 1) => { const t = performance.now(); for (let k = 0; k < veces; k++) f(); return (performance.now() - t) / veces }

describe('E7a2 · 1.000 empresas', () => {
  it('buscar tecla a tecla (código, nombre con o sin acentos, NIF) es instantáneo', () => {
    // Lo que escribe alguien que busca «clinica 4», «1500» o un NIF, letra a letra (la primera pasada calienta).
    const escritos = ['clinica 4', '1500', 'b00000123', 'optica de prueba 7', 'comercial de prueba 8']
      .flatMap((q) => Array.from({ length: q.length }, (_, k) => q.slice(0, k + 1)))
    grupos(mil, 'x', FILTROS_DE_FABRICA, true)
    const porTecla = ms(() => { for (const q of escritos) grupos(mil, q, FILTROS_DE_FABRICA, true) }) / escritos.length
    const sinBuscar = ms(() => grupos(mil, '', FILTROS_DE_FABRICA, true), 20)
    console.info(`[E7a2 · 1.000 empresas] buscar: ${dec(porTecla, 2)} ms por tecla (${escritos.length} teclas); la lista sin buscar: ${dec(sinBuscar, 2)} ms`)
    expect(porTecla).toBeLessThan(16)
    expect(sinBuscar).toBeLessThan(16)
    // Y encuentra lo que tiene que encontrar.
    const clinicas = grupos(mil, 'clinica de prueba 6', FILTROS_DE_FABRICA, true)[0].filas
    expect(clinicas.length).toBeGreaterThan(0)
    expect(clinicas.every((e) => e.nombre.startsWith('CLÍNICA DE PRUEBA 6'))).toBe(true)
    expect(grupos(mil, '1500', FILTROS_DE_FABRICA, true)[0].filas.map((e) => e.codigo)).toEqual(['1500'])
    expect(grupos(mil, 'B 0000 0123', FILTROS_DE_FABRICA, true)[0].filas.map((e) => e.codigo)).toEqual(['1124'])
    const gs = grupos(mil, '', FILTROS_DE_FABRICA, true)
    expect(contador(mil, gs, '', FILTROS_DE_FABRICA)).toEqual({ n: 941, texto: 'empresas activas' })
  })

  it('la rejilla pinta solo lo que se ve: no 1.000 filas', () => {
    const gs = grupos(mil, '', FILTROS_DE_FABRICA, true)
    expect(piezasDe(gs).length).toBeGreaterThan(UMBRAL_VIRTUAL)
    let html = ''
    const t = ms(() => { html = renderToStaticMarkup(<Rejilla grupos={gs} marcada={3} busca="" abiertaId={null} alMarcar={() => {}} alAbrir={() => {}} vacia="—" />) })
    const pintadas = (html.match(/data-fila="/g) ?? []).length
    console.info(`[E7a2 · 1.000 empresas] la rejilla pinta ${pintadas} de ${enFila(gs).length} filas, en ${dec(t, 1)} ms`)
    expect(html).toContain('data-virtual="si"')
    expect(html).toContain(`aria-rowcount="${enFila(gs).length}"`)
    expect(pintadas).toBeLessThan(70)
    expect(html).toContain('e7-hueco')
    // Con pocas, todas, sin hueco (como siempre).
    const pocas = grupos(mil.slice(0, 40), '', FILTROS_DE_FABRICA, true)
    const html2 = renderToStaticMarkup(<Rejilla grupos={pocas} marcada={0} busca="" abiertaId={null} alMarcar={() => {}} alAbrir={() => {}} vacia="—" />)
    expect((html2.match(/data-fila="/g) ?? []).length).toBe(enFila(pocas).length)
    expect(html2).not.toContain('e7-hueco')
  })

  it('el tramo visible, el hueco y traer la marcada a la vista', () => {
    const { desde, total } = posiciones(Array.from({ length: 1000 }, () => 24))
    expect(total).toBe(24_000)
    expect(tramo(desde, total, 0, 480, 0)).toEqual([0, 21])
    expect(tramo(desde, total, 12_000, 480, 5)).toEqual([495, 526])
    expect(tramo(desde, total, 99_999, 480, 0)).toEqual([999, 1000])
    expect(tramo([], 0, 0, 480)).toEqual([0, 0])
    // La 600 está más abajo de lo que se ve: se rueda hasta que asome por abajo; la 10, arriba; la que se ve, nada.
    expect(rodarPara(600 * 24, 24, 0, 480)).toBe(600 * 24 + 24 - 480)
    expect(rodarPara(10 * 24, 24, 5000, 480)).toBe(240)
    expect(rodarPara(5000, 24, 4900, 480)).toBeNull()
  })
})
