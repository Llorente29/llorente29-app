// tests/unit/modules/conta/renta/resultado.test.tsx — Renta · R4 · TarjetaResultado y ComoSeLlega pintadas con los ejemplos
// INVENTADOS (T11): el valor final está en el HTML desde el primer pintado, el color solo en la cifra héroe y en la
// diferencia rayada, una escala escrita en cada paso, y nada que dependa de datos que no existen (cambio frente al anterior).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { EJEMPLOS, calcularEjemplo } from '@/modules/conta/renta/pantalla/ejemplos'
import { caminoDe, calculosDeEjemplo, frasePorSeparado, paraRevisar } from '@/modules/conta/renta/pantalla/camino'
import { euros } from '@/modules/conta/renta/pantalla/formato'
import { PARAMETROS_2025 } from '@/modules/conta/renta/motor/parametros2025'
import { compararTributacion, type Unidad } from '@/modules/conta/renta/motor/tributacion'
import { descripcionDe } from '@/modules/conta/renta/pantalla/casillas'
import { TarjetaResultado } from '@/modules/conta/renta/pantalla/piezas/TarjetaResultado'
import { ComoSeLlega } from '@/modules/conta/renta/pantalla/piezas/ComoSeLlega'

function pinta(id: string) {
  const e = EJEMPLOS.find((x) => x.id === id)!
  const xs = calculosDeEjemplo(e, calcularEjemplo(e))
  const k = caminoDe(xs)
  const revisar = paraRevisar(xs, (c) => descripcionDe(c) !== null)
  return { k, tarjeta: renderToStaticMarkup(<TarjetaResultado camino={k} revisar={revisar} />), como: renderToStaticMarkup(<ComoSeLlega camino={k} />) }
}

describe('TarjetaResultado', () => {
  it('E1: verbo, héroe en verde con el valor final y la cuenta en tinta', () => {
    const { tarjeta } = pinta('E1')
    expect(tarjeta).toContain('A devolver')
    expect(tarjeta).toContain('renta-res-devolver')
    expect(tarjeta).toContain('aria-label="416,28 €"')
    expect(tarjeta).toContain('renta-imp-heroe renta-imp-devolver')
    expect(tarjeta).toContain('Hacienda le devuelve')
    expect(tarjeta).toContain('4.500,00 €')
    expect(tarjeta).toContain('4.083,72 €')
    // Un único importe en color: el héroe.
    expect(tarjeta.match(/renta-imp-(devolver|ingresar)/g)).toHaveLength(1)
  })
  it('E2: a ingresar en ámbar, nunca rojo', () => {
    const { tarjeta } = pinta('E2')
    expect(tarjeta).toContain('A ingresar')
    expect(tarjeta).toContain('renta-imp-heroe renta-imp-ingresar')
    expect(tarjeta).toContain('Le queda por ingresar')
    expect(tarjeta).not.toMatch(/rojo|red|danger/i)
  })
  it('E6: maternidad y guardería en la cuenta, a su favor', () => {
    const { tarjeta } = pinta('E6')
    expect(tarjeta).toContain('Maternidad, a su favor')
    expect(tarjeta).toContain('Guardería, a su favor')
  })
  it('píldoras: tipo efectivo e ingresos; el «Cambio» frente al cálculo anterior no se pinta', () => {
    const { tarjeta } = pinta('E1')
    expect(tarjeta).toContain('Tipo efectivo')
    expect(tarjeta).toContain('14,58 %')
    expect(tarjeta).toContain('28.000,00 €')
    expect(tarjeta).not.toContain('Cambio')
    expect(tarjeta).not.toContain('cálculo anterior')
  })
  it('«Para revisar»: los datos de entrada puestos a mano', () => {
    expect(pinta('E1').tarjeta).toContain('3 datos de entrada puestos a mano, sin documento')
  })
})

describe('ComoSeLlega', () => {
  it('tres pasos, cada uno con su escala escrita', () => {
    const { como } = pinta('E1')
    expect(como).toContain('1 · De los ingresos a la base')
    expect(como).toContain('Escala: de 0 a 28.000 €')
    expect(como).toContain('Misma escala que el paso 1')
    expect(como).toContain('Escala ampliada: de 0 a 4.500 €')
  })
  it('las barras llevan su ancho final desde el primer pintado', () => {
    const { como } = pinta('E1')
    // Bases 24.200 de 28.000 = 86,43 %; lo pagado llena su escala; la diferencia, de la cuota (90,75 %) al final.
    expect(como).toContain('left:0.00%;width:86.43%')
    expect(como).toContain('left:0.00%;width:100.00%')
    expect(como).toContain('class="renta-dif" style="left:90.75%;width:9.25%"')
  })
  it('E4: las rentas imputadas, en su línea', () => {
    const { como } = pinta('E4')
    expect(como).toContain('Rentas imputadas')
    expect(como).toContain('440,00 €')
    expect(como).toContain('Escala: de 0 a 32.040 €')
  })
  it('E5: el SMI, entre las deducciones del paso 2', () => {
    expect(pinta('E5').como).toContain('Perceptores del SMI 55,20\u00a0€')
  })
  it('barras en neutro: el único color es el de la diferencia', () => {
    const { como } = pinta('E2')
    expect(como).not.toMatch(/renta-imp-(devolver|ingresar)/)
    expect(como.match(/class="renta-dif"/g)?.length).toBeGreaterThanOrEqual(1)
  })
})

describe('TarjetaResultado · el motor propone las individuales', () => {
  // Matrimonio INVENTADO con dos sueldos parecidos: la conjunta no compensa y el héroe es la suma de dos declaraciones.
  const unidad: Unidad = {
    miembros: [
      { entrada: { '0003': 30_000_00, '0013': 1_900_00, '0596': 5_200_00 }, datos: { edad: 40, ccaa: 'MADRID' } },
      { entrada: { '0003': 28_000_00, '0013': 1_800_00, '0596': 3_600_00 }, datos: { edad: 41, ccaa: 'MADRID' } },
    ],
  }
  const comp = compararTributacion(unidad, PARAMETROS_2025)
  const r = comp.individuales.map((x) => x.casillas['0670'] ?? 0)

  it('la tarjeta dice qué sale en cada una, no un único verbo', () => {
    expect(comp.mejor).toBe('individual')
    expect(r[0]).toBeLessThan(0)
    expect(r[1]).toBeGreaterThan(0)
    const frase = frasePorSeparado(['Lola Ejemplo', 'Mario Ejemplo'], r)
    expect(frase).toBe(`Por separado: Lola Ejemplo devuelve ${euros(-r[0])}; Mario Ejemplo ingresa ${euros(r[1])}`)
    const k = caminoDe(comp.individuales.map((resultado) => ({ resultado })))
    expect(k.resultado).toBe(comp.totalIndividual)
    expect(renderToStaticMarkup(<TarjetaResultado camino={k} revisar={[]} sub={frase} />)).toContain(frase)
  })
  it('sin cuota en una de las dos', () => {
    expect(frasePorSeparado(['Lola Ejemplo', 'Mario Ejemplo'], [-1_000, 0])).toBe('Por separado: Lola Ejemplo devuelve 10,00 €; Mario Ejemplo, sin cuota')
  })
})
