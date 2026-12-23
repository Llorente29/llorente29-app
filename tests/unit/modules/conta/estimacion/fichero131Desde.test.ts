// M131d3 · Del cálculo de la pantalla al fichero: solo se genera si la página 01 suma la casilla 02.
import { describe, expect, it } from 'vitest'
import { CASILLAS_131, type Casillas131 } from '@/modules/conta/estimacion/modulos'
import { datosFichero131 } from '@/modules/conta/estimacion/fichero131Desde'
import { fichero131 } from '@/modules/conta/estimacion/modelo131Fichero'
import type { Resultado131 } from '@/modules/conta/estimacion/modelo131Pantalla'

const cas = (p: Partial<Casillas131>): Casillas131 => ({ ...(Object.fromEntries(CASILLAS_131.map((k) => [k, 0])) as Casillas131), ...p })
const calculo = (c02: number): Resultado131 => ({
  casillas: cas({ '01': 1000000, '02': c02, '09': 7500, '07': c02, '10': c02, '13': c02, '15': c02 }), faltas: [], avisos: [],
  actividades: [{
    actividad: { id: 'a', descripcion: 'Taxi', epigrafe: '722', inicio: null, fin: null }, fila: null, falta: null, porcentaje: 4,
    rendimiento: { ok: true, previo: 0, lineas: [{ clave: 'asalariado', texto: 'x', unidades: 1.5, importe: 100, cuantia: 150 }], empleo: { coeficiente: 0, importe: 0 }, amortizacion: 0, minorado: 0, indices: [], modulos: 0, reduccion: { pct: 0, importe: 0, norma: '' }, gastosExtraordinarios: 0, otrasPercepciones: 0, neto: 1000000, fuente: '' },
  }],
})
const e = (c: Resultado131) => ({ ejercicio: 2026, trimestre: 2 as const, nif: '00000000T', nombre: 'PEREZ, ANA', calculo: c, rendimientoAnterior: 950000, forma: 'ingreso' as const, iban: null })

describe('fichero 131 desde el cálculo', () => {
  it('con la casilla 02 que suman las actividades, genera el fichero con el tipo I y el tramo 2', () => {
    const r = datosFichero131(e(calculo(40000)))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.datos.tipo).toBe('I'); expect(r.datos.tramoDeduccion).toBe(2)
    expect(r.datos.actividades[0]).toEqual({ epigrafe: '722', rendimiento: 1000000, porcentaje: 400, resultado: 40000 })
    expect(r.datos.detalle?.[0].modulos?.[0]).toEqual({ unidades: 150, rendimiento: 150 })
    expect(fichero131(r.datos).length).toBe(328 + 831 + 598 + 18)
  })
  it('otro epígrafe que no sea el 722: no sale, porque llevaría a cero su local, sus mesas o su municipio', () => {
    const c = calculo(40000)
    c.actividades[0].actividad = { ...c.actividades[0].actividad, epigrafe: '673.2' }
    const r = datosFichero131(e(c))
    expect(r.ok ? '' : r.falta).toMatch(/solo sale para el epígrafe 722: el 673\.2/)
  })
  it('si la 02 no coincide con la suma, no hay fichero y dice por qué', () => {
    const r = datosFichero131(e(calculo(39000)))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.falta).toMatch(/No se genera/)
  })
  it('rechaza lo que saldría distinto de la página 01: NIF vacío, tipo que no casa, domiciliación sin IBAN', () => {
    expect(datosFichero131({ ...e(calculo(40000)), nif: '' }).ok).toBe(false)
    expect(datosFichero131({ ...e(calculo(40000)), tipoGuardado: 'N' }).ok).toBe(false)
    expect(datosFichero131({ ...e(calculo(40000)), tipoGuardado: 'U' }).ok).toBe(false)
    expect(datosFichero131({ ...e(calculo(40000)), tipoGuardado: 'U', iban: 'ES0000000000000000000000' }).ok).toBe(true)
  })
  it('sin casillas calculadas, no hay fichero', () => {
    expect(datosFichero131(e({ ...calculo(0), casillas: null })).ok).toBe(false)
  })
})
