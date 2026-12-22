// 22/12 · Julio: «¿Los menús estarán los que había antes? ¿Algo se puede perder?». Todo lo que el menú de antes enseña (el mapa
// único de pantallas) tiene su entrada en la cinta y lo encuentra «Buscar todo», en cada tipo de empresa. Una pantalla nueva
// con botón en el mapa y sin sitio en la cinta pone esta prueba en rojo: se le da un botón o una línea del «Más» en mapaCinta.ts.

import { describe, expect, it } from 'vitest'
import { rutaConta } from '@/config/navegacion'
import { gruposQueSalen, rutasDelMenuDeAntes } from '@/modules/conta/cinta360/queSale'
import { MODULOS_CINTA } from '@/modules/conta/cinta360/mapaCinta'
import type { Contexto } from '@/modules/conta/mapa/condiciones'
import { TODAS_LAS_PANTALLAS } from '@/modules/conta/mapa/vistas'
import { opciones } from '@/modules/conta/marco/nuevo/buscar'

const TODOS = new Set(['conta_facturacion', 'conta_laboral', 'conta_impuestos'])
const base: Contexto = { hosteleria: false, diez: false, interruptores: TODOS }
const EMPRESAS: Record<string, Contexto> = {
  'una sociedad': base,
  'sin Laboral ni Impuestos': { ...base, interruptores: new Set() },
  'un autónomo en estimación': { ...base, estimacion: true },
  'un autónomo sin interruptores': { ...base, estimacion: true, interruptores: new Set() },
  'un restaurante con Diez': { ...base, hosteleria: true, diez: true },
  'un restaurante en estimación con Diez': { ...base, hosteleria: true, diez: true, estimacion: true },
  'la gestoría, con todo': { ...base, gestoria: true, asesoria: true, crm: true, renta: true, erp10: true, demo: true, ventasPorDia: true },
  'la asesoría con un cliente autónomo': { ...base, asesoria: true, crm: true, renta: true, erp10: true, estimacion: true },
}

describe.each(Object.entries(EMPRESAS))('Cinta · nada del menú de antes se pierde · %s', (_, ctx) => {
  const enLaCinta = new Set(MODULOS_CINTA.flatMap((m) => gruposQueSalen(m, ctx)).flatMap((g) => [...g.botones, ...(g.mas ?? [])]).map((x) => x.ruta))

  it('cada pantalla del menú de antes tiene su entrada en la cinta', () => {
    expect([...rutasDelMenuDeAntes(ctx)].filter((r) => !enLaCinta.has(r))).toEqual([])
  })
  it('y «Buscar todo» la encuentra por su nombre', () => {
    const antes = rutasDelMenuDeAntes(ctx)
    // Por cualquiera de sus nombres; con consulta (`?ver=clientes`) basta con llegar a su pantalla.
    const perdidas = [...antes].filter((ruta) => {
      const nombres = TODAS_LAS_PANTALLAS.filter((p) => p.ruta === ruta).flatMap((p) => [p.nombre, ...p.en.flatMap((c) => ('etiqueta' in c && c.etiqueta ? [c.etiqueta] : []))])
      return !nombres.some((n) => opciones(n, ctx.solo === true, ctx).some((o) => o.ruta === rutaConta(ruta)))
    })
    expect(perdidas).toEqual([])
  })
})
