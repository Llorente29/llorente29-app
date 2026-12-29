// tests/conta/erp10/muchasSociedades.test.ts — 28/12 · Con más de 380 sociedades conectadas, Sumied dejó de leer ERP10: pedía el
// NIF de todas en una sola dirección y la respuesta no llegaba a la función. Con una base de mentira que falla igual cuando la
// lista es larga, y una cuenta con más sociedades que entonces. Inventado (T11).

import { describe, expect, it } from 'vitest'
import { sociedadesConectadas, sociedadesConSalida, SOCIEDADES_POR_PETICION } from '../../../supabase/functions/_shared/erp10Despacho'

const CUANTAS = 850
const CABEN = 380
const id = (n: number) => `sociedad-${String(n).padStart(4, '0')}`
const numeros = Array.from({ length: CUANTAS }, (_, i) => i + 1)

/** `ajena`: la última sociedad es de otra cuenta. `caeEl`: la petición de sociedades que falla. */
function base(o: { ajena?: boolean; caeEl?: number } = {}) {
  const peticiones: number[] = []
  const tablas: Record<string, Record<string, unknown>[]> = {
    account_connector: numeros.map((n) => ({ id: `conexion-${n}`, company_id: id(n), external_account_id: String(n), status: 'connected' })),
    conta_erp10_salida_empresa: numeros.map((n) => ({ company_id: id(n), codigo_erp10: String(n), encendida: true, es_pruebas: false })),
    company: numeros.map((n) => ({ id: id(n), tax_id: `NIF-${n}`, account_id: o.ajena && n === CUANTAS ? 'otra' : 'cuenta' })),
  }
  const from = (tabla: string) => {
    let ids: string[] | null = null
    let cuenta: unknown = null
    const q = {
      select: () => q,
      eq: (columna: string, v: unknown) => { if (columna === 'account_id') cuenta = v; return q },
      in: (_: string, v: string[]) => { ids = v; return q },
      then: (ok: (r: { data: unknown; error: { message: string } | null }) => unknown) => {
        if (tabla !== 'company') return Promise.resolve(ok({ data: tablas[tabla], error: null }))
        peticiones.push(ids!.length)
        if (ids!.length > CABEN || peticiones.length === o.caeEl) return Promise.resolve(ok({ data: null, error: { message: 'no llega' } }))
        return Promise.resolve(ok({ data: tablas.company.filter((c) => ids!.includes(String(c.id)) && (cuenta === null || c.account_id === cuenta)), error: null }))
      },
    }
    return q
  }
  return { srv: { from }, peticiones }
}

describe.each([['conectadas', sociedadesConectadas], ['con salida', sociedadesConSalida]] as const)('una cuenta con 850 sociedades %s', (_, leer) => {
  it('las lee todas, cada una con su NIF y en grupos que caben', async () => {
    const { srv, peticiones } = base()
    const r = await leer(srv, 'cuenta')
    expect(r.map((x) => [x.companyId, x.codEmpresa, x.nif])).toEqual(numeros.map((n) => [id(n), String(n), `NIF-${n}`]))
    expect(Math.max(...peticiones)).toBeLessThanOrEqual(SOCIEDADES_POR_PETICION)
    expect(peticiones.reduce((a, b) => a + b, 0)).toBe(CUANTAS)
  })
  it('una sociedad que no es de la cuenta sigue fuera', async () => {
    expect((await leer(base({ ajena: true }).srv, 'cuenta')).map((x) => x.companyId)).not.toContain(id(CUANTAS))
  })
  it('si falla un grupo, falla entera: nunca una lista a medias', async () => {
    await expect(leer(base({ caeEl: 3 }).srv, 'cuenta')).rejects.toThrow('no se han podido leer las sociedades')
  })
})
