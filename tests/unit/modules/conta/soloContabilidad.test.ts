// Separar Sumied de Folvy (20/12) · El paquete de Sumied deja fuera piezas de
// hostelería (build/soloContabilidad.ts). Cada pieza existe, es de un módulo
// que la contabilidad no alcanza y sustituye lo que exporta el original.
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PIEZAS_FUERA, piezaFuera } from '../../../../build/soloContabilidad'
import { MODULOS_SOLO_FOLVY } from '../../../../scripts/vercel/saltar-build.mjs'
import { moduleRegistry } from '@/shell/moduleRegistry'

describe('las piezas que el paquete de Sumied deja fuera', () => {
  const rutas = Object.keys(PIEZAS_FUERA)
  it('cada una existe y es de un módulo solo de Folvy', () => {
    for (const r of rutas) {
      expect(existsSync(join('src', r)), r).toBe(true)
      expect(MODULOS_SOLO_FOLVY, r).toContain(r.split('/')[1])
    }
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
