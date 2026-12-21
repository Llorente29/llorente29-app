// Separar Sumied de Folvy, paso 1 (20/12) · Un paquete por marca: con
// VITE_MARCA_FIJA el build fija la marca y su index.html principal. Sin la
// variable, lo de siempre. Una errata en el valor hace fallar el build.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { marcaFijaDelPaquete } from '@/marca/marcaFija'
import { indexDeMarcas } from '../../../../build/indexDeMarca'

describe('la marca fija del paquete', () => {
  it('sin variable (o vacía) no hay marca fija: decide el dominio, como hoy', () => {
    expect(marcaFijaDelPaquete(undefined)).toBeNull()
    expect(marcaFijaDelPaquete(null)).toBeNull()
    expect(marcaFijaDelPaquete('  ')).toBeNull()
  })
  it('una marca que existe se fija', () => {
    expect(marcaFijaDelPaquete('sumied')).toBe('sumied')
    expect(marcaFijaDelPaquete(' folvy ')).toBe('folvy')
  })
  it('una errata para el build, con las marcas que valen', () => {
    expect(() => marcaFijaDelPaquete('Sumied')).toThrow(/no es una marca.*sumied/)
  })
})

describe('el index.html principal del paquete', () => {
  function construir(env: Record<string, string>): { principal: string; sumied: string } {
    const dir = mkdtempSync(join(tmpdir(), 'marca-fija-'))
    try {
      writeFileSync(join(dir, 'index.html'), readFileSync('index.html', 'utf8'))
      const p = indexDeMarcas() as unknown as {
        configResolved: (c: unknown) => void
        writeBundle: () => void
      }
      p.configResolved({ build: { outDir: dir }, env })
      p.writeBundle()
      return {
        principal: readFileSync(join(dir, 'index.html'), 'utf8'),
        sumied: readFileSync(join(dir, 'marcas', 'sumied', 'index.html'), 'utf8'),
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  it('sin marca fija, el principal es el de Folvy, sin tocar', () => {
    const r = construir({})
    expect(r.principal).toBe(readFileSync('index.html', 'utf8'))
    expect(r.sumied).toContain('<title>Sumied</title>')
  })
  it('con VITE_MARCA_FIJA=sumied, el principal es el de Sumied y no dice «Folvy»', () => {
    const r = construir({ VITE_MARCA_FIJA: 'sumied' })
    expect(r.principal).toContain('<title>Sumied</title>')
    expect(r.principal).not.toMatch(/Folvy/i)
    expect(r.principal).toBe(r.sumied)
  })
  it('con VITE_MARCA_FIJA=folvy, el principal sigue siendo el de siempre', () => {
    expect(construir({ VITE_MARCA_FIJA: 'folvy' }).principal).toBe(readFileSync('index.html', 'utf8'))
  })
})
