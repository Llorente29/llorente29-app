// tests/conta/a01/progreso.test.ts
//
// A01b · Cómo va «Importación empresa» (Julio, 05/12 22:09): cada paso de la función en la fila de su fichero (en cola,
// leyendo, dando de alta, hecho, error), la barra de todo («Importando 3 de 12…»), los eventos que llegan a trozos y los
// lotes (una llamada por fichero: con 200, ninguna pasa del tiempo).

import { describe, expect, it } from 'vitest'
import {
  aplicarPaso, enLotes, ficherosParaImportar, filaEnCola, leerEventos, resumen, textoFila, type FilaImportacion, type Paso,
} from '@/modules/conta/administracion/progreso'

const F = 'CONC01455.zip'
const pasos = (fichero: string, ...ps: Omit<Paso, 'fichero'>[]) => ps.map((p) => ({ ...p, fichero }) as Paso)
const correr = (f: FilaImportacion, ps: Paso[]) => ps.reduce(aplicarPaso, f)

describe('A01b · una fila, paso a paso', () => {
  it('en cola → leyendo → dando de alta (por asientos) → hecho, y la barra solo sube', () => {
    let f = filaEnCola(F)
    expect([f.estado, f.pct, textoFila(f)]).toEqual(['en_cola', 0, 'En cola'])
    f = aplicarPaso(f, { fichero: F, fase: 'leyendo' })
    expect([f.estado, f.pct, textoFila(f)]).toEqual(['leyendo', 5, 'Leyendo…'])
    f = aplicarPaso(f, { fichero: F, fase: 'dando_de_alta', empresa: 'SIHANA LAEL SL', nif: 'B00000000', tipo: 'Contabilidad', asientos: 1200 })
    expect([f.estado, f.pct, f.empresa, textoFila(f)]).toEqual(['dando_de_alta', 20, 'SIHANA LAEL SL', 'Dando de alta…'])
    f = aplicarPaso(f, { fichero: F, fase: 'asientos', hechos: 400, total: 1200 })
    expect(f.pct).toBe(43)
    expect(textoFila(f)).toBe('Dando de alta · 400 de 1.200 asientos…')
    // Un paso que llega tarde no baja la barra.
    f = aplicarPaso(f, { fichero: F, fase: 'asientos', hechos: 200, total: 1200 })
    expect(f.pct).toBe(43)
    f = aplicarPaso(f, { fichero: F, fase: 'terceros' })
    expect(f.pct).toBe(92)
    f = aplicarPaso(f, { fichero: F, fase: 'fin', resultado: { fichero: F, ok: true, texto: 'Dada de alta, inactiva · 54 subcuentas · 0 asientos · 2024–2026', company_id: 'ca61' } })
    expect([f.estado, f.pct, f.ok, f.company_id, textoFila(f)]).toEqual(['hecho', 100, true, 'ca61', 'Dada de alta, inactiva · 54 subcuentas · 0 asientos · 2024–2026'])
  })

  it('sin asientos, dar de alta salta al 90 %; un error acaba en rojo con su frase', () => {
    const f = correr(filaEnCola(F), pasos(F, { fase: 'leyendo' }, { fase: 'asientos', hechos: 0, total: 0 } as never))
    expect(f.pct).toBe(90)
    const e = aplicarPaso(filaEnCola(F), { fichero: F, fase: 'fin', resultado: { fichero: F, ok: false, texto: 'Está en InterBase: vuelve a exportarla en SQLite.' } })
    expect([e.estado, e.pct, textoFila(e)]).toEqual(['error', 100, 'Está en InterBase: vuelve a exportarla en SQLite.'])
  })

  it('el paso de otro fichero no toca esta fila', () => {
    const f = filaEnCola(F)
    expect(aplicarPaso(f, { fichero: 'OTRO.zip', fase: 'leyendo' })).toBe(f)
  })
})

describe('A01b · la barra de todo', () => {
  const doce = Array.from({ length: 12 }, (_, i) => filaEnCola(`E${i}.zip`))
  it('mientras importa: «Importando 3 de 12…» con las hechas y los errores', () => {
    const filas = doce.map((f, i) => (i === 0 ? aplicarPaso(f, { fichero: f.fichero, fase: 'fin', resultado: { fichero: f.fichero, ok: true, texto: 'ok' } })
      : i === 1 ? aplicarPaso(f, { fichero: f.fichero, fase: 'fin', resultado: { fichero: f.fichero, ok: false, texto: 'no' } })
      : i === 2 ? aplicarPaso(f, { fichero: f.fichero, fase: 'leyendo' }) : f))
    const r = resumen(filas, true)
    expect(r.frase).toBe('Importando 3 de 12… · 1 dada de alta · 1 con error')
    expect([r.hechas, r.total, r.altas, r.errores]).toEqual([2, 12, 1, 1])
    expect(r.pct).toBe(Math.round(205 / 12))
  })
  it('antes, a medias y al acabar', () => {
    expect(resumen(doce, false).frase).toBe('12 ficheros por importar')
    const una = [aplicarPaso(filaEnCola(F), { fichero: F, fase: 'fin', resultado: { fichero: F, ok: true, texto: 'ok' } })]
    expect(resumen(una, false)).toMatchObject({ frase: '1 fichero · 1 dada de alta · 0 con error', pct: 100 })
    expect(resumen([...una, filaEnCola('B.zip')], false).frase).toBe('2 ficheros · 1 dada de alta · 0 con error · 1 sin importar')
    expect(resumen([], false).frase).toBe('')
  })
})

describe('A01b · los eventos de la función', () => {
  it('lee los enteros y guarda lo que llega a medias', () => {
    const a = 'data: {"fichero":"A.zip","fase":"leyendo"}\n\ndata: {"fichero":"A.zip","fa'
    const r1 = leerEventos(a)
    expect(r1.pasos).toEqual([{ fichero: 'A.zip', fase: 'leyendo' }])
    const r2 = leerEventos(r1.resto + 'se":"terceros"}\n\n')
    expect(r2.pasos).toEqual([{ fichero: 'A.zip', fase: 'terceros' }])
    expect(r2.resto).toBe('')
  })
  it('se salta lo que no entiende', () => {
    expect(leerEventos(': latido\n\ndata: no es json\n\ndata: {"x":1}\n\n').pasos).toEqual([])
  })
})

describe('A01b · lotes y ficheros', () => {
  const f = (name: string, size = 1000) => ({ name, size })
  it('con 200 ficheros, 200 llamadas de uno', () => {
    const ls = enLotes(Array.from({ length: 200 }, (_, i) => f(`C${i}.zip`)))
    expect(ls).toHaveLength(200)
    expect(ls.every((l) => l.length === 1)).toBe(true)
  })
  it('por tamaño: un lote no pasa de lo que cabe; uno grande va solo', () => {
    const ls = enLotes([f('a', 6), f('b', 6), f('c', 20), f('d', 1)], 10, 12)
    expect(ls.map((l) => l.map((x) => x.name))).toEqual([['a', 'b'], ['c'], ['d']])
  })
  it('solo .zip y sin repetir el mismo nombre', () => {
    expect(ficherosParaImportar([f('A.zip'), f('nota.txt'), f('a.ZIP'), f('B.zip')]).map((x) => x.name)).toEqual(['A.zip', 'B.zip'])
  })
})
