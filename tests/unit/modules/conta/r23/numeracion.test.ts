// tests/unit/modules/conta/r23/numeracion.test.ts
//
// R23 · PR 1 · La numeración de QBO cuando factura Sumied: el número siguiente, Cegid por delante para la emisión y «De la …
// a la …». Datos inventados (T11). Que dos emisiones a la vez no repiten número lo prueba la base (el contador), en la prueba
// de staging (20261128_r23_facturar_con_sumied_prueba.sql, paso 4) y con dos conexiones a la vez en la base local.

import { describe, expect, it } from 'vitest'
import { deLaALa, deLaBase, numeroQbo, puedeEmitir } from '@/modules/conta/gestoria/r23/numeracion'

const base = (encendido: boolean, s1: { cegid: number; sumied: number | null }) => deLaBase({
  encendido, desde: encendido ? '2026-11-28' : null, quien: 'Prueba', cuando: '2026-11-28T10:00:00Z', ejercicio: 2026, cegid_leido_at: null,
  series: [
    { serie: '1', ultimo_cegid: s1.cegid, ultimo_sumied: s1.sumied, siguiente: (s1.sumied ?? s1.cegid) + 1, siguiente_texto: `2026/1/${(s1.sumied ?? s1.cegid) + 1}`,
      con_formato: true, cegid_por_delante: s1.sumied !== null && s1.cegid > s1.sumied },
    { serie: '2', ultimo_cegid: 36, ultimo_sumied: 36, siguiente: 37, siguiente_texto: '2026/2/37', con_formato: true, cegid_por_delante: false },
  ],
})

describe('la numeración de QBO en Sumied', () => {
  it('el número siguiente es el último de Cegid + 1, con el formato año/serie/número', () => {
    const n = base(true, { cegid: 2749, sumied: 2749 })
    expect(n.series.map((s) => s.siguienteTexto)).toEqual(['2026/1/2750', '2026/2/37'])
    expect(numeroQbo(2026, '1', 2750)).toBe('2026/1/2750')
    expect(puedeEmitir(n, '1')).toEqual({ puede: true, porque: null })
  })
  it('si Cegid tiene un número mayor que el que espera Sumied, no se emite y se dice por qué', () => {
    const n = base(true, { cegid: 2752, sumied: 2749 })
    const r = puedeEmitir(n, '1')
    expect(r.puede).toBe(false)
    expect(r.porque).toContain('2026/1/2752')
    expect(r.porque).toContain('2026/1/2750')
    expect(puedeEmitir(n, '2').puede).toBe(true)
  })
  it('apagado, no emite Sumied', () => {
    expect(puedeEmitir(base(false, { cegid: 2749, sumied: null }), '1')).toEqual({ puede: false, porque: 'Factura Cegid: «Facturar con Sumied» está apagado.' })
  })
  it('una serie que no está, tampoco', () => {
    expect(puedeEmitir(base(true, { cegid: 2749, sumied: 2749 }), '7').puede).toBe(false)
  })
  it('la primera y la última numeración de un lote', () => {
    const n = base(true, { cegid: 2749, sumied: 2749 })
    expect(deLaALa(n, '1', 187)).toBe('De la 2026/1/2750 a la 2026/1/2936')
    expect(deLaALa(n, '1', 1)).toBe('La 2026/1/2750')
    expect(deLaALa(n, '1', 0)).toBeNull()
  })
})
