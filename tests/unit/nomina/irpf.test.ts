// NOM3a · La retención del IRPF. Los importes se leen de la propia migración y se cotejan con los textos de la Agencia Tributaria; los casos marcados «AEAT» son
// los ejemplos que ella publica (docs/conta/fuentes/textos). Los demás son inventados y su cuenta, hecha a mano, va escrita al lado.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { calcularRetencion, regularizarRetencion, type Antes, type DatosRetencion, type Retencion } from '../../../supabase/functions/_shared/nomina/irpf'
import { LectorReglas, type FilaRegla } from '../../../supabase/functions/_shared/nomina/reglas'

const SQL = readFileSync('supabase/migrations/20261228T1000_i69ew8_nom3a_retencion.sql', 'utf8')
const base = { norma: 'Algoritmo', enlace: null, estado: 'publicado' as const }
const DEL_ANIO = [...SQL.matchAll(/^ {2}\('(irpf_\w+)',\s*'(\{.*?\})'(?:::jsonb)?,\s*'(\w+)',\s*'([^']*)',\s*([\d.]+|null),\s*([\d.]+|null)\)/gm)]
const REGLAS: FilaRegla[] = [
  ...DEL_ANIO.flatMap(([, clave, ambito, unidad, articulo, v26, v27]) => [[2026, v26], [2027, v27]].filter(([, v]) => v !== 'null')
    .map(([anio, valor]) => ({ ...base, clave, ambito: JSON.parse(ambito), unidad, articulo, valor: String(valor), desde: `${anio}-01-01`, hasta: `${anio}-12-31` }))),
  ...[...SQL.matchAll(/\((\d+), date '([\d-]+)', date '([\d-]+)', '(publicado|sin_contrastar)'\)/g)]
    .map(([, valor, desde, hasta, estado]) => ({ ...base, clave: 'irpf_territorio', ambito: { donde: 'la_palma' }, unidad: 'pct', articulo: null, valor, desde, hasta, estado: estado as FilaRegla['estado'] })),
]
const lector = (fecha = '2026-01-31') => new LectorReglas(REGLAS, fecha)
const eur = (n: number) => Math.round(n * 100)

const persona = (x: Partial<DatosRetencion> = {}): DatosRetencion => ({ retribucion: eur(28500), cotizaciones: eur(1700), nacimiento: 1985, situacion: 3, laboral: 'activo', contrato: 'general', ...x })
const vale = (r: ReturnType<typeof calcularRetencion>): Retencion => { if (!r.ok) throw new Error(r.faltan.join(' ')); return r.retencion }
const sale = (x: Partial<DatosRetencion> = {}, fecha?: string) => vale(calcularRetencion(persona(x), lector(fecha)))
const falta = (x: Partial<DatosRetencion>, fecha?: string) => { const r = calcularRetencion(persona(x), lector(fecha)); return r.ok ? [] : r.faltan }
const suma = (p: { centimos: number }[]) => p.reduce((a, x) => a + x.centimos, 0)
const cambia = (x: Partial<DatosRetencion>, antes: Antes, fecha?: string) => regularizarRetencion(persona(x), antes, lector(fecha))
const HIJO = { nacimiento: 2015, entero: false }

describe('los importes son los que publica la Agencia Tributaria', () => {
  const texto = (n: string) => readFileSync(`docs/conta/fuentes/textos/aeat-retenciones-algoritmo-${n}.txt`, 'utf8').replace(/\s+/g, ' ')
  const enero = texto('2026-enero'), septiembre = texto('2026-septiembre'), de2027 = texto('2027')
  const escrito = (v: string) => Number(v).toLocaleString('es-ES', { useGrouping: 'always', minimumFractionDigits: 2 } as Intl.NumberFormatOptions)
  /** Los 1.980 € de los alimentos son los únicos que el texto escribe sin decimales. */
  const esta = (t: string, v: string) => t.includes(escrito(v)) || (v === '1980.00' && t.includes('MINPERFA + 1.980)'))
  it('están todos en el texto de su año', () => {
    expect(DEL_ANIO).toHaveLength(63)
    for (const [, clave, ambito, unidad, , v26, v27] of DEL_ANIO) {
      if (unidad === 'pct') continue
      if (v26 !== '0' && v26 !== 'null') for (const t of [enero, septiembre]) expect(esta(t, v26), `${clave} ${ambito} ${v26}`).toBe(true)
      if (v27 !== 'null') expect(esta(de2027, v27), `${clave} ${ambito} ${v27}`).toBe(true)
    }
  })
  it('la rebaja del salario mínimo solo está en 2027 y acaba justo donde dice', () => {
    expect(enero.includes('REDUSMI')).toBe(false)
    expect(septiembre.includes('REDUSMI')).toBe(false)
    expect(1033.58 - 0.2 * (23171.89 - 18004)).toBeCloseTo(0, 2)
  })
  it('la cuota acumulada de la escala es la de la tabla 2', () => {
    // La de la base sola: sin hijos ni gastos que cambien, base = cobrado − 2.000 (más de 19.747,50 € de neto).
    for (const [hasta, cuota] of [[20200, 4225.5], [35200, 8725.5], [60000, 17901.5], [300000, 125901.5]]) {
      expect(enero.includes(escrito(String(cuota)))).toBe(true)
      expect(sale({ retribucion: eur(hasta + 2000), cotizaciones: 0 }).pasos.cuota[0].centimos).toBe(eur(cuota))
    }
  })
})

describe('los ejemplos de la Agencia Tributaria', () => {
  it('AEAT: 28.500 € y unos 1.700 € de Seguridad Social, el 15,96 % y 4.548,60 €', () => {
    expect(sale()).toMatchObject({ tipo: 1596, importe: 454860, base: eur(24800), minimo: eur(5550), sinRetencion: false, provisional: false, avisos: [] })
  })
  it('AEAT: a una base de 24.000 € le toca una cuota de 5.365,50 €', () => {
    expect(sale({ retribucion: eur(26000), cotizaciones: 0 }).pasos.cuota[0]).toEqual({ que: 'Por la base', centimos: 536550 })
  })
  it('AEAT: 25.000 €, el 14,24 %; en abril comunica la vivienda y pasa al 12,24 %, con 375 € de deducción', () => {
    const d = { retribucion: eur(25000), cotizaciones: eur(1500) }
    const primero = sale(d)
    expect(primero).toMatchObject({ tipo: 1424, importe: 356000 })
    const r = vale(cambia({ ...d, vivienda: true }, { motivos: ['vivienda'], cobrado: eur(6250), retenido: eur(890), retribucion: eur(25000), importe: primero.importe }))
    expect(r).toMatchObject({ tipo: 1224, vivienda: 37500 })
  })
})

describe('de lo que cobra a la base', () => {
  it('la reducción por trabajo, en sus tres tramos y en sus bordes', () => {
    const reduce = (neto: number) => Math.abs(sale({ retribucion: eur(neto), cotizaciones: 0 }).pasos.base.find((p) => p.que === 'Reducción por trabajo')?.centimos ?? 0)
    expect(reduce(14852)).toBe(730200)
    expect(reduce(16000)).toBe(eur(7302 - 1.75 * 1148))
    expect(reduce(17673.52)).toBe(236434) // 7.302 − 1,75 × 2.821,52 = 2.364,34
    expect(reduce(18000)).toBe(eur(2364.34 - 1.14 * 326.48)) // 1.992,1528
    expect(reduce(19747.49)).toBe(1) // 2.364,34 − 1,14 × 2.073,97 = 0,0142
    expect(reduce(19747.5)).toBe(0)
  })
  it('se mira el neto antes de los 2.000 € de otros gastos', () => {
    // 21.000 − 1.365 = 19.635 → 2.364,34 − 1,14 × 1.961,48 = 128,25. Base: 19.635 − 2.000 − 128,25 = 17.506,75
    expect(sale({ retribucion: eur(21000), cotizaciones: eur(1365) }).base).toBe(1750675)
  })
  it('mudanza, discapacidad, tres hijos y pensión al cónyuge bajan la base', () => {
    const b = (x: Partial<DatosRetencion>) => sale().base - sale(x).base
    expect(b({ mudanza: true })).toBe(eur(2000))
    expect(b({ discapacidad: '33' })).toBe(eur(3500))
    expect(b({ discapacidad: '33', ayuda: true })).toBe(eur(7750))
    expect(b({ discapacidad: '65' })).toBe(eur(7750))
    expect(b({ hijos: [HIJO, HIJO, HIJO] })).toBe(eur(600))
    expect(b({ pensionConyuge: eur(1800) })).toBe(eur(1800))
    expect(b({ irregulares: eur(3000), otrasReducciones: eur(500) })).toBe(eur(3500))
  })
  it('un pensionista y un parado tienen su reducción y su límite, y no la de trabajar con discapacidad', () => {
    expect(sale().base - sale({ laboral: 'pensionista', discapacidad: '65' }).base).toBe(eur(600))
    expect(sale().base - sale({ laboral: 'desempleo' }).base).toBe(eur(1200))
    expect(sale({ laboral: 'desempleo', retribucion: eur(17076), cotizaciones: 0 }).sinRetencion).toBe(true) // 15.876 + 1.200
    expect(sale({ laboral: 'desempleo', retribucion: eur(17076.01), cotizaciones: 0 }).sinRetencion).toBe(false)
  })
})

describe('el mínimo personal y familiar', () => {
  const m = (x: Partial<DatosRetencion>, fecha?: string) => sale(x, fecha).minimo - eur(5550)
  it('por su edad: cuenta el año, no el día', () => {
    expect(m({ nacimiento: 1962 })).toBe(0)
    expect(m({ nacimiento: 1961 })).toBe(eur(1150))
    expect(m({ nacimiento: 1952 })).toBe(eur(1150))
    expect(m({ nacimiento: 1951 })).toBe(eur(2550))
    expect(m({ nacimiento: 1962 }, '2027-01-31')).toBe(eur(1150))
  })
  it('hijos: por mitad salvo que se diga, del mayor al menor, y el cuarto y siguientes igual', () => {
    expect(m({ hijos: [HIJO] })).toBe(eur(1200))
    expect(m({ hijos: [{ ...HIJO, entero: true }] })).toBe(eur(2400))
    // El de 2020, entero, es el segundo aunque se escriba primero: 1.200 + 2.700
    expect(m({ hijos: [{ nacimiento: 2020, entero: true }, HIJO] })).toBe(eur(3900))
    expect(m({ hijos: [1, 2, 3, 4, 5].map((i) => ({ nacimiento: 2010 + i, entero: true })) })).toBe(eur(2400 + 2700 + 4000 + 4500 + 4500))
  })
  it('menores de 3 años y adoptados hace menos de 3', () => {
    expect(m({ hijos: [{ nacimiento: 2024, entero: true }] })).toBe(eur(5200))
    expect(m({ hijos: [{ nacimiento: 2023, entero: true }] })).toBe(eur(2400))
    expect(m({ hijos: [{ nacimiento: 2018, adopcion: 2025, entero: true }] })).toBe(eur(5200))
    expect(m({ hijos: [{ nacimiento: 2024, entero: true }] }, '2027-01-31')).toBe(eur(2400))
  })
  it('con 25 años ya no cuenta, salvo con discapacidad, y se dice', () => {
    const r = sale({ hijos: [{ nacimiento: 2001, entero: true }] })
    expect(r.minimo).toBe(eur(5550))
    expect(r.avisos).toEqual(['Un hijo cumple 25 años o más este año, sin discapacidad: no cuenta.'])
    expect(m({ hijos: [{ nacimiento: 2002, entero: true }] })).toBe(eur(2400))
    expect(m({ hijos: [{ nacimiento: 1990, entero: true, discapacidad: '33' }] })).toBe(eur(5400))
  })
  it('padres y abuelos, entre los que conviven con ellos', () => {
    expect(m({ mayores: [{ nacimiento: 1961, conviven: 1 }] })).toBe(eur(1150))
    expect(m({ mayores: [{ nacimiento: 1951, conviven: 3 }] })).toBe(38333 + 46667) // 1.150 / 3 y 1.400 / 3
    expect(m({ mayores: [{ nacimiento: 1951, conviven: 3 }, { nacimiento: 1950, conviven: 3 }] })).toBe(76667 + 93333) // se redondea la suma
    expect(m({ mayores: [{ nacimiento: 1962, conviven: 1 }] })).toBe(0)
    expect(m({ mayores: [{ nacimiento: 1962, conviven: 1, discapacidad: '65' }] })).toBe(eur(1150 + 9000 + 3000))
  })
  it('discapacidad: la suya, la de los hijos y la ayuda de otra persona', () => {
    expect(m({ discapacidad: '33' })).toBe(eur(3000))
    expect(m({ discapacidad: '33', ayuda: true })).toBe(eur(6000))
    expect(m({ discapacidad: '65' })).toBe(eur(12000))
    // El que tiene la discapacidad no es el primero de la lista: cuenta igual.
    expect(m({ hijos: [HIJO, { nacimiento: 2018, entero: true, discapacidad: '33', ayuda: true }] })).toBe(eur(1200 + 2700 + 3000 + 3000))
  })
})

describe('la cuota y el tipo', () => {
  it('por debajo de su límite no se retiene; un céntimo más, sí se mira', () => {
    for (const [situacion, hijos, limite] of [[3, 0, 15876], [3, 1, 16342], [3, 2, 16867], [2, 0, 17197], [2, 1, 18130], [2, 3, 19262], [1, 1, 17644], [1, 2, 18694]] as const) {
      const x = { situacion, hijos: Array.from({ length: hijos }, () => HIJO), cotizaciones: 0 }
      expect(sale({ ...x, retribucion: eur(limite) })).toMatchObject({ sinRetencion: true, tipo: 0, importe: 0, cuota: 0 })
      expect(sale({ ...x, retribucion: eur(limite) + 1 }).sinRetencion).toBe(false)
    }
  })
  it('justo por encima manda el techo del 43 %', () => {
    // 17.000 sin hijos: 43 % de 1.124 = 483,32 → 2,84 %. Base: 17.000 − 1.105 − 2.000 − 5.476,75 = 8.418,25; su cuota, 19 % de 2.868,25 = 544,97
    const r = sale({ retribucion: eur(17000), cotizaciones: eur(1105) })
    expect(r).toMatchObject({ base: 841825, cuota: 48332, tipo: 284 })
    expect(r.pasos.cuota.map((p) => p.que)).toEqual(['Por la base', 'Por el mínimo personal y familiar', 'Por el techo de la cuota'])
  })
  it('los alimentos a los hijos van por la escala aparte y suman 1.980 € al mínimo', () => {
    // Base 24.800: escala(20.800) + escala(4.000) − escala(7.530) = 4.405,50 + 760 − 1.430,70 = 3.734,80 → 13,10 %
    expect(sale({ alimentos: eur(4000) })).toMatchObject({ cuota: 373480, tipo: 1310 })
    const r = sale({ alimentos: eur(24800) })
    expect(r.tipo).toBe(1596)
    expect(r.avisos).toHaveLength(1)
  })
  it('la vivienda baja dos puntos hasta 33.007,20 €, y desde ahí nada', () => {
    expect(sale({ vivienda: true })).toMatchObject({ tipo: 1396, vivienda: 57000 })
    expect(sale({ retribucion: eur(33007.19), vivienda: true }).vivienda).toBe(66014)
    const r = sale({ retribucion: eur(33007.2), vivienda: true })
    expect(r.vivienda).toBe(0)
    expect(r.avisos).toEqual(['Cobra 33.007,20 € o más: la vivienda no baja la retención.'])
  })
  it('con menos de un año, al menos el 2 %, aunque no llegue al límite; una relación especial, el 15 %', () => {
    expect(sale({ retribucion: eur(9000), cotizaciones: eur(585), contrato: 'menos_de_un_anio' })).toMatchObject({ tipo: 200, importe: 18000, sinRetencion: true })
    expect(sale({ retribucion: eur(9000), cotizaciones: eur(585), contrato: 'especial' }).tipo).toBe(1500)
    expect(sale({ contrato: 'menos_de_un_anio' }).tipo).toBe(1596)
  })
  it('el tipo se corta, no se redondea', () => {
    expect(sale().cuota).toBe(455100) // 4.551 / 28.500 = 15,968…: redondeado sería el 15,97 %
    expect(sale().tipo).toBe(1596)
  })
  it('Ceuta y Melilla: el 40 % de la cuota si vive y trabaja allí', () => {
    expect(sale({ territorio: { donde: 'ceuta_melilla', trabaja: true } }).tipo).toBe(638) // 1.820,40 / 28.500
    expect(sale({ territorio: { donde: 'ceuta_melilla', trabaja: false } }).tipo).toBe(1596)
    expect(sale({ territorio: { donde: 'ceuta_melilla', trabaja: true }, retribucion: eur(9000), cotizaciones: 0, contrato: 'menos_de_un_anio' }).tipo).toBe(80)
  })
  it('La Palma, solo desde el 10 de septiembre de 2026; en 2027, sin rebaja y provisional', () => {
    const territorio = { donde: 'la_palma', trabaja: true } as const
    expect(sale({ territorio }, '2026-09-09')).toMatchObject({ tipo: 1596, provisional: false })
    expect(sale({ territorio }, '2026-09-10')).toMatchObject({ tipo: 638, provisional: false })
    expect(sale({ territorio }, '2027-01-31')).toMatchObject({ tipo: 1596, provisional: true })
  })
})

describe('2027: el salario mínimo no lleva retención', () => {
  const x = (n: number) => ({ retribucion: eur(n), cotizaciones: Math.round(n * 6.52) })
  it('1.286 € por 14 pagas: 0 %; en 2026 habría llevado', () => {
    const r = sale(x(18004), '2027-01-31')
    expect(r).toMatchObject({ tipo: 0, sinRetencion: false, provisional: false })
    expect(r.pasos.cuota.at(-1)?.que).toBe('Por cobrar cerca del salario mínimo')
    expect(sale(x(18004), '2026-12-31').tipo).toBeGreaterThan(0)
  })
  it('a los 20.000 € rebaja 634,38 €; a los 23.000 €, 34,38 €; desde 23.171,89 €, nada', () => {
    expect(sale(x(20000), '2027-01-31').pasos.cuota.find((p) => p.que === 'Por cobrar cerca del salario mínimo')?.centimos).toBe(-63438)
    expect(sale(x(23000), '2026-12-31').cuota - sale(x(23000), '2027-01-31').cuota).toBe(3438)
    expect(sale(x(23171.89), '2027-01-31').cuota).toBe(sale(x(23171.89), '2026-12-31').cuota)
  })
  it('no es para pensionistas ni parados', () => {
    expect(sale({ ...x(20000), laboral: 'pensionista' }, '2027-01-31').tipo).toBe(sale({ ...x(20000), laboral: 'pensionista' }, '2026-12-31').tipo)
  })
  it('primero la rebaja y después el techo del 43 %', () => {
    // 18.500 sin hijos: 43 % de 2.624 = 1.128,32. La cuota rebajada queda por debajo y manda ella.
    const r = sale({ retribucion: eur(18500), cotizaciones: 0 }, '2027-01-31')
    // Base: 18.500 − 2.000 − 1.422,15 = 15.077,85 → 2.996,18 − 1.054,50 − (1.033,58 − 99,20) = 1.007,30
    expect(r).toMatchObject({ base: 1507785, cuota: 100730 })
  })
})

describe('cuando algo cambia a mitad de año', () => {
  const inicial = sale()
  const antes = (x: Partial<Antes> = {}): Antes => ({ motivos: ['base'], cobrado: eur(14250), retenido: 227430, retribucion: eur(28500), importe: inicial.importe, base: inicial.base, minimo: inicial.minimo, tipo: inicial.tipo, ...x })
  it('un aumento: lo que falta por retener, sobre lo que queda por cobrar', () => {
    // 31.500 y 1.900: base 27.600, cuota 5.391. (5.391 − 2.274,30) / 17.250 = 18,06 %. Se retienen 841 € más, menos que los 2.800 que sube la base.
    const r = vale(cambia({ retribucion: eur(31500), cotizaciones: eur(1900) }, antes()))
    expect(r).toMatchObject({ tipo: 1806, base: eur(27600), importe: 538965, avisos: [] })
  })
  it('si lo que tributa baja, el tipo no puede subir', () => {
    // Le han retenido de menos: (4.551 − 1.000) / 14.250 saldría el 24,91 %.
    const r = vale(cambia({ hijos: [HIJO] }, antes({ motivos: ['minimo'], retenido: eur(1000) })))
    expect(r.tipo).toBe(1596)
    expect(r.avisos[0]).toContain('no puede subir')
  })
  it('al subir, no se retiene más de lo que ha aumentado lo que tributa', () => {
    // Sube 100 € y antes se iban a retener 4.000 €: como mucho, 4.100 €. (4.100 − 1.000) / 14.350 = 21,60 %
    const r = vale(cambia({ retribucion: eur(28600) }, antes({ retenido: eur(1000), importe: eur(4000) })))
    expect(r.base - inicial.base).toBe(10000)
    expect(r.tipo).toBe(2160)
    expect(r.avisos[0]).toContain('más de lo que ha aumentado')
  })
  it('perder la situación 2 no lleva ese freno', () => {
    const r = vale(cambia({}, antes({ motivos: ['situacion'], retenido: eur(1000) })))
    expect(r.tipo).toBe(2491)
  })
  it('un tipo no baja de 0 ni pasa del 47 %', () => {
    expect(vale(cambia({ hijos: [HIJO, HIJO] }, antes({ motivos: ['minimo'], retenido: eur(6000) }))).tipo).toBe(0)
    const r = vale(cambia({}, { motivos: ['otras'], cobrado: eur(27000), retenido: 0 }))
    expect(r).toMatchObject({ tipo: 4700, importe: 70500 })
  })
  it('sigue tras acabar un contrato: cuenta lo cobrado y lo retenido, y el mínimo del 2 % si dura menos de un año', () => {
    expect(vale(cambia({ retribucion: eur(12000), cotizaciones: eur(780), contrato: 'menos_de_un_anio' }, { motivos: ['otras'], cobrado: eur(6000), retenido: eur(120) }))).toMatchObject({ tipo: 200, importe: 24000 })
  })
  it('la vivienda: al dejar de tenerla se quita la de lo que queda', () => {
    const v = sale({ vivienda: true })
    // 570 − 2 % de 14.250 = 285. (4.551 − 1.989,30 − 285) / 14.250 = 15,97 %
    const r = vale(cambia({}, { motivos: ['sin_vivienda'], cobrado: eur(14250), retenido: 198930, retribucion: eur(28500), importe: v.importe, vivienda: v.vivienda }))
    expect(r).toMatchObject({ vivienda: 28500, tipo: 1597 })
  })
  it('la vivienda, en un cambio de sueldo: el 2 % de la diferencia', () => {
    const v = sale({ vivienda: true })
    const r = vale(cambia({ retribucion: eur(30000), vivienda: true }, antes({ retenido: 198930, importe: v.importe, tipo: v.tipo, vivienda: v.vivienda })))
    expect(r.vivienda).toBe(60000)
  })
  it('empezar a vivir y trabajar en Ceuta, y dejarlo', () => {
    const territorio = { donde: 'ceuta_melilla', trabaja: true } as const
    // Mitad del año con la cuota entera y mitad con el 40 %: 4.551 × 0,7 = 3.185,70. Menos 2.274,30, entre 14.250 = 6,39 %
    expect(vale(cambia({ territorio }, antes({ motivos: ['llega_territorio'] }))).tipo).toBe(639)
    // Al revés: 3.185,70 − 909,15 = 2.276,55 entre 14.250 = 15,97 %
    expect(vale(cambia({}, antes({ motivos: ['deja_territorio'], retenido: 90915, territorio: 'ceuta_melilla' }))).tipo).toBe(1597)
    expect(vale(cambia({ territorio: { donde: 'ceuta_melilla', trabaja: false } }, antes({ motivos: ['trabaja_fuera'], retenido: 90915, territorio: 'ceuta_melilla' }))).tipo).toBe(1597)
    // Todo el año allí: el máximo es el 19 %
    expect(vale(cambia({ territorio }, antes({ motivos: ['situacion'], cobrado: eur(28000), retenido: 0, territorio: 'ceuta_melilla' }))).tipo).toBe(1900)
  })
  it('lo que no cuadra no se calcula', () => {
    const no = (x: Partial<DatosRetencion>, a: Antes) => { const r = cambia(x, a); return r.ok ? '' : r.faltan.join(' ') }
    expect(no({}, antes({ motivos: [] }))).toContain('por qué cambia')
    expect(no({}, antes({ cobrado: 0 }))).toContain('ya ha cobrado')
    expect(no({}, antes({ cobrado: eur(28500) }))).toContain('no queda nada')
    expect(no({}, antes({ motivos: ['otras', 'base'] }))).toContain('no se puede juntar')
    expect(no({ situacion: 2 }, antes({ motivos: ['situacion'] }))).toContain('de la 2 a la 3')
    expect(no({}, antes({ base: undefined }))).toContain('Faltan la base')
    expect(no({ retribucion: eur(29000), vivienda: true }, antes({ motivos: ['vivienda'] }))).toContain('dos cambios')
    expect(no({ vivienda: true }, antes())).toContain('ese es el motivo')
    expect(no({ retribucion: eur(34000), vivienda: true }, antes({ vivienda: 57000 }))).toContain('dos cambios')
    expect(no({}, antes({ motivos: ['llega_territorio'] }))).toContain('territorio')
    expect(no({ territorio: { donde: 'ceuta_melilla', trabaja: true } }, antes())).toContain('territorio')
    expect(no({ territorio: { donde: 'ceuta_melilla', trabaja: true } }, { motivos: ['otras'], cobrado: 100, retenido: 0 })).toContain('aún no se calcula')
  })
})

describe('si falta algo, no hay un 0 % por defecto', () => {
  it('se dice qué falta', () => {
    expect(falta({ retribucion: 0 })).toEqual(['Falta lo que va a cobrar en el año.'])
    expect(falta({ cotizaciones: undefined })).toEqual(['Falta la Seguridad Social del año.'])
    expect(falta({ nacimiento: 2028 })).toEqual(['Falta el año de nacimiento.'])
    expect(falta({ situacion: undefined })).toEqual(['Falta la situación familiar: 1, 2 o 3.'])
    expect(falta({ situacion: 1 })).toHaveLength(1)
    expect(falta({ situacion: 1, hijos: [{ nacimiento: 1995, entero: true }] })).toHaveLength(1)
    expect(falta({ irregulares: eur(9000) })).toHaveLength(1)
    expect(falta({ ayuda: true })).toHaveLength(1)
    expect(falta({ mayores: [{ nacimiento: 1950, conviven: 0 }] })).toHaveLength(1)
  })
  it('sin los valores de ese año no se calcula: ni 2025 ni 2028', () => {
    expect(falta({}, '2025-12-31').length).toBeGreaterThan(3)
    expect(falta({}, '2028-01-31')).toContain('Falta el límite para no llevar retención (situación 3, 0 hijos) del 31/01/2028.')
    expect(falta({}, '2028-01-31').join(' ')).not.toContain('irpf_')
  })
})

describe('los pasos suman lo que enseñan', () => {
  it('en 2.000 casos al azar, y el tipo nunca sale del 0 al 47 %', () => {
    let s = 7
    const azar = (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n) }
    for (let i = 0; i < 2000; i++) {
      const hijos = Array.from({ length: azar(5) }, () => ({ nacimiento: 1998 + azar(29), entero: azar(2) === 0, discapacidad: ([null, null, null, '33', '65'] as const)[azar(5)] }))
      const mayores = Array.from({ length: azar(3) }, () => ({ nacimiento: 1935 + azar(30), conviven: 1 + azar(4), discapacidad: ([null, null, '33', '65'] as const)[azar(4)] }))
      const retribucion = 100 + azar(i % 3 ? 4000000 : 40000000)
      const r = sale({ retribucion, cotizaciones: Math.floor(retribucion * 0.065), nacimiento: 1945 + azar(60), situacion: azar(2) ? 3 : 2, hijos, mayores, alimentos: azar(4) ? 0 : azar(900000), vivienda: azar(4) === 0, pensionConyuge: azar(6) ? 0 : azar(600000) }, i % 2 ? '2026-03-31' : '2027-03-31')
      expect(suma(r.pasos.base)).toBe(r.base)
      expect(suma(r.pasos.minimo)).toBe(r.minimo)
      expect(suma(r.pasos.cuota)).toBe(r.cuota)
      expect(r.tipo).toBeGreaterThanOrEqual(0)
      expect(r.tipo).toBeLessThan(4700)
    }
  })
})
