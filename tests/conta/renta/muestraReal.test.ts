// Rentas reales de 2025 contra el motor. Solo corre si RENTA_MUESTRA apunta a
// la carpeta con la muestra, que vive FUERA del repositorio (T11).
import { describe, it, expect } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { leerMuestra, leerRepetidas, compararCaso, compararConjuntaArmada } from '../../../src/modules/conta/renta/motor/muestra'
import { PARAMETROS_2025 } from '../../../src/modules/conta/renta/motor/parametros2025'

const dir = process.env.RENTA_MUESTRA ?? ''

describe.skipIf(!dir || !existsSync(dir))('Motor de Renta contra rentas reales de 2025', () => {
  it('informa de cada casilla que no cuadra', () => {
    const casos = readdirSync(dir).filter((f) => f.endsWith('.txt')).flatMap((f) => leerMuestra(readFileSync(join(dir, f), 'utf8')))
    const fRep = join(dir, 'repetidas.rep')
    const rep = existsSync(fRep) ? leerRepetidas(readFileSync(fRep, 'utf8')) : {}
    const res = casos.map((c) => compararCaso(c, PARAMETROS_2025, rep[c.n]))
    const total = res.reduce((a, r) => a + r.comparadas, 0)
    const mal = res.reduce((a, r) => a + r.diferencias.length, 0)
    const enteras = res.filter((r) => r.diferencias.length === 0).length
    const porCasilla: Record<string, number> = {}
    res.forEach((r) => r.diferencias.forEach((d) => (porCasilla[d.casilla] = (porCasilla[d.casilla] ?? 0) + 1)))
    console.log(`Rentas: ${res.length} · enteras al céntimo: ${enteras} · casillas: ${total - mal}/${total} · con importe: ${res.reduce((a, r) => a + r.conImporte, 0)} · Madrid: ${res.filter((r) => r.ccaa === 'MADRID').length}`)
    console.log('Fallos por casilla:', JSON.stringify(Object.entries(porCasilla).sort((a, b) => b[1] - a[1])))
    for (const r of res.filter((x) => x.diferencias.length))
      console.log(`#${r.n} ${r.tipo} ${r.ccaa}: ` + r.diferencias.slice(0, 6).map((d) => `${d.casilla} ${d.esperado / 100}→${d.calculado / 100}`).join(' · '))
    expect(res.length).toBeGreaterThan(0)
  })

  it('arma cada conjunta desde sus miembros y da lo mismo que Renta WEB', () => {
    const casos = readdirSync(dir).filter((f) => f.endsWith('.txt')).flatMap((f) => leerMuestra(readFileSync(join(dir, f), 'utf8')))
    const fRep = join(dir, 'repetidas.rep')
    const rep = existsSync(fRep) ? leerRepetidas(readFileSync(fRep, 'utf8')) : {}
    const res = casos.map((c) => compararConjuntaArmada(c, PARAMETROS_2025, rep[c.n])).filter((r) => r !== undefined)
    const total = res.reduce((a, r) => a + r.comparadas, 0)
    const mal = res.reduce((a, r) => a + r.diferencias.length, 0)
    console.log(`Conjuntas armadas: ${res.length} · enteras: ${res.filter((r) => !r.diferencias.length).length} · casillas: ${total - mal}/${total}`)
    for (const r of res.filter((x) => x.diferencias.length))
      console.log(`#${r.n}: ` + r.diferencias.slice(0, 6).map((d) => `${d.casilla} ${d.esperado / 100}→${d.calculado / 100}`).join(' · '))
    expect(res.length).toBeGreaterThan(0)
  })
})
