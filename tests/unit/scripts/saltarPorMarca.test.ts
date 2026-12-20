// Separar Sumied de Folvy (20/12, plan N5 paso 4) · El paquete de Sumied se
// salta un commit que solo toca módulos de hostelería. La lista de esos
// módulos se comprueba contra los imports reales: si la contabilidad empieza a
// importar uno (aunque sea a través de otro), esta prueba falla.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MODULOS_SOLO_FOLVY, esSoloFolvy, saltarPorMarca } from '../../../scripts/vercel/saltar-build.mjs'

describe('saltar el build del paquete de Sumied', () => {
  const soloFolvy = ['src/modules/pos/Caja.tsx', 'src/modules/kds/services/x.ts']
  it('sin marca fija (folvy-app) no se salta nunca', () => {
    expect(saltarPorMarca({ marcaFija: undefined, ficheros: soloFolvy })).toBe(false)
    expect(saltarPorMarca({ marcaFija: 'folvy', ficheros: soloFolvy })).toBe(false)
  })
  it('con Sumied, se salta si todo es de módulos solo de Folvy', () => {
    expect(saltarPorMarca({ marcaFija: 'sumied', ficheros: soloFolvy })).toBe(true)
  })
  it('basta un fichero común o de la contabilidad para construir', () => {
    expect(saltarPorMarca({ marcaFija: 'sumied', ficheros: [...soloFolvy, 'src/modules/conta/x.ts'] })).toBe(false)
    expect(saltarPorMarca({ marcaFija: 'sumied', ficheros: [...soloFolvy, 'package.json'] })).toBe(false)
    expect(saltarPorMarca({ marcaFija: 'sumied', ficheros: [...soloFolvy, 'src/shell/Shell.tsx'] })).toBe(false)
  })
  it('el module.tsx de un módulo cuenta como común; sin ficheros, se construye', () => {
    expect(esSoloFolvy('src/modules/pos/module.tsx')).toBe(false)
    expect(saltarPorMarca({ marcaFija: 'sumied', ficheros: [] })).toBe(false)
  })
})

describe('la contabilidad no alcanza ningún módulo de la lista', () => {
  const ext = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
  const resolver = (desde: string, spec: string): string | null => {
    const base = spec.startsWith('@/') ? join('src', spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(desde), spec) : null
    if (!base) return null
    for (const e of ext) if (existsSync(base + e) && statSync(base + e).isFile()) return resolve(base + e)
    return null
  }
  const ficheros = (d: string): string[] => readdirSync(d).flatMap((n) => {
    const p = join(d, n)
    return statSync(p).isDirectory() ? ficheros(p) : /\.(ts|tsx)$/.test(n) ? [resolve(p)] : []
  })
  it('recorriendo sus imports, directos e indirectos', () => {
    const pila = ficheros('src/modules/conta')
    const visto = new Set(pila)
    const re = /(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g
    while (pila.length) {
      const f = pila.pop() as string
      for (const m of readFileSync(f, 'utf8').matchAll(re)) {
        const p = resolver(f, m[1] ?? m[2])
        if (p && !visto.has(p)) { visto.add(p); pila.push(p) }
      }
    }
    const raiz = resolve('src/modules') + '/'
    const alcanzados = new Set([...visto].filter((p) => p.startsWith(raiz)).map((p) => p.slice(raiz.length).split('/')[0]))
    expect(alcanzados.has('conta')).toBe(true)
    expect(MODULOS_SOLO_FOLVY.filter((m) => alcanzados.has(m))).toEqual([])
    for (const m of MODULOS_SOLO_FOLVY) expect(existsSync(join('src/modules', m))).toBe(true)
  })
})
