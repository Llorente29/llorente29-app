// tests/conta/produccion/staging-de-cada-tanda.test.ts
//
// Cada tanda de producción de Sumied (supabase/produccion/tandas/sumied/<rama>/) tiene su tanda de staging
// (supabase/staging/tandas/sumied/<rama>.txt), o va en la de otra rama (EN_OTRA: la de la rama que la arregló
// después, porque el PR solo admite el <rama>.txt de su propia rama). Sin ella, lo que va a producción no entra nunca en staging-conta:
// staging se queda sin las tablas y funciones y la e2e falla contra una base que no es la de producción. Pasó con el
// E2 (#988, arreglado en el #1071) y con A01, A01b y A02 (#991, #999, #997). Una tanda de staging puede dejar fuera
// lo que es solo de datos de producción (eso lo decide cada una); aquí solo se exige que exista.

import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { lineas } from '../../../scripts/conta/staging-tanda.mjs'

const PROD = 'supabase/produccion/tandas/sumied'
const STAGING = 'supabase/staging/tandas/sumied'

// Su tanda de staging tiene otro nombre: ahí tienen que estar todas sus migraciones.
const EN_OTRA: Record<string, { en: string; porque: string }> = {
  'conta-e2-serie': { en: 'conta-e2-serie-staging', porque: 'la puso el #1071, desde su propia rama' },
  // A01, A01b y A02: las puso la rama que las arregló (#1075), juntas y en orden (la 0930 y la 1000 piden la 0900).
  'conta-a-importar-empresa': { en: 'conta-fix-trozos-y-tandas-staging', porque: 'la puso el #1075' },
  'conta-a-importar-progreso': { en: 'conta-fix-trozos-y-tandas-staging', porque: 'la puso el #1075, detrás de la 0900' },
  'conta-a-eliminar-empresa': { en: 'conta-fix-trozos-y-tandas-staging', porque: 'la puso el #1075, detrás de la 0900' },
}

// Sin tanda de staging, a propósito.
const SIN_STAGING: Record<string, string> = {
  heredada: 'lo de antes del C10 (23/10): su staging es el manifiesto cerrado supabase/staging/aplicar.txt',
  'conta-g02-limpieza-foodint':
    'solo borra datos de producción: las dos empresas de prueba de QBO dadas de alta por error en la cuenta de ' +
    'Foodint el 06/11, por sus ids y recuentos medidos en producción. En staging no existen (sin la cuenta de Foodint ' +
    'no hace nada; con otra, para por los recuentos), no crea tabla ni función que lea la app ni la e2e, y su ' +
    'public.conta_g02_copia en staging solo estorbaría a la vuelta atrás.',
}

const tandasDeProduccion = readdirSync(PROD).filter((d) => statSync(join(PROD, d)).isDirectory()).sort()
const staging = (n: string) => join(STAGING, `${n}.txt`)
const migraciones = (f: string) => lineas(readFileSync(f, 'utf8')).map((l: string) => l.replace(/^otra vez: /, '')).filter((l: string) => l.startsWith('supabase/migrations/'))

describe('cada tanda de producción de Sumied tiene su tanda de staging', () => {
  it('hay tandas de producción que mirar', () => {
    expect(tandasDeProduccion.length).toBeGreaterThan(100)
  })

  it('cada una: <rama>.txt en staging, o en las listas de abajo con su porqué', () => {
    const faltan = tandasDeProduccion.filter((d) => !existsSync(staging(d)) && !EN_OTRA[d] && !SIN_STAGING[d])
    expect(faltan, `sin ${STAGING}/<rama>.txt: ${faltan.join(', ')}. Añádela (como el #1071), o, si no debe ir a staging, ponla en SIN_STAGING con su porqué.`).toEqual([])
  })

  it('las que van en otra tanda: esa tanda existe y lleva todas sus migraciones', () => {
    for (const [d, { en }] of Object.entries(EN_OTRA)) {
      expect(existsSync(staging(en)), `${d} → ${en}`).toBe(true)
      const de = migraciones(join(PROD, d, 'aplicar.txt'))
      expect(de.length, d).toBeGreaterThan(0)
      const hay = new Set(migraciones(staging(en)))
      expect(de.filter((m: string) => !hay.has(m)), `${d}: le faltan en ${en}.txt`).toEqual([])
    }
  })

  it('la lista no se queda vieja: cada excepción es de una tanda que existe y que no tiene su propio <rama>.txt', () => {
    for (const d of [...Object.keys(EN_OTRA), ...Object.keys(SIN_STAGING)]) {
      expect(tandasDeProduccion, d).toContain(d)
      expect(existsSync(staging(d)), `${d} ya tiene ${staging(d)}: sácala de la lista`).toBe(false)
    }
    for (const [d, p] of Object.entries(SIN_STAGING)) expect(p.length, d).toBeGreaterThan(20)
  })
})
