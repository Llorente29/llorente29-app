// tests/unit/conta/useEmpresasFueraDeConta.test.ts
//
// Guarda: ninguna pieza que se monte fuera de contabilidad puede llamar a
// useEmpresas(), que lanza sin EmpresasProveedor y tira la pantalla entera
// (pasó con la ficha del proveedor abierta desde Cocina, por
// LineasDeSuLiquidacion). Se recorre el grafo de imports (solo los de valor:
// `import type` no monta nada) desde todo lo que está fuera de
// src/modules/conta, sin entrar por conta/module.tsx, que envuelve sus rutas en
// EmpresasProveedor. Las piezas compartidas usan useEmpresasSiHay().

import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, dirname, normalize, relative } from 'node:path'

const SRC = join(__dirname, '../../../src')
const CONTA = join(SRC, 'modules/conta')
const MODULO_CONTA = join(CONTA, 'module.tsx')
const DEFINICION = join(CONTA, 'empresa/contexto.ts')

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) return ficheros(p)
    return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : []
  })
}

function resolver(desde: string, spec: string): string | null {
  let base: string
  if (spec.startsWith('@/')) base = join(SRC, spec.slice(2))
  else if (spec.startsWith('.')) base = normalize(join(dirname(desde), spec))
  else return null
  for (const c of [base, `${base}.tsx`, `${base}.ts`, join(base, 'index.tsx'), join(base, 'index.ts')]) {
    if (existsSync(c) && statSync(c).isFile()) return c
  }
  return null
}

// import x from '…' · import { a, type B } from '…' · export { a } from '…' · import('…') — no «import type».
const IMPORTS = /(?:^|\n)\s*(import|export)\s+(?!type\s)[^'";]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g

function importsDeValor(f: string): string[] {
  const src = readFileSync(f, 'utf8')
  const fuera: string[] = []
  for (const m of src.matchAll(IMPORTS)) {
    const r = resolver(f, m[2] ?? m[3])
    if (r) fuera.push(r)
  }
  return fuera
}

describe('useEmpresas solo dentro de contabilidad', () => {
  it('nada que se monte fuera de conta llega a una pieza que llame a useEmpresas()', () => {
    const entradas = ficheros(SRC).filter((f) => !f.startsWith(CONTA + '/'))
    const padre = new Map<string, string | null>()
    const pila: Array<[string, string | null]> = entradas.map((f) => [f, null])
    while (pila.length) {
      const [f, p] = pila.pop()!
      if (padre.has(f)) continue
      padre.set(f, p)
      if (!/\.(ts|tsx)$/.test(f)) continue
      for (const i of importsDeValor(f)) if (i !== MODULO_CONTA) pila.push([i, f])
    }
    const malos = [...padre.keys()]
      .filter((f) => f !== DEFINICION && /\.(ts|tsx)$/.test(f) && /\buseEmpresas\(\)/.test(readFileSync(f, 'utf8')))
      .map((f) => {
        const cadena: string[] = []
        for (let x: string | null | undefined = f; x; x = padre.get(x)) cadena.push(relative(SRC, x))
        return cadena.join(' ← ')
      })
    expect(malos).toEqual([])
  })
})
