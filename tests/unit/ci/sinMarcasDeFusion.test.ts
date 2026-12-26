// tests/unit/ci/sinMarcasDeFusion.test.ts
//
// Ningún fichero del repositorio se queda con las marcas de una fusión a medias. El 26/12 (#1809) llegaron a main dentro de supabase/config.toml: el
// compilador no lo mira, y dejó sin desplegar cualquier edge function.
import { spawnSync } from 'node:child_process'
import { expect, it } from 'vitest'

it('no queda ninguna marca de conflicto', () => {
  const r = spawnSync('git', ['grep', '-nIE', '^(<{7}|>{7}) ', '--', '.'], { encoding: 'utf8' })
  expect(r.stdout.trim()).toBe('')
  expect(r.status).toBe(1) // 1: ha buscado y no hay ninguna
}, 30_000)
