// tests/conta/x14m/darlo.test.ts — X14m · «Darlo por bueno» en segundo plano (src/modules/conta/lib/traer/darlo.ts): lo que
// dice la pantalla en cola, en marcha (con cuántos lleva) y si falla, y que mientras va no se puede volver a pulsar. Las
// respuestas son las de conta_traer_dar_avance (la prueba de staging de la 20261129T2215 las comprueba en la base).

import { describe, expect, it } from 'vitest'
import { SIGUE_EN_PRUEBA, botonDarlo, cajaDarlo, darloEnMarcha, type AvanceDarlo } from '@/modules/conta/lib/traer/darlo'

describe('X14m · «Darlo por bueno» en segundo plano', () => {
  it('en cola: dice cuántos asientos y que empieza en unos segundos; el botón, apagado y diciéndolo', () => {
    const a: AvanceDarlo = { estado: 'en_cola', de: 8260, hechos: 0 }
    expect(darloEnMarcha(a)).toBe(true)
    expect(cajaDarlo(a)).toEqual({ tono: 'nota', titulo: 'Dándolo por bueno: 8.260 asientos.',
      texto: 'Empieza en unos segundos. Lo hace Sumied por su cuenta, todo o nada: puedes ir a otra pantalla y volver.', barra: 0 })
    expect(botonDarlo(a, 'Darlo por bueno')).toBe('Dándolo por bueno…')
  })

  it('en marcha: «3.200 de 8.260 asientos», con su barra; al acabar los asientos, que termina con las facturas', () => {
    const c = cajaDarlo({ estado: 'en_marcha', de: 8260, hechos: 3200 })
    expect(c?.titulo).toBe('Dándolo por bueno: 3.200 de 8.260 asientos.')
    expect(c?.barra).toBeCloseTo(3200 / 8260)
    expect(cajaDarlo({ estado: 'en_marcha', de: 8260, hechos: 8260 })?.titulo).toBe('Dándolo por bueno: los 8.260 asientos, hechos. Terminando con las facturas…')
    expect(cajaDarlo({ estado: 'en_marcha', de: 8260, hechos: 9000 })?.barra).toBe(1)
  })

  it('si falla: en ámbar, con la frase de la base y que todo sigue en prueba (sin repetirlo); el botón vuelve', () => {
    const a: AvanceDarlo = { estado: 'fallo', de: 2, texto: 'No cuadra con el sumas y saldos de ERP10 en 2 cuentas. Míralas antes de darlo por bueno.', motivo: 'no_cuadra' }
    expect(darloEnMarcha(a)).toBe(false)
    expect(cajaDarlo(a)).toEqual({ tono: 'aviso', titulo: 'No se ha dado por bueno.', barra: null,
      texto: `No cuadra con el sumas y saldos de ERP10 en 2 cuentas. Míralas antes de darlo por bueno. ${SIGUE_EN_PRUEBA}` })
    const cortado = 'No se ha dado por bueno nada: ha tardado más de 30 minutos y se ha cortado. Todo sigue en prueba, como estaba.'
    expect(cajaDarlo({ estado: 'fallo', texto: cortado })?.texto).toBe(cortado)
    expect(cajaDarlo({ estado: 'fallo', texto: null })?.texto).toBe(`Ha fallado en el servidor. ${SIGUE_EN_PRUEBA}`)
    expect(botonDarlo(a, 'Darlo por bueno')).toBe('Darlo por bueno')
  })

  it('nada pedido o ya hecho: sin caja (lo hecho lo dice la línea «Dado por bueno el … por …»)', () => {
    expect(cajaDarlo(null)).toBeNull()
    expect(cajaDarlo({ estado: 'nada' })).toBeNull()
    expect(cajaDarlo({ estado: 'hecho', de: 8260, hechos: 8260, texto: 'Hecho.' })).toBeNull()
    expect(darloEnMarcha({ estado: 'hecho' })).toBe(false)
  })
})
