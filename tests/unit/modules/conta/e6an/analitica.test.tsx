// tests/unit/modules/conta/e6an/analitica.test.tsx
//
// E6an · La pestaña «Analítica» de «Análisis». Los datos son los de Foodint (Llorente29 Food) de octubre de 2026, tal
// como los devuelve conta_analitica_meses (medido en producción en solo lectura, 08/12): analitica_octubre_foodint.json.
// Los locales cuadran con la maqueta: Alcalá 5.268,27, Carabanchel 13.792,76, Plaza Castilla 2.877,82, común sin
// repartir 681,84; total 22.620,69 (el resultado de octubre del informe). Las plataformas, con lo de la prueba del E6pdf
// (plataformas_completo.json: Glovo, Uber, JustEat; Catcher aparte con otro nombre).

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import octubre from './analitica_octubre_foodint.json'
import plat from '../e6pdf/plataformas_completo.json'
import {
  aAnaliticaMeses, columnas, columnasDelMes, doceMeses, filasCuenta, lecturaLocales, lecturaMarcas, lecturaPlataformas, margen, mesesPlataformas, plataformas, sumarMeses,
  type AnaliticaMeses,
} from '@/modules/conta/lib/analiticaMeses'
import { aInformePlataformas, type InformePlataformas } from '@/modules/conta/lib/informePlataformas'
import { PantallaAnalitica, PantallaPlataformas } from '@/modules/conta/analisis/PestanaAnalitica'
import { PantallaAnalisis } from '@/modules/conta/analisis/AnalisisPage'
import { PESTANAS } from '@/modules/conta/lib/analisis'

const a = (): AnaliticaMeses => aAnaliticaMeses(structuredClone(octubre))
const NOMBRES = { local: 'Local', marca: 'Marca', plataforma: 'Plataforma' }
const textoDe = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ')

describe('E6an · los datos de la base', () => {
  it('pasa el JSON a los nombres del cliente', () => {
    const x = a()
    expect(x.mes).toBe('2026-10')
    expect(x.primerMesConLocal).toBe('2026-10')
    expect(x.comunSeReparte).toBe(false)
    const alcala = x.filas.find((f) => f.nombre === 'Foodint Alcalá')!
    expect(alcala).toMatchObject({ eje: 'local', tipo: 'asignado', ingresos: 35495.68, materiaPrima: 7199.04, personal: 10082.28, alquiler: 875, comisiones: 9875.44, otros: 2195.65, resultado: 5268.27 })
  })
  it('meses: los 12 que acaban en el mes, y sumar meses cruza el año', () => {
    expect(doceMeses('2026-10')[0]).toBe('2025-11')
    expect(doceMeses('2026-10')[11]).toBe('2026-10')
    expect(sumarMeses('2026-01', -1)).toBe('2025-12')
    expect(sumarMeses('2026-10', -12)).toBe('2025-10')
  })
})

describe('E6an · por local (octubre de 2026, Foodint)', () => {
  const cols = columnas(a(), 'local')
  it('una columna por local, «Común (sin repartir entre locales)», «Sin asignar» (meses de antes) y el total', () => {
    expect(cols.map((c) => c.nombre)).toEqual(['Foodint Alcalá', 'Foodint Carabanchel', 'Foodint Plaza Castilla', 'Común (sin repartir entre locales)', 'Sin asignar', 'Total'])
    // En la tabla del mes no sale «Sin asignar»: en octubre todo lleva local o es común.
    expect(columnasDelMes(cols).map((c) => c.nombre)).toEqual(['Foodint Alcalá', 'Foodint Carabanchel', 'Foodint Plaza Castilla', 'Común (sin repartir entre locales)', 'Total'])
  })
  it('los resultados de la maqueta y el total, el resultado de octubre del informe', () => {
    const r = Object.fromEntries(cols.map((c) => [c.nombre, c.mes.resultado]))
    expect(r['Foodint Alcalá']).toBe(5268.27)
    expect(r['Foodint Carabanchel']).toBe(13792.76)
    expect(r['Foodint Plaza Castilla']).toBe(2877.82)
    expect(r['Común (sin repartir entre locales)']).toBe(681.84)
    expect(r.Total).toBe(22620.69)
    expect(cols.find((c) => c.tipo === 'total')!.mes.ingresos).toBe(75879.85)
  })
  it('mes anterior y año pasado: el total sí (septiembre 2026, octubre 2025); los locales, sin dato', () => {
    const t = cols.find((c) => c.tipo === 'total')!
    expect(t.anterior.resultado).toBe(-7662.78)
    expect(t.anioPasado.resultado).toBe(547.26)
    expect(cols[0].anterior.ingresos).toBe(0)
    expect(t.serie).toHaveLength(12)
  })
  it('la cuenta: gastos en negativo, margen y peso', () => {
    const del = columnasDelMes(cols)
    const f = Object.fromEntries(filasCuenta(del).map((x) => [x.id, x.valores]))
    expect(f.materiaPrima[0]).toBe(-7199.04)
    expect(f.comisiones[0]).toBe(-9875.44)
    expect(f.margen[0]!).toBeCloseTo(14.84, 1)
    expect(f.margen[1]!).toBeCloseTo(66.19, 1)
    expect(f.peso[0]!).toBeCloseTo(46.78, 1)
    expect(f.peso[4]).toBeNull()   // el total no tiene peso
  })
  it('las frases: quién deja más (y que no tiene personal), quién menos y por qué, lo común y desde cuándo hay local', () => {
    const fr = lecturaLocales(a(), cols, 'Local')
    const t = fr.map((x) => `${x.fuerte} ${x.resto}`)
    expect(t.some((x) => x.includes('Foodint Carabanchel es el local que más deja: 13.792,76 €, el 66,2 % de lo que ingresa.') && x.includes('no tiene personal apuntado'))).toBe(true)
    expect(t.some((x) => x.includes('Foodint Alcalá es el que menos deja: el 14,8 % de lo que ingresa.') && x.includes('Las plataformas y otros servicios se llevan el 27,8 % de sus ingresos, frente al 5,2 % en los demás.'))).toBe(true)
    expect(t.some((x) => x.includes('frente al 0,0 %'))).toBe(false)   // una partida a cero (sin nóminas) no explica nada
    expect(t.some((x) => x.includes('Hace el 46,8 % de los ingresos y aporta el 23,3 % del resultado.'))).toBe(true)
    expect(t.some((x) => x.startsWith('681,84 € de resultado en «Común (sin repartir entre locales)».'))).toBe(true)
    expect(t.some((x) => x.startsWith('Los apuntes llevan local desde octubre 2026.'))).toBe(true)
    // Sin dato de septiembre por local: no se inventa una comparación.
    expect(t.some((x) => x.includes('frente a septiembre'))).toBe(false)
    // Lo que pide mirar va antes que lo que solo informa.
    expect(fr[0].tono === 'mal' || fr[0].tono === 'aviso').toBe(true)
  })
  it('con el mes anterior por local, dice quién cambia más y con qué cifras', () => {
    const x = a()
    x.filas.push({ ...x.filas.find((f) => f.nombre === 'Foodint Alcalá')!, mes: '2026-09', resultado: 1000, ingresos: 30000 })
    x.primerMesConLocal = '2026-09'
    const t = lecturaLocales(x, columnas(x, 'local')).map((f) => f.fuerte)
    expect(t).toContain('Foodint Alcalá: el resultado sube 4.268,27 € frente a septiembre.')
  })
  it('sin ningún apunte con local, lo dice y no saca nada más', () => {
    const x = a(); x.primerMesConLocal = null; x.filas = x.filas.filter((f) => f.tipo !== 'asignado' || f.eje !== 'local')
    const fr = lecturaLocales(x, columnas(x, 'local'))
    expect(fr).toHaveLength(1)
    expect(fr[0].fuerte).toBe('Ningún apunte lleva local todavía.')
  })
  it('con regla de reparto, lo común se llama distinto y no es un hueco', () => {
    const x = a(); x.comunSeReparte = true
    x.filas = x.filas.map((f) => (f.tipo === 'comun_sin_repartir' ? { ...f, tipo: 'comun' as const } : f))
    const cs = columnas(x, 'local')
    expect(cs.map((c) => c.nombre)).toContain('Común (repartido con la regla)')
    expect(lecturaLocales(x, cs).some((f) => f.fuerte.includes('sin repartir'))).toBe(false)
  })
})

describe('E6an · por marca', () => {
  const cols = columnas(a(), 'marca')
  it('las marcas de más a menos ventas; «Sin marca» aparte', () => {
    expect(cols[0].nombre).toBe('Lovers Burgers')
    expect(cols.map((c) => c.nombre)).toContain('Sin marca')
    expect(cols.find((c) => c.tipo === 'total')!.mes.resultado).toBe(22620.69)
  })
  it('las frases: los gastos no llevan marca, la que más vende, las pequeñas y lo que no lleva marca', () => {
    const t = lecturaMarcas(a(), cols, 'Marca').map((x) => `${x.fuerte} ${x.resto}`)
    expect(t.some((x) => x.startsWith('Los gastos no llevan marca: aquí se ve lo que vende cada una, no lo que gana.'))).toBe(true)
    expect(t.some((x) => x.startsWith('Lovers Burgers es la que más vende: 12.231,10 €, el 16,1 % de los ingresos.'))).toBe(true)
    expect(t.some((x) => x.startsWith('44.911,80 € de ingresos sin marca (59,2 %).'))).toBe(true)
    expect(t.some((x) => /^\d marcas venden menos del 2 % cada una\./.test(x))).toBe(true)
  })
})

describe('E6an · por plataforma', () => {
  const porMes = (mes: string, conAnterior = false): Map<string, InformePlataformas | null> => {
    const m = new Map<string, InformePlataformas | null>(mesesPlataformas(mes).map((x) => [x, { mes: x, plataformas: [], otros623: [], marcas: [] }]))
    m.set(mes, aInformePlataformas(structuredClone(plat)))
    if (conAnterior) {
      const ant = aInformePlataformas(structuredClone(plat)); ant.plataformas = ant.plataformas.map((p) => ({ ...p, comision: p.comision / 2, promociones: p.promociones / 2 }))
      m.set(sumarMeses(mes, -1), ant)
    }
    return m
  }
  it('Glovo, Uber Eats y Just Eat con comisión y promociones; Catcher (aquí, otro nombre) fuera', () => {
    const p = plataformas('2026-10', porMes('2026-10'))
    expect(p.hay).toBe(true)
    expect(p.filas.map((f) => [f.nombre, f.total])).toEqual([['Glovo', 14550.91], ['Uber Eats', 9241.25], ['Just Eat', 353.65]])
    expect(p.total.total).toBe(24145.81)
    expect(p.fuera).toEqual([{ nombre: 'Reparto Rápido, S.L.', importe: 353.92 }])
  })
  it('las frases: que no hay ventas por plataforma, la que más cuesta, el 45 % de lo vendido, las promociones de Uber y lo que no cuenta', () => {
    const t = lecturaPlataformas('2026-10', plataformas('2026-10', porMes('2026-10')), 'Marca').map((x) => `${x.fuerte} ${x.resto}`)
    expect(t.some((x) => x.startsWith('La contabilidad no dice cuánto se vende por cada plataforma.'))).toBe(true)
    expect(t.some((x) => x.startsWith('Glovo es la que más cuesta: 14.550,91 €, el 60,3 % de lo que se llevan las plataformas.'))).toBe(true)
    expect(t.some((x) => x.startsWith('Entre comisiones y promociones, las plataformas se llevan 24.145,81 €: el 45 % de lo que venden las marcas.'))).toBe(true)
    expect(t.some((x) => x.startsWith('Uber Eats: las promociones (5.020,55 €) son el 119 % de su comisión.'))).toBe(true)
    expect(t.some((x) => x.startsWith('No cuenta aquí lo que no es de una plataforma: Reparto Rápido, S.L. (353,92 €).'))).toBe(true)
  })
  it('frente al mes anterior, si lo hay', () => {
    const t = lecturaPlataformas('2026-10', plataformas('2026-10', porMes('2026-10', true))).map((x) => x.fuerte)
    expect(t).toContain('Las plataformas cuestan 12.072,90 € más que en septiembre.')
  })
  it('sin la función de plataformas (la tanda del E6pdf sin aplicar): lo dice', () => {
    const m = new Map<string, InformePlataformas | null>(mesesPlataformas('2026-10').map((x) => [x, null]))
    const p = plataformas('2026-10', m)
    expect(p.hay).toBe(false)
    expect(lecturaPlataformas('2026-10', p)[0].fuerte).toContain('saldrá aquí en cuanto Sumied lo tenga')
  })
})

describe('E6an · pintada', () => {
  it('por local: cifras, frases, la cuenta con «Común (sin repartir entre locales)», septiembre y octubre 2025, y mes a mes', () => {
    const h = renderToStaticMarkup(<MemoryRouter><PantallaAnalitica a={a()} eje="local" nombres={NOMBRES} /></MemoryRouter>)
    const t = textoDe(h)
    expect(t).toContain('Ingresos de octubre 75.879,85 €')
    expect(t).toContain('Resultado de octubre 22.620,69 €')
    expect(t).toContain('El local que más deja Foodint Carabanchel')
    expect(t).toContain('Cuenta de resultados por local')
    expect(t).toContain('Común (sin repartir entre locales)')
    expect(t).toContain('Septiembre')
    expect(t).toContain('Octubre 2025')
    expect(t).toContain('Mes a mes y frente al año pasado')
    expect(t).toContain('Quién vende y quién deja')
    expect(h).toContain('aria-label="dentro de la referencia"')   // el punto de la referencia
    expect(h).toContain('title="Abrir el mayor de materia prima (60 y 61) de 2026"')
  })
  it('por marca: sin la cuenta (los gastos no llevan marca), con lo que vende cada una', () => {
    const t = textoDe(renderToStaticMarkup(<MemoryRouter><PantallaAnalitica a={a()} eje="marca" nombres={NOMBRES} /></MemoryRouter>))
    expect(t).not.toContain('Cuenta de resultados por marca')
    expect(t).toContain('La marca que más vende Lovers Burgers')
    expect(t).toContain('Ingresos sin marca 44.911,80 €')
  })
  it('por plataforma', () => {
    const m = new Map<string, InformePlataformas | null>(mesesPlataformas('2026-10').map((x) => [x, { mes: x, plataformas: [], otros623: [], marcas: [] }]))
    m.set('2026-10', aInformePlataformas(structuredClone(plat)))
    const t = textoDe(renderToStaticMarkup(<MemoryRouter><PantallaPlataformas mes="2026-10" p={plataformas('2026-10', m)} nombres={NOMBRES} /></MemoryRouter>))
    expect(t).toContain('Lo que se llevan las plataformas 24.145,81 €')
    expect(t).toContain('Sobre lo que venden las marcas 45 %')
    expect(t).toContain('Lo que cuesta cada plataforma')
  })
  it('la pestaña «Analítica» se enciende; solo los ejes encendidos; apagada la analítica, lo dice', () => {
    expect(PESTANAS.find((p) => p.id === 'analitica')!.lista).toBe(true)
    const pintar = (encendidos: ('local' | 'marca' | 'canal')[]) => renderToStaticMarkup(
      <MemoryRouter>
        <PantallaAnalisis conEmpresa empresa="e" hoy="2026-12-08" leido={{ datos: null, error: null, recargar: () => {} }} mes="2026-10" meses={['2026-10']} ponerMes={() => {}}
          pestana="analitica" ponerPestana={() => {}} eje="canal" ponerEje={() => {}} vista="oficial" ponerVista={() => {}}
          nombreEje={(e) => (e === 'local' ? 'Local' : e === 'marca' ? 'Marca' : 'Plataforma')} encendidos={encendidos} />
      </MemoryRouter>)
    const dos = textoDe(pintar(['local', 'marca']))
    expect(dos).toContain('Por local')
    expect(dos).not.toContain('Por plataforma')
    expect(dos).toContain('Leyendo la analítica de octubre 2026')   // la plataforma está apagada: sale la primera encendida
    expect(textoDe(pintar([]))).toContain('La contabilidad analítica está apagada para esta empresa')
  })
})

it('margen sin ingresos: null', () => {
  expect(margen({ ingresos: 0, materiaPrima: 0, personal: 0, alquiler: 0, comisiones: 0, otros: 0, resultado: -5 })).toBeNull()
})
