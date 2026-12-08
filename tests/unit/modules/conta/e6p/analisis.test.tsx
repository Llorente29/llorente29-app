// tests/unit/modules/conta/e6p/analisis.test.ts
//
// E6p · La pantalla «Análisis» (maqueta E6, estados 7 y a). Las cifras son las de la prueba de E6d
// (tests/unit/modules/conta/e6d/informe_octubre_prueba.json): lo que devuelve conta_informe_cliente para la empresa
// INVENTADA de su prueba de staging, con las cifras de octubre de 2026 de Llorente29 Food (ingresos 75.803,36 y
// resultado 22.620,69). Aquí: lo que la pantalla saca de ellas, y la pantalla pintada con esos datos.

import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import octubre from '../e6d/informe_octubre_prueba.json'
import { aInformeCliente, type InformeCliente } from '@/modules/conta/lib/informeCliente'
import {
  PESTANAS, barrasSerie, cifra, cifrasDeArriba, columnasDelEje, comoVaElMes, filasPyg, filasReparto, frasesDeAvisos, mesPorDefecto, mesesParaElegir, porCanal,
  punto, sobreVentas, textoLinea, textoReferencia, variacion,
} from '@/modules/conta/lib/analisis'

const inf = (): InformeCliente => aInformeCliente(structuredClone(octubre))

describe('E6p · formato', () => {
  it('cifras con punto de miles (también de cuatro cifras) y el menos de verdad', () => {
    expect(cifra(75803.36)).toBe('75.803,36')
    expect(cifra(-892.05)).toBe('−892,05')
    expect(cifra(-9812.55)).toBe('−9.812,55')
    expect(cifra(0)).toBe('0,00')
    expect(cifra(35.64, 1)).toBe('35,6')
  })
  it('el mes que se abre es el anterior a hoy; el selector, dos años hacia atrás', () => {
    expect(mesPorDefecto('2026-12-08')).toBe('2026-11')
    expect(mesPorDefecto('2027-01-03')).toBe('2026-12')
    const m = mesesParaElegir('2026-12-08')
    expect(m).toHaveLength(24)
    expect(m[0]).toBe('2026-12')
    expect(m[23]).toBe('2025-01')
  })
  it('variación: en %, ×N si se multiplica, vacía si antes era cero o cambia de signo', () => {
    expect(variacion(658210.4, 602118.9)).toBe('+9,3 %')
    expect(variacion(-236950.1, -210740.6)).toBe('+12,4 %')
    expect(variacion(-2390.1, -2811.4)).toBe('−15,0 %')
    expect(variacion(75803.36, 27349.52)).toBe('×2,8')
    expect(variacion(100, 0)).toBe('')
    expect(variacion(-39158.17, 5000)).toBe('')
  })
})

describe('E6p · las pestañas', () => {
  it('las ocho de la maqueta, en su orden; solo Resumen y Cuenta de resultados funcionan', () => {
    expect(PESTANAS.map((p) => p.nombre)).toEqual(['Resumen', 'Cuenta de resultados', 'Balance y ratios', 'Tesorería', 'Analítica', 'Impuestos', 'Comparar años', 'Presupuesto'])
    expect(PESTANAS.filter((p) => p.lista).map((p) => p.id)).toEqual(['resumen', 'pyg'])
  })
})

describe('E6p · Resumen con las cifras de octubre', () => {
  it('las cifras de arriba: ingresos 75.803,36 frente a oct. 2025, resultado 22.620,69 (29,8 %), el año y el banco', () => {
    const c = cifrasDeArriba(inf())
    expect(c.map((x) => x.titulo)).toEqual(['Ingresos de octubre', 'Resultado de octubre', 'Resultado ene–oct 2026', 'En el banco'])
    expect(c[0].valor).toBe(75803.36)
    expect(c[0].nota).toBe('×75,8 frente a oct. 2025')   // la prueba lleva 1.000 en oct. 2025
    expect(c[1].valor).toBe(22620.69)
    expect(c[1].nota).toBe('29,8 % de lo ingresado')
    expect(c[2].valor).toBe(-39158.17)
    expect(c[2].tono).toBe('mal')
    expect(c[2].nota).toBe('2025: −5.410,69')
    expect(c[3].valor).toBe(3076.49)
  })

  it('por local: cada local, «Sin asignar» con lo común sin regla de reparto dentro, y el total; suman el resultado del mes', () => {
    const cols = columnasDelEje(inf(), 'local')
    expect(cols.map((c) => c.nombre)).toEqual(['Local E6d dos', 'Local E6d uno', 'Sin asignar', 'Total'])
    const sin = cols.find((c) => c.tipo === 'sin_asignar')!
    expect(Math.round(sin.gastos * 100)).toBe(Math.round((13810.77 + 13685.28) * 100))
    expect(Math.round(cols.at(-1)!.resultado * 100)).toBe(2262069)
    expect(Math.round(cols.slice(0, -1).reduce((a, c) => a + c.resultado, 0) * 100)).toBe(2262069)
  })

  it('lo común con regla de reparto sale como «Común», aparte de lo sin asignar', () => {
    const i = inf()
    i.analitica.porLocal = i.analitica.porLocal.map((f) => (f.tipo === 'comun_sin_repartir' ? { ...f, tipo: 'comun', nombre: 'Común' } : f))
    expect(columnasDelEje(i, 'local').map((c) => c.nombre)).toEqual(['Local E6d dos', 'Local E6d uno', 'Común', 'Sin asignar', 'Total'])
  })

  it('cuánto se lleva cada cosa: lo que la base no da por local es null («—»); el total, de todo', () => {
    const cols = columnasDelEje(inf(), 'local')
    const f = Object.fromEntries(filasReparto(inf(), cols).map((x) => [x.id, x.valores]))
    const t = cols.length - 1
    // Materia prima: compras del mes (11.560,13) sobre ingresos del mes (75.879,85).
    expect(f.materiaPrima.slice(0, t)).toEqual([null, null, null])
    expect(f.materiaPrima[t]).toBeCloseTo((11560.13 / 75879.85) * 100, 6)
    // Personal por local: el uno 12.611,98 sobre 40.079,54; el dos sin personal.
    expect(f.personal[1]).toBeCloseTo((12611.98 / 40079.54) * 100, 6)
    expect(f.personal[0]).toBe(0)
    // Alquiler (621): 1.591,00 en el total.
    expect(f.alquiler[t]).toBeCloseTo((1591 / 75879.85) * 100, 6)
    expect(f.resultado[t]).toBeCloseTo((22620.69 / 75879.85) * 100, 6)
  })

  it('el punto: verde dentro, ámbar a menos de 2 puntos, rojo más allá; sin valor o sin referencia, nada', () => {
    expect(punto(30, { desde: 28, hasta: 35 })).toBe('bien')
    expect(punto(35.6, { desde: 28, hasta: 35 })).toBe('vigilar')
    expect(punto(37.0, { desde: 28, hasta: 35 })).toBe('corregir')
    expect(punto(6.8, { desde: 10 })).toBe('corregir')
    expect(punto(9.0, { desde: 10 })).toBe('vigilar')
    expect(punto(null, { desde: 10 })).toBeNull()
    expect(punto(10, null)).toBeNull()
    // Julio (08/12): por debajo con un 0 no es ir mal, es que no hay dato (el personal de un local sin nóminas): gris.
    expect(punto(0, { desde: 25, hasta: 32 })).toBe('sinDato')
    expect(punto(0.04, { desde: 25, hasta: 32 })).toBe('sinDato')
    expect(punto(0, { desde: 10 })).toBe('sinDato')
    expect(punto(0.1, { desde: 25, hasta: 32 })).toBe('corregir')
    expect(punto(0, { hasta: 10 })).toBe('bien')
    expect(textoReferencia({ desde: 28, hasta: 35 })).toBe('28 – 35 %')
    expect(textoReferencia({ hasta: 60 })).toBe('hasta 60 %')
    expect(textoReferencia({ desde: 10 })).toBe('desde 10 %')
  })

  it('lo que hay que mirar: cada aviso de la base en una frase, los avisos antes que lo informativo', () => {
    const f = frasesDeAvisos(inf())
    expect(f.map((x) => x.tono)).toEqual(['aviso', 'aviso', 'aviso', 'aviso', 'info'])
    expect(f[0].fuerte).toBe('27.496,05 € de gasto sin local.')
    expect(f[0].resto).toContain('51,6 %')
    expect(f[0].resto).toBe('Es el 51,6 % de los gastos, con lo «común» sin regla de reparto (13.685,28 €). 33.800,31 € de ingresos (44,5 %) sin local y tampoco marca.')
    expect(f[1].fuerte).toBe('Compras muy bajas en noviembre 2025, diciembre 2025 y septiembre 2026.')
    expect(f[2].fuerte).toBe('Faltan las nóminas de febrero 2026.')
    expect(f[3].resto).toContain('4.496,00 €')
    expect(f[4].fuerte).toBe('Local E6d dos: vende y no tiene coste de personal.')
  })

  it('si las cifras no cuadran, lo primero que dice; sin avisos, que no hay nada raro', () => {
    const i = inf()
    i.analitica.porLocal[0].resultado += 1
    expect(frasesDeAvisos(i)[0]).toMatchObject({ tono: 'mal', fuerte: 'La analítica por local no suma el resultado del mes.' })
    const limpio = inf(); limpio.avisos = []
    expect(frasesDeAvisos(limpio)).toEqual([expect.objectContaining({ tono: 'bien', fuerte: 'Nada raro este mes' })])
  })

  it('los 12 meses: octubre en azul, marzo hacia abajo, y «el mejor de los últimos 12 meses»', () => {
    const { barras, hayNegativas, hayPositivas } = barrasSerie(inf())
    expect(barras).toHaveLength(12)
    expect(barras.at(-1)).toMatchObject({ mes: '2026-10', etiqueta: 'oct', actual: true, negativa: false })
    expect(barras.find((b) => b.mes === '2026-03')).toMatchObject({ negativa: true, alto: 1 })
    expect(hayNegativas && hayPositivas).toBe(true)
    expect(comoVaElMes(inf())).toBe('el mejor de los últimos 12 meses')
  })

  it('qué deja cada 100 €: con ventas por canal y sin gastos por canal, dice que falta el canal en los gastos', () => {
    const c = porCanal(inf())
    expect(c.hay).toBe(false)
    if (!c.hay) expect(c.motivo).toBe('Falta el canal en los gastos: las ventas sí lo llevan (42.079,54 € de 75.879,85 €), pero las compras y las comisiones no. Cuando lo lleven, aquí sale lo que deja cada 100 € vendidos.')
    const sinCanal = inf(); sinCanal.analitica.porCanal = sinCanal.analitica.porCanal.filter((f) => f.tipo !== 'asignado')
    expect(porCanal(sinCanal)).toMatchObject({ hay: false, motivo: expect.stringMatching(/^Falta el canal: ni las ventas ni los gastos/) })
    const conCanal = inf(); conCanal.analitica.porCanal[0] = { ...conCanal.analitica.porCanal[0], gastos: 20000, resultado: 22079.54 }
    const d = porCanal(conCanal)
    expect(d.hay).toBe(true)
    if (d.hay) expect(d.filas[0].queda).toBeCloseTo((22079.54 / 42079.54) * 100, 6)
  })
})

describe('E6p · Cuenta de resultados', () => {
  it('el modelo abreviado oficial, con sus textos limpios y el resultado del ejercicio al final', () => {
    const f = filasPyg(inf(), 'oficial')
    expect(f[0]).toMatchObject({ texto: '1. Importe neto de la cifra de negocios', mes: 75803.36, clase: 'linea' })
    expect(f.find((x) => x.clave === '=A')).toMatchObject({ texto: 'A) Resultado de explotación', clase: 'total' })
    expect(f.find((x) => x.clave === '=C')).toMatchObject({ clase: 'resultado', mes: 22620.69 })
    expect(f.at(-1)).toMatchObject({ texto: 'D) Resultado del ejercicio', clase: 'resultado', mes: 22620.69, anio: -39158.17, anioAnterior: -5410.69 })
    expect(f.find((x) => x.clave === '2')?.vacia).toBe(true)
    expect(f.every((x) => x.cuenta === null)).toBe(true)
  })
  it('por grupos: cada grupo con sus subgrupos y el mayor de cada uno; el resultado cuadra con el oficial', () => {
    const f = filasPyg(inf(), 'grupos')
    expect(f[0]).toMatchObject({ clave: '70', clase: 'grupo', cuenta: '70', mes: 75803.36 })
    const compras = f.findIndex((x) => x.clave === '60')
    expect(f[compras]).toMatchObject({ texto: '60 Compras', clase: 'grupo', cuenta: '60' })
    expect(f[compras + 1]).toMatchObject({ clave: '600', clase: 'subgrupo', cuenta: '600', texto: '600 Compras de mercaderías' })
    expect(f.findIndex((x) => x.clave.startsWith('6'))).toBeGreaterThan(f.findIndex((x) => x.clave === '76'))
    expect(f.at(-1)).toMatchObject({ clase: 'resultado', mes: 22620.69, anio: -39158.17, anioAnterior: -5410.69 })
  })
  it('el % sobre ventas: los gastos en positivo, los totales con su signo', () => {
    expect(sobreVentas(-23932.63, 64672.02, false)).toBe('37,0 %')
    expect(sobreVentas(64672.02, 64672.02, false)).toBe('100 %')
    expect(sobreVentas(-39158.17, 471737.68, true)).toBe('−8,3 %')
    expect(sobreVentas(100, 0, true)).toBe('')
  })
  it('textoLinea', () => {
    expect(textoLinea('C) RESULTADO ANTES DE IMPUESTOS (A + B)')).toBe('C) Resultado antes de impuestos')
    expect(textoLinea('7. Otros gastos de explotación.')).toBe('7. Otros gastos de explotación')
  })
})

// ── La pantalla, pintada ──────────────────────────────────────────────────────────────────────────────────────────────

vi.mock('@/modules/conta/nucleo/ventanas/contexto', () => ({ useEstadoDeVentana: () => undefined }))
const { PantallaAnalisis } = await import('@/modules/conta/analisis/AnalisisPage')

describe('E6p · la pantalla', () => {
  const nada = () => undefined
  const pintar = (o: { pestana?: 'resumen' | 'pyg'; vista?: 'oficial' | 'grupos'; datos?: InformeCliente | null; error?: string | null } = {}) => renderToStaticMarkup(
    <MemoryRouter>
      <PantallaAnalisis conEmpresa leido={{ datos: o.datos === undefined ? inf() : o.datos, error: o.error ?? null, recargar: nada }} mes="2026-10" meses={mesesParaElegir('2026-12-08')} ponerMes={nada}
        pestana={o.pestana ?? 'resumen'} ponerPestana={nada} eje="local" ponerEje={nada} vista={o.vista ?? 'oficial'} ponerVista={nada}
        nombreEje={(e) => (e === 'local' ? 'Local' : e === 'marca' ? 'Marca' : 'Plataforma')} />
    </MemoryRouter>,
  )
  const pestana = (h: string, n: string) => new RegExp(`<button[^>]*role="tab"[^>]*>${n}</button>`).exec(h)?.[0] ?? ''

  it('Resumen: cifras, cuánto se lleva cada cosa, avisos, 12 meses y la línea de que falta el canal; las pestañas que aún no están, apagadas', () => {
    const h = pintar()
    expect(pestana(h, 'Resumen')).toContain('aria-selected="true"')
    for (const n of ['Balance y ratios', 'Tesorería', 'Analítica', 'Impuestos', 'Comparar años', 'Presupuesto']) {
      expect(pestana(h, n)).toContain('disabled=""')
      expect(pestana(h, n)).toContain('title="Aún no está en Sumied"')
    }
    expect(pestana(h, 'Cuenta de resultados')).not.toContain('disabled')
    expect(h).toContain('75.803,36 €')
    expect(h).toContain('22.620,69 €')
    expect(h).toContain('¿Cuánto se lleva cada cosa de lo que vende?')
    expect(h).toContain('Sin asignar')
    // El personal del local dos (sin nóminas) está al 0,0 %: en gris, «sin dato», no en rojo («Sin asignar» no lleva punto).
    const personal = /<tr[^>]*><td>Personal<\/td>.*?<\/tr>/.exec(h)?.[0] ?? ''
    expect(personal.match(/data-punto="sinDato"[^>]*aria-label="sin dato"/g)).toHaveLength(1)
    expect(personal).toMatch(/^<tr><td>Personal<\/td><td data-tipo="asignado">0,0 %<span class="an-sem" data-punto="sinDato"/)
    // El total (16,6 %, con dato y por debajo de 25 – 32 %) sigue en rojo, como antes.
    expect(personal).toMatch(/16,6 %<span class="an-sem" data-punto="corregir"/)
    expect(h).toContain('27.496,05 € de gasto sin local.')
    expect(h).toContain('el mejor de los últimos 12 meses')
    expect(h).toContain('Falta el canal en los gastos')
    expect(h).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Enviar al cliente \(Aún no está en Sumied\)"/)
    expect(h).toContain('Listados › Analítica › Análisis')
  })

  it('Cuenta de resultados: las columnas de la maqueta; «Hasta subcuenta» apagado; en el oficial, cifras sin enlace', () => {
    const h = pintar({ pestana: 'pyg' })
    const cab = [...h.matchAll(/<th scope="col">([^<]*)<\/th>/g)].map((m) => m[1])
    expect(cab).toEqual(['Cuenta de pérdidas y ganancias', 'Octubre', '% ventas', 'Acumulado 2026', '% ventas', 'Acumulado 2025', 'Variación'])
    expect(h).toContain('D) Resultado del ejercicio')
    expect(h).not.toContain('aria-label="PDF (Aún no está en Sumied)"')
    expect(h).not.toContain('aria-label="Excel (Aún no está en Sumied)"')
    expect(h).toMatch(/<button[^>]*disabled=""[^>]*>Hasta subcuenta<\/button>/)
    expect(h).not.toContain('an-cifra')
  })

  it('E6i · PDF y Excel, en las dos pestañas: encendidos con los datos leídos; sin ellos, apagados; «Enviar al cliente», apagado', () => {
    const salidas = { pdf: async () => 'Informe.pdf', excel: async () => 'Informe.xlsx' }
    const boton = (h: string, n: string) => new RegExp(`<button[^>]*>(<svg[^]*?</svg>)?${n}</button>`).exec(h)?.[0] ?? ''
    for (const pestana of ['resumen', 'pyg'] as const) {
      const h = renderToStaticMarkup(
        <MemoryRouter>
          <PantallaAnalisis conEmpresa leido={{ datos: inf(), error: null, recargar: nada }} mes="2026-10" meses={mesesParaElegir('2026-12-08')} ponerMes={nada}
            pestana={pestana} ponerPestana={nada} eje="local" ponerEje={nada} vista="oficial" ponerVista={nada} nombreEje={() => 'Local'} salidas={salidas} />
        </MemoryRouter>,
      )
      for (const n of ['PDF', 'Excel']) {
        expect(boton(h, n)).not.toBe('')
        expect(boton(h, n)).not.toContain('disabled')
        expect(boton(h, n)).toContain(`title="El informe para el cliente de octubre 2026, en ${n}"`)
      }
      expect(h).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Enviar al cliente \(Aún no está en Sumied\)"/)
    }
    // Sin salidas (aún sin leer o sin cuenta): apagados.
    expect(boton(pintar(), 'PDF')).toContain('disabled')
    expect(boton(pintar({ datos: null }), 'Excel')).toContain('disabled')
  })

  it('por grupos: cada cifra abre el mayor de sus cuentas', () => {
    const h = pintar({ pestana: 'pyg', vista: 'grupos' })
    expect(h).toContain('title="Abrir el mayor de 60 Compras">−11.560,13</button>')
  })

  it('si la base no contesta, lo dice con su porqué y deja volver a leer; mientras lee, lo dice', () => {
    const h = pintar({ datos: null, error: 'No existe la función.' })
    expect(h).toContain('No se ha podido leer el análisis de octubre 2026.')
    expect(h).toContain('No existe la función.')
    expect(h).toContain('Volver a leer')
    expect(pintar({ datos: null })).toContain('Leyendo la contabilidad de octubre 2026')
  })
})
