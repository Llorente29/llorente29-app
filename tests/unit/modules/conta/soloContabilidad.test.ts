// Separar Sumied de Folvy (20/12) · El paquete de Sumied deja fuera piezas de
// hostelería (build/soloContabilidad.ts). Cada pieza existe, es de un módulo
// que la contabilidad no alcanza y sustituye lo que exporta el original.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PIEZAS_FUERA, piezaFuera } from '../../../../build/soloContabilidad'
import { MODULOS_SOLO_FOLVY } from '../../../../scripts/vercel/saltar-build.mjs'
import { moduleRegistry } from '@/shell/moduleRegistry'

/** Los ficheros que alcanza la contabilidad por sus imports, directos e indirectos. */
function alcanzadosDesdeConta(): Set<string> {
  const ext = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
  const resolver = (desde: string, spec: string): string | null => {
    const base = spec.startsWith('@/') ? join('src', spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(desde), spec) : null
    if (!base) return null
    for (const e of ext) if (existsSync(base + e) && statSync(base + e).isFile()) return resolve(base + e)
    return null
  }
  const todos = (d: string): string[] => readdirSync(d).flatMap((n) => {
    const p = join(d, n)
    return statSync(p).isDirectory() ? todos(p) : /\.(ts|tsx)$/.test(n) ? [resolve(p)] : []
  })
  const pila = todos('src/modules/conta')
  const visto = new Set(pila)
  const re = /(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g
  while (pila.length) {
    const f = pila.pop() as string
    for (const m of readFileSync(f, 'utf8').matchAll(re)) {
      const p = resolver(f, m[1] ?? m[2])
      if (p && !visto.has(p)) { visto.add(p); pila.push(p) }
    }
  }
  return visto
}

describe('las piezas que el paquete de Sumied deja fuera', () => {
  const rutas = Object.keys(PIEZAS_FUERA)
  it('cada una existe y es de un módulo solo de Folvy, o es la entrada del registro de uno que la contabilidad no importa', () => {
    for (const r of rutas) {
      expect(existsSync(join('src', r)), r).toBe(true)
      if (!MODULOS_SOLO_FOLVY.includes(r.split('/')[1])) {
        expect(r, r).toMatch(/^modules\/[^/]+\/module\.tsx$/)
        expect(alcanzadosDesdeConta().has(resolve('src', r)), r).toBe(false)
      }
    }
  })
  it('con una marca de solo contabilidad, el shell no sale de /conta (por eso el registro puede venir vacío)', () => {
    expect(readFileSync('src/shell/Shell.tsx', 'utf8')).toMatch(/if \(\(MARCA\.soloContabilidad \|\| soloContabilidad\) && moduleBasePath !== 'conta'\) \{\s*return <Navigate to="\/conta\/inicio" replace \/>/)
  })
  it('la sustituta exporta lo mismo que el original', () => {
    for (const r of rutas) {
      const original = readFileSync(join('src', r), 'utf8')
      const nombres = [...PIEZAS_FUERA[r].matchAll(/export (?:const|function) (\w+)/g)].map((m) => m[1])
      for (const n of nombres) expect(original, `${r} · ${n}`).toMatch(new RegExp(`export (const|function) ${n}\\b`))
      if (/export default/.test(PIEZAS_FUERA[r])) expect(original, r).toMatch(/export default/)
    }
  })
  it('reconoce el fichero resuelto, con o sin consulta, y nada más', () => {
    const src = resolve('src')
    expect(piezaFuera(join(src, 'modules/pos/TpvSaleRoute.tsx'), src)).toBe('modules/pos/TpvSaleRoute.tsx')
    expect(piezaFuera(join(src, 'modules/pos/TpvSaleRoute.tsx') + '?v=1', src)).toBe('modules/pos/TpvSaleRoute.tsx')
    expect(piezaFuera(join(src, 'modules/conta/module.tsx'), src)).toBeNull()
    expect(piezaFuera('/otro/src/modules/pos/TpvSaleRoute.tsx', src)).toBeNull()
  })
})

describe('el registro del shell, en el paquete de siempre', () => {
  it('sigue con sus diez módulos: no quita ninguno', () => {
    expect(moduleRegistry.map((m) => m.id)).toHaveLength(10)
    expect(moduleRegistry.every((m) => m !== undefined)).toBe(true)
  })
})
