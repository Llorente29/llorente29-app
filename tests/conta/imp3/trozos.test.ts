// tests/conta/imp3/trozos.test.ts
//
// IMP3 · Los libros por trozos: el plan, el texto de cada trozo, lo que devuelve la base sumado trozo a trozo, y que leer un
// libro en trozos da EXACTAMENTE lo mismo que leerlo de una vez (librosDelFichero, la del IMP2) y que la comprobación, leyendo
// solo la clave y el total. Tablas INVENTADAS con la forma de ERP10 (T11): el fichero de verdad se pasa en local con
// supabase/conta/imp3/importar-local.ts.

import { describe, expect, it } from 'vitest'
import { comprobar, documentosDelFichero, librosDeFilas, librosDelFichero, tercerosDelFichero, type T } from '../../../supabase/functions/_shared/erp10Libros'
import { juntarAvisos, planDeTrozos, sumarTraido, textoParado, textosTraido, textoTrozo, traidoVacio } from '../../../supabase/functions/_shared/erp10Trozos'

/** Una emitida inventada: año, actividad, número y total (base al 21 %). */
const emitida = (ANO: number, NUM: number, TOT: number, extra: Record<string, unknown> = {}) =>
  ({ ANO, EMP: 1, ACT: 1, NUM, FEC: ANO * 10000 + 315, CLI: 1, NUMFAC: `${ANO}/1/${NUM}`, BAS1: Math.round((TOT / 1.21) * 100) / 100, IVA1: 21, CUO1: Math.round((TOT - TOT / 1.21) * 100) / 100, TOT, ING: '01', IMPI1: Math.round((TOT / 1.21) * 100) / 100, ...extra })

const TABLAS: Record<string, Record<string, unknown>[]> = {
  '002': [{ COD: 1, NOM: 'ACTIVIDAD DE EJEMPLO', EPI: '849.5', TIP: 1, FECINI: 20180101, FECFIN: 0, GRUING: '01', GRUGAS: '01' }],
  '111': [{ COD: 1, NOM: 'CLIENTE DE EJEMPLO SA', NIF: 'A00000003' }],
  '112': [{ COD: 1, NOM: 'PROVEEDOR DE EJEMPLO SL', NIF: 'B00000001' }],
  // 23 emitidas de tres años, sin ordenar (el trozo las lee en el orden de la clave) y una sin número (fuera, con su porqué).
  '009': [...[2021, 2019, 2020].flatMap((a) => Array.from({ length: 7 }, (_, i) => emitida(a, 7 - i, 10 + i))), emitida(2022, 1, 50), emitida(2022, 2, 60), { ...emitida(2022, 0, 5) }],
  '010': [
    { ANO: 2020, ACT: 1, NUM: 1, FEC: 20200210, PRO: 1, NUMFAC: 'F-1', BAS1: 40, IVA1: 21, CUO1: 8.4, TOT: 48.4, GAS: '14', IMPG1: 40 },
    { ANO: 2020, ACT: 1, NUM: 2, FEC: 20200310, PRO: 1, NUMFAC: 'F-2', BAS1: 10, IVA1: 21, CUO1: 2.1, BAS5: 10, IVA5: 10, CUO5: 1, TOT: 23.1, GAS: '14', IMPG1: 20 },
  ],
  '019': [{ ANO: 2020, ACT: 1, NUM: 1, TIPGAS: '08', IMP: 85.71, FEC: 20200428, PRO: 1, IMP1: 85.71 }],
  '024': [{ ANO: 2020, ACT: 1, NUM: 1, TIPING: '07', IMP: 30, FEC: 20200501, CLI: 1, IMP1: 30 }],
  // Un pago de la 040 (TIP 4) pone la fecha de pago al otro gasto; uno de otro tipo no se aplica y se cuenta.
  '040': [{ TIP: 4, ANO: 2020, ACT: 1, NUM: 1, FECPAG: 20200430, IMPPAG: 85.71 }, { TIP: 2, ANO: 2020, ACT: 1, NUM: 9, FECPAG: 20200430, IMPPAG: 1 }],
}
const orden = (a: Record<string, unknown>, b: Record<string, unknown>) => Number(a.ANO) - Number(b.ANO) || Number(a.ACT) - Number(b.ACT) || Number(a.NUM) - Number(b.NUM)
/** Como la consulta del .SDB: solo las columnas pedidas. */
const t: T = (n, columnas) => (TABLAS[n] ?? []).map((r) => (columnas ? Object.fromEntries(columnas.filter((c) => c in r).map((c) => [c, r[c]])) : { ...r }))
/** Un trozo de un libro, como consultaSdb.trozo: en el orden de la clave. */
const trozo = (n: string, desde: number, filas: number) => [...(TABLAS[n] ?? [])].sort(orden).slice(desde, desde + filas)

describe('IMP3 · el plan de trozos', () => {
  it('parte cada libro en trozos de N filas, en el orden recibidas, otros gastos, emitidas, otros ingresos', () => {
    const p = planDeTrozos({ emitida: 21176, recibida: 1246, otro_gasto: 760, otro_ingreso: 9 }, 500)
    expect(p.filter((x) => x.libro === 'emitida')).toHaveLength(43)
    expect(p.filter((x) => x.libro === 'recibida')).toHaveLength(3)
    expect(p.map((x) => x.libro).filter((l, i, xs) => xs.indexOf(l) === i)).toEqual(['recibida', 'otro_gasto', 'emitida', 'otro_ingreso'])
    // Cada fila en un trozo y solo en uno.
    for (const libro of ['emitida', 'recibida', 'otro_gasto', 'otro_ingreso'] as const) {
      const xs = p.filter((x) => x.libro === libro)
      expect(xs.reduce((s, x) => s + x.filas, 0)).toBe({ emitida: 21176, recibida: 1246, otro_gasto: 760, otro_ingreso: 9 }[libro])
      xs.forEach((x, i) => expect(x.desde).toBe(i * 500))
    }
    expect(planDeTrozos({}, 500)).toEqual([])
    // El doble de fichero: el doble de trozos del mismo tamaño (cada llamada gasta lo mismo).
    expect(planDeTrozos({ emitida: 42352 }, 500)).toHaveLength(85)
  })

  it('dice cada trozo en palabras de oficina, y dónde se ha parado', () => {
    expect(textoTrozo({ libro: 'emitida', desde: 2000, filas: 500 }, 4, 43, [2019, 2020, 2019])).toBe('Facturas emitidas de 2019 a 2020 · trozo 5 de 43')
    expect(textoTrozo({ libro: 'otro_gasto', desde: 0, filas: 9 }, 0, 1, [2021])).toBe('Otros gastos de 2021 · trozo 1 de 1')
    expect(textoParado('Facturas emitidas de 2021 · trozo 20 de 49', 'la función no ha contestado'))
      .toBe('Se ha parado en «Facturas emitidas de 2021 · trozo 20 de 49» (la función no ha contestado). Lo ya importado se queda y no se duplica: pulsa «Importar» para seguir desde ahí.')
  })
})

describe('IMP3 · un libro en trozos da lo mismo que de una vez', () => {
  it('las emitidas en trozos de 4 = las de librosDelFichero, y lo que va fuera, igual', () => {
    const entero = librosDelFichero(t)
    const ter = tercerosDelFichero(t)
    const n = TABLAS['009'].length
    const porTrozos = planDeTrozos({ emitida: n }, 4).map((x) => librosDeFilas('emitida', trozo('009', x.desde, x.filas), ter))
    const emitidas = porTrozos.flatMap((x) => x.emitidas)
    const clave = (e: { ejercicio: number; actividad: number; numero: number }) => `${e.ejercicio}/${e.actividad}/${e.numero}`
    expect(emitidas.map(clave).sort()).toEqual(entero.emitidas.map(clave).sort())
    expect(new Set(emitidas.map(clave)).size).toBe(emitidas.length) // ninguna dos veces
    const porClave = new Map(entero.emitidas.map((e) => [clave(e), e]))
    for (const e of emitidas) expect(e).toEqual(porClave.get(clave(e)))
    expect(porTrozos.flatMap((x) => x.fuera)).toEqual(entero.fuera.filter((f) => f.libro === 'emitida'))
  })

  it('los otros gastos de un trozo llevan la fecha de pago de la 040, como de una vez', () => {
    const x = librosDeFilas('otro_gasto', trozo('019', 0, 10), tercerosDelFichero(t), t('040'))
    expect(x.otrosGastos[0].pagada).toBe('2020-04-30')
    expect(librosDelFichero(t).otrosGastos[0].pagada).toBe('2020-04-30')
    expect(librosDelFichero(t).pagos).toEqual({ aplicados: 1, sinAplicar: { 2: 1 } })
  })

  it('la comprobación lee solo la clave y el total, y da los mismos documentos', () => {
    const entero = librosDelFichero(t)
    const solo = documentosDelFichero(t)
    expect(solo.documentos).toEqual(entero.documentos)
    expect(solo.fuera).toEqual(entero.fuera.filter((f) => !f.clave))
  })

  it('la comprobación encuentra el porqué de cada documento sin recorrer los avisos uno a uno', () => {
    const docs = documentosDelFichero(t).documentos
    const avisos = ['Emitida n.º 3 del 2019 (actividad 1): el grupo de ingresos «99» no existe; no entra.', 'Actividad 7 de ERP10: 2 documentos no entran porque esa actividad no está atada a ninguna de Sumied.']
    const c = comprobar(docs, [], [], avisos)
    const faltan = c.lineas.flatMap((l) => l.faltan)
    expect(faltan.find((f) => f.numero === 'n.º 3 del 2019, actividad 1')?.porque).toBe('el grupo de ingresos «99» no existe; no entra')
    expect(faltan.find((f) => f.numero === 'n.º 4 del 2019, actividad 1')?.porque).toBe('no está en Sumied y no se sabe por qué')
  })
})

describe('IMP3 · lo traído, sumado trozo a trozo', () => {
  it('suma lo que devuelve la base de cada trozo y lo dice con las frases de siempre', () => {
    let a = traidoVacio()
    a = sumarTraido(a, 'gastos', { recibidas: { nuevas: 2, casadas: 1, ya: 0, no_entran: 1 }, otros: { nuevos: 1, casados: 0, ya: 0, no_entran: 0 }, actividades: { documentos_sin_atar: 0 }, por_ejercicio: { 2020: { recibidas_nuevas: 2 } } })
    a = sumarTraido(a, 'ingresos', { emitidas: { nuevas: 500, casadas: 0, ya: 0, no_entran: 0 }, otros: {}, documentos_sin_atar: 0, por_ejercicio: { 2021: { emitidas_nuevas: 500 } } })
    a = sumarTraido(a, 'ingresos', { emitidas: { nuevas: 441, casadas: 59, ya: 0, no_entran: 4 }, otros: { nuevos: 7, no_entran: 2 }, documentos_sin_atar: 0, por_ejercicio: { 2021: { emitidas_nuevas: 441 }, 2026: { emitidas_casadas: 59 } } })
    expect(a.trozos).toBe(3)
    expect(a.emitidas).toEqual({ nuevas: 941, casadas: 59, ya: 0, no_entran: 4 })
    expect(a.por_ejercicio['2021']).toEqual({ emitidas_nuevas: 941 })
    expect(textosTraido(a)).toEqual([
      'Traídas 3 facturas recibidas (1 ya estaba en Sumied: guardadas con lo de ERP10, sin duplicar) y 1 otro gasto. No entra: 1 (abajo, por qué).',
      'Traídas 1000 facturas emitidas (59 ya estaban emitidas en Sumied: no se duplican) y 7 otros ingresos. No entran: 6 (abajo, por qué).',
    ])
  })

  it('una segunda importación (o un trozo repetido) dice que ya estaba, no lo cuenta como nuevo', () => {
    const a = sumarTraido(traidoVacio(), 'ingresos', { emitidas: { nuevas: 0, casadas: 0, ya: 500, no_entran: 0 }, otros: {}, documentos_sin_atar: 0 })
    expect(textosTraido(a)).toEqual(['Traídas 0 facturas emitidas y 0 otros ingresos. Ya traído antes: 500.'])
  })

  it('los avisos no se repiten entre trozos y tienen tope', () => {
    const x = juntarAvisos(['Actividad 3 de ERP10: 4 documentos no entran porque…'], ['Actividad 3 de ERP10: 4 documentos no entran porque…', 'Emitida n.º 1 del 2020 (actividad 1): …'])
    expect(x).toHaveLength(2)
    expect(juntarAvisos([], Array.from({ length: 10 }, (_, i) => `a${i}`), 3)).toEqual(['a0', 'a1', 'a2'])
  })
})

import { aplicarPaso, filaEnCola, resumen, textoFila } from '../../../src/modules/conta/administracion/progreso'

describe('IMP3 · lo que dice la fila', () => {
  it('cada trozo mueve la barra y dice cuál va; si se para, lo dice y «Importar» sigue habilitado', () => {
    let f = filaEnCola('E.zip')
    f = aplicarPaso(f, { fichero: 'E.zip', fase: 'trozo', trozo: 4, trozos: 43, texto: 'Facturas emitidas de 2019 a 2020 · trozo 5 de 43' })
    expect(textoFila(f)).toBe('Facturas emitidas de 2019 a 2020 · trozo 5 de 43…')
    expect(f.pct).toBe(36)
    f = aplicarPaso(f, { fichero: 'E.zip', fase: 'parado', texto: textoParado('Facturas emitidas de 2019 a 2020 · trozo 5 de 43', 'la función no ha contestado'), reanudar: { fase: 'libros', trozo: 4, estado: {} } })
    expect(f.estado).toBe('parado')
    expect(textoFila(f)).toMatch(/^Se ha parado en «Facturas emitidas de 2019 a 2020 · trozo 5 de 43»/)
    const r = resumen([f, { ...filaEnCola('B.zip'), estado: 'hecho' }], false)
    expect(r.hechas).toBe(1) // la parada no cuenta como hecha: el botón «Importar» sigue encendido
    expect(r.frase).toBe('2 ficheros · 1 dada de alta · 0 con error · 1 parada: pulsa «Importar» para seguir')
    // Sola (la única fila, parada): lo dice igual, no «por importar» (lo cazó la e2e del IMP3 el 14/12).
    expect(resumen([f], false).frase).toBe('1 fichero · 0 dadas de alta · 0 con error · 1 parada: pulsa «Importar» para seguir')
    // Al seguir, el primer trozo que llega la vuelve a poner en marcha.
    f = aplicarPaso(f, { fichero: 'E.zip', fase: 'trozo', trozo: 5, trozos: 43, texto: 'Facturas emitidas de 2020 · trozo 6 de 43' })
    expect(f.estado).toBe('dando_de_alta')
    expect(f.reanudar).toBeUndefined()
  })
})
