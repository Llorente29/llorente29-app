// tests/unit/modules/conta/menu/permisosDelMenu.test.ts
//
// 28/12 · El menú enseña a cada persona lo que sus Permisos (Administración › Permisos) le dejan ver.

import { describe, expect, it } from 'vitest'
import { dePerfil, type AccesoMio, type IdPerfil } from '@/modules/conta/administracion/permisos'
import type { Contexto } from '@/modules/conta/mapa/condiciones'
import { AREAS } from '@/modules/conta/menu/datosMenu'
import { areasQueSalen } from '@/modules/conta/menu/modeloMenu'
import { conMisPermisos, DE_LA_PANTALLA, DE_LA_TARJETA } from '@/modules/conta/menu/permisosDelMenu'

const despacho: Contexto = {
  hosteleria: false, diez: false, interruptores: new Set(['conta_facturacion', 'conta_laboral', 'conta_impuestos']),
  gestoria: true, asesoria: true, crm: true, renta: true, erp10: true,
}
const con = (perfil: Exclude<IdPerfil, 'personalizado'>): AccesoMio => ({ libre: false, perfil, ...dePerfil(perfil), todas: true, empresas: [] })
const salen = (mio: AccesoMio) => conMisPermisos(areasQueSalen(despacho), mio)
const ids = (mio: AccesoMio) => salen(mio).map((a) => a.id)
const pantallas = (mio: AccesoMio) => salen(mio).flatMap((a) => a.tarjetas).flatMap((t) => t.pantallas).map((p) => p.id)

describe('Los permisos, en el menú', () => {
  it('cada tarjeta y cada pantalla de la tabla existen (al mover una en datosMenu.ts, también aquí)', () => {
    const tarjetas = new Set(AREAS.flatMap((a) => a.tarjetas.map((t) => `${a.id} · ${t.titulo}`)))
    const todas = new Set(AREAS.flatMap((a) => a.tarjetas).flatMap((t) => t.pantallas).map((p) => p.id))
    expect(Object.keys(DE_LA_TARJETA).filter((k) => !tarjetas.has(k))).toEqual([])
    expect(Object.keys(DE_LA_PANTALLA).filter((k) => !todas.has(k))).toEqual([])
  })
  it('sin límites, o mientras no se sabe: todo, como siempre', () => {
    const todo = areasQueSalen(despacho)
    expect(salen({ libre: true })).toEqual(todo)
    expect(salen(null)).toEqual(todo)
    expect(ids(con('administrador'))).toEqual(todo.map((a) => a.id))
  })
  it('Laboral ve lo de Personal y no la contabilidad, las facturas ni los bancos', () => {
    expect(ids(con('laboral'))).toContain('personal')
    for (const x of ['contabilidad', 'facturas', 'bancos']) expect(ids(con('laboral'))).not.toContain(x)
  })
  it('Contable no ve Personal', () => {
    expect(ids(con('contable'))).toEqual(expect.arrayContaining(['contabilidad', 'facturas', 'bancos', 'impuestos']))
    expect(ids(con('contable'))).not.toContain('personal')
  })
  it('un área o una tarjeta sin nada no se queda vacía en pantalla', () => {
    for (const p of ['contable', 'laboral', 'consulta', 'facturacion'] as const)
      for (const a of salen(con(p))) { expect(a.tarjetas.length).toBeGreaterThan(0); for (const t of a.tarjetas) expect(t.pantallas.length).toBeGreaterThan(0) }
  })
  it('lo que es de cada uno sale siempre', () => {
    for (const p of ['laboral', 'facturacion'] as const) expect(pantallas(con(p))).toContain('novedades')
  })
})
