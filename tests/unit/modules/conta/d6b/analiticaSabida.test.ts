// tests/unit/modules/conta/d6b/analiticaSabida.test.ts
//
// D6b · La analítica es de una empresa: mientras no se sabe la empresa, no se sabe su analítica. Reproduce la carga de
// /conta/documentos/nueva del e2e 48516673627 (pago.spec.ts:131, la segunda ficha, a 1456 y a 1366), con el orden de
// las respuestas tal como lo dejó la traza: los proveedores (de la cuenta) llegaron a las 57.894 y la lista de empresas
// a las 57.99–58.04; la analítica de la empresa, a las 58.234. Con el F25 de antes, la analítica pasaba por
// «sabida» (con la empresa en blanco), luego «no sabida» al llegar la empresa, y otra vez «sabida»: la ficha se pintaba,
// se despintaba con el foco dentro y se volvía a pintar sin él (`#kf-fecha` sin foco; «Ficha U» en el proveedor).

import { describe, expect, it } from 'vitest'
import { analiticaSabida, type PiezasAnalitica } from '@/modules/conta/esqueleto/analiticaSabida'

type Ejes = { local: string | null; marca: string | null }
const APAGADA: Ejes = { local: null, marca: null }

/** Los pasos de la carga, en el orden de la traza. */
const PASOS: { que: string; piezas: PiezasAnalitica<Ejes> }[] = [
  { que: 'al cargar: ni empresas ni contexto', piezas: { empresaSabida: false, alDia: false, error: null, delContexto: undefined, temprana: null } },
  // Con la empresa en blanco, leerContexto(cuenta, null) dice la analítica en cuanto acaba (null: no hay empresa).
  { que: 'el contexto de la cuenta sin empresa, antes que la lista de empresas', piezas: { empresaSabida: false, alDia: false, error: null, delContexto: undefined, temprana: { analitica: null } } },
  { que: 'y el contexto entero, aún sin empresa', piezas: { empresaSabida: false, alDia: true, error: null, delContexto: null, temprana: { analitica: null } } },
  // Llega la lista de empresas: la clave pasa a «cuenta:empresa» y lo de antes ya no es de esta clave.
  { que: 'llega la empresa; su analítica, aún no', piezas: { empresaSabida: true, alDia: false, error: null, delContexto: undefined, temprana: null } },
  { que: 'llega la analítica de la empresa', piezas: { empresaSabida: true, alDia: false, error: null, delContexto: undefined, temprana: { analitica: APAGADA } } },
  { que: 'y el resto del contexto', piezas: { empresaSabida: true, alDia: true, error: null, delContexto: APAGADA, temprana: { analitica: APAGADA } } },
]

describe('D6b · la analítica, sabida solo con la empresa sabida', () => {
  it('a lo largo de la carga, una vez sabida no vuelve a no sabida (la ficha se pinta una vez y no se despinta)', () => {
    const sabidas = PASOS.map((p) => analiticaSabida(p.piezas).sabida)
    expect(sabidas).toEqual([false, false, false, false, true, true])
    // Lo que rompía: pasar de true a false después de pintarse.
    const vuelveAtras = sabidas.some((s, i) => i > 0 && sabidas[i - 1] && !s)
    expect(vuelveAtras, PASOS.map((p, i) => `${p.que}: ${sabidas[i]}`).join(' · ')).toBe(false)
  })

  it('sin la empresa, ni la dicha antes de tiempo ni la del contexto cuentan', () => {
    expect(analiticaSabida({ empresaSabida: false, alDia: true, error: null, delContexto: APAGADA, temprana: { analitica: APAGADA } }))
      .toEqual({ sabida: false, ejes: null })
  })

  it('con la empresa sabida, como el F25: la temprana en cuanto llega, y la del contexto al acabar', () => {
    expect(analiticaSabida({ empresaSabida: true, alDia: false, error: null, delContexto: undefined, temprana: { analitica: { local: 'Tienda', marca: null } } }))
      .toEqual({ sabida: true, ejes: { local: 'Tienda', marca: null } })
    expect(analiticaSabida({ empresaSabida: true, alDia: true, error: null, delContexto: APAGADA, temprana: null }))
      .toEqual({ sabida: true, ejes: APAGADA })
  })

  it('si el contexto falla, sabida y sin ejes («como antes del S01»)', () => {
    expect(analiticaSabida({ empresaSabida: true, alDia: true, error: 'sin red', delContexto: undefined, temprana: null }))
      .toEqual({ sabida: true, ejes: null })
  })

  it('una cuenta sin ninguna empresa (la lista llegó vacía): sabida, para que nada espere para siempre', () => {
    expect(analiticaSabida({ empresaSabida: true, alDia: true, error: null, delContexto: null, temprana: { analitica: null } }).sabida).toBe(true)
  })
})
