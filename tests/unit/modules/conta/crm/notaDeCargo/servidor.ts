// tests/unit/modules/conta/crm/notaDeCargo/servidor.ts
//
// NC1 · Regla 31: la vista previa se mide con la MISMA vara que el servidor. Esto saca `calcular()` (y su ayudante
// `filas`) de _shared/cobro/calculoDelMes.ts, el de la edge function conta-cobro, TAL CUAL está escrito, lo traduce a JavaScript y lo ejecuta con
// las piezas de _shared/cobro de verdad. No es una copia: si alguien cambia `calcular()`, esta prueba corre el cambio.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript'
import { catalogoYAsignaciones } from '../../../../../../supabase/functions/_shared/cobro/datos'
import { claveDelRecibo, mesAnterior, prepararRecibo, type ReciboAnterior } from '../../../../../../supabase/functions/_shared/cobro/recibo'
import { facturaDelRecibo, type Fiscal } from '../../../../../../supabase/functions/_shared/cobro/factura'
import { gocardlessEnElMes, gocardlessLoCobra, mandatoParaCobrar, type SuscripcionGuardada } from '../../../../../../supabase/functions/_shared/cobro/gocardless'

type Fila = Record<string, unknown>
export type CalcularDelServidor = (d: Fila, empresa: string, mes: string, anteriores: Map<string, ReciboAnterior>, fiscal: Fiscal,
  suscripciones: Map<string, SuscripcionGuardada[]>) => { recibos: Fila[]; sinRecibo: Fila[] }

/** El trozo `function nombre(...) { ... }` de un fuente, contando llaves. */
function funcion(fuente: string, nombre: string): string {
  const ini = fuente.indexOf(`function ${nombre}(`)
  if (ini < 0) throw new Error(`No está la función ${nombre} en calculoDelMes.ts`)
  let i = fuente.indexOf('{', fuente.indexOf(')', ini))
  let n = 0
  for (; i < fuente.length; i++) {
    if (fuente[i] === '{') n++
    else if (fuente[i] === '}' && --n === 0) break
  }
  return fuente.slice(ini, i + 1)
}

export function calcularDelServidor(): CalcularDelServidor {
  const fuente = readFileSync(resolve(__dirname, '../../../../../../supabase/functions/_shared/cobro/calculoDelMes.ts'), 'utf8')
  const filas = /^const filas = .*$/m.exec(fuente)?.[0]
  if (!filas) throw new Error('No está el ayudante `filas` en calculoDelMes.ts')
  const js = ts.transpileModule(`${filas}\n${funcion(fuente, 'calcular')}`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText
  const crear = new Function('catalogoYAsignaciones', 'gocardlessEnElMes', 'gocardlessLoCobra', 'mesAnterior', 'prepararRecibo', 'mandatoParaCobrar', 'facturaDelRecibo', 'claveDelRecibo',
    `${js}\nreturn calcular`)
  return crear(catalogoYAsignaciones, gocardlessEnElMes, gocardlessLoCobra, mesAnterior, prepararRecibo, mandatoParaCobrar, facturaDelRecibo, claveDelRecibo) as CalcularDelServidor
}
