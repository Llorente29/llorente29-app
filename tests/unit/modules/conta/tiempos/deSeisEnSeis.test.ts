// tests/unit/modules/conta/tiempos/deSeisEnSeis.test.ts
//
// TIEMPOS (26/12) · Las lecturas de Facturas recibidas van a la vez, como mucho seis, y una que falla no corta las demás.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { deSeisEnSeis } from '@/modules/conta/lib/deSeisEnSeis'

describe('deSeisEnSeis', () => {
  it('hace todas, una vez cada una, y nunca más de seis a la vez', async () => {
    let vivas = 0; let tope = 0; const hechas: number[] = []
    await deSeisEnSeis(Array.from({ length: 20 }, (_, i) => async () => {
      vivas++; tope = Math.max(tope, vivas)
      await new Promise((r) => setTimeout(r, 1))
      hechas.push(i); vivas--
    }))
    expect(tope).toBe(6)
    expect(hechas.sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i))
  })
  it('una que falla no corta las demás ni se propaga', async () => {
    const hechas: number[] = []
    await deSeisEnSeis([async () => { throw new Error('la red') }, async () => { hechas.push(1) }, async () => { hechas.push(2) }])
    expect(hechas).toEqual([1, 2])
  })
  it('sin nada que leer, acaba', async () => { await expect(deSeisEnSeis([])).resolves.toBeUndefined() })
})

describe('Facturas recibidas mira solo lo que está por revisar', () => {
  it('leerParaValidar pide la propuesta de sus facturas, no la de todo el periodo', () => {
    const s = readFileSync('src/modules/conta/documentos/paraValidarService.ts', 'utf8')
    expect(s).toContain('verPropuestasFacturas(accountId, companyId, desde, hasta, ids, loComun)')
  })
})
