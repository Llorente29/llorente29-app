// 22/12 · Julio: «¿Los menús estarán los que había antes? ¿Algo se puede perder?». Todo lo que el menú de antes enseña (el mapa
// único de pantallas) lo encuentra «Buscar todo», en cada tipo de empresa. Que tenga su sitio en el menú nuevo lo mira menu/menu.test.ts.

import { describe, expect, it } from 'vitest'
import { rutaConta } from '@/config/navegacion'
import { rutasDelMenuDeAntes } from '@/modules/conta/cinta360/queSale'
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

describe.each(Object.entries(EMPRESAS))('Nada del menú de antes se pierde · %s', (_, ctx) => {
  it('«Buscar todo» encuentra cada pantalla por su nombre', () => {
    const antes = rutasDelMenuDeAntes(ctx)
    // Por cualquiera de sus nombres; con consulta (`?ver=clientes`) basta con llegar a su pantalla.
    const perdidas = [...antes].filter((ruta) => {
      const nombres = TODAS_LAS_PANTALLAS.filter((p) => p.ruta === ruta).flatMap((p) => [p.nombre, ...p.en.flatMap((c) => ('etiqueta' in c && c.etiqueta ? [c.etiqueta] : []))])
      return !nombres.some((n) => opciones(n, ctx.solo === true, ctx).some((o) => o.ruta === rutaConta(ruta)))
    })
    expect(perdidas).toEqual([])
  })
})
