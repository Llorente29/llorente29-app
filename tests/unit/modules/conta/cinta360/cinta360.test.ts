// tests/unit/modules/conta/cinta360/cinta360.test.ts
//
// Paso 2 de Sumied (20/12) · Con el menú nuevo, el Inicio es el suyo y no se inventa nada. El marco de la cinta se borró (26/12).

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cifraIva, lineasDeHecho, porHacer, resultadoDelLibro } from '@/modules/conta/cinta360/inicioCinta'

describe('El Inicio, según el menú', () => {
  it('module.tsx: con el menú nuevo, el Inicio es Hoy y el resumen va aparte; lo de hoy sigue siendo el Inicio de siempre', () => {
    const txt = readFileSync('src/modules/conta/module.tsx', 'utf8')
    expect(txt).toContain("enMarco(<SegunCinta hoy={<InicioPage />} cinta={<HoyDespacho />} />, '¿Cuánto llevo gastado en luz?')")
    expect(txt).toContain('cinta={<InicioCinta />}')
    // Y, desde el 26/12, Ajustes › Color del programa: solo donde el color se nota.
    expect(txt).toContain('cinta={<ColorPage />}')
    expect(txt.match(/<SegunCinta /g)).toHaveLength(3)
  })
})

describe('Cinta · el Inicio', () => {
  it('el IVA: a ingresar o a compensar, sin signo', () => {
    expect(cifraIva('IVA', 1294, '4.º trimestre', '/r')).toMatchObject({ titulo: 'IVA a ingresar', valor: '1.294,00 €' })
    expect(cifraIva('IGIC', -20.5, '4.º trimestre', '/r')).toMatchObject({ titulo: 'IGIC a compensar', valor: '20,50 €' })
  })
  it('el resultado: solo los grupos 6 y 7, y manda la cuenta de la plantilla', () => {
    const c = (code: string, debe: number, haber: number, templateCode: string | null = null) => ({ code, templateCode, debe, haber })
    expect(resultadoDelLibro([c('70000000', 0, 2000), c('62800000', 600, 0), c('57200000', 900, 0), c('99999', 100, 0, '629')])).toBe(1300)
  })
  it('lo que queda por hacer: con su número; lo que no se ha podido contar no es un cero', () => {
    const r = porHacer({ libros: 7, bancos: 2, recibidas: 0, compras: null })
    expect(r.filas.map((f) => [f.id, f.n])).toEqual([['libros', 7], ['bancos', 2]])
    expect(r.sinContar).toEqual(['Decidir cosas de compras'])
  })
  it('esta noche: solo lo que ha pasado; sin saber, no sale', () => {
    expect(lineasDeHecho({ asientosSolos: 0, asientosParaRevisar: 0, datosDeLaEmpresa: 0, pasadasSolas: null })).toEqual([])
    expect(lineasDeHecho({ asientosSolos: 63, asientosParaRevisar: 1, datosDeLaEmpresa: 0, pasadasSolas: null }))
      .toEqual([{ texto: 'He contabilizado 63 asientos yo solo.' }, { texto: 'He dejado 1 asiento para que los revises.' }])
    // E04 · Las pasadas solas llevan a la lista con solo esas.
    expect(lineasDeHecho({ asientosSolos: 0, asientosParaRevisar: 0, datosDeLaEmpresa: 0, pasadasSolas: 2 })[0].a).toContain('pasadas=1')
  })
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
