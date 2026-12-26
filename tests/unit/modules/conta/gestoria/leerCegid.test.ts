// 26/12 · «Facturar el mes» no abría: leía las facturas de Cegid de todos los años para quedarse con uno, y la base cortaba.
import { describe, expect, it } from 'vitest'
import { leerGuardadoCegid, type Db } from '../../../../../supabase/functions/_shared/factura/loteQbo/leer'

type Fila = Record<string, unknown>
interface Pedido { tabla: string; filtros: Fila; orden: string[] }

/** Una base de mentira que filtra, ordena y corta como PostgREST, y apunta lo que se le pide. */
function base(datos: Record<string, Fila[]>, falla?: { tabla: string; message: string; code: string }) {
  const pedidos: Pedido[] = []
  const db: Db = {
    from: (tabla: string) => {
      const p: Pedido = { tabla, filtros: {}, orden: [] }
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => { p.filtros[c] = v; return q },
        order: (c: string) => { p.orden.push(c); return q },
        range: async (a: number, b: number) => {
          pedidos.push(p)
          if (falla?.tabla === tabla) return { data: null, error: falla }
          const filas = (datos[tabla] ?? []).filter((f) => Object.entries(p.filtros).every(([c, v]) => f[c] === v))
            .sort((x, y) => { for (const c of p.orden) { if (x[c] !== y[c]) return (x[c] as number) < (y[c] as number) ? -1 : 1 } return 0 })
          return { data: filas.slice(a, b + 1), error: null }
        },
      }
      return q
    },
    rpc: async () => ({ data: null, error: null }),
    texto: (_p, e) => (e.code === '57014' ? 'Está tardando más de lo normal.' : e.message),
  }
  return { db, pedidos }
}

const factura = (ejercicio: number, serie: string, codigo: number): Fila => ({ company_id: 'e', ejercicio, serie, codigo, cliente: 1, lineas: [] })

describe('leerGuardadoCegid', () => {
  it('pide a la base solo las facturas del año, ordenadas por la clave, y no pierde ni repite ninguna entre páginas', async () => {
    const facturas = [2025, 2026].flatMap((y) => ['1', '2'].flatMap((s) => Array.from({ length: 1200 }, (_, i) => factura(y, s, i + 1))))
    const { db, pedidos } = base({ conta_cegid_factura: facturas })
    const r = await leerGuardadoCegid(db, 'e', 2026)
    const suyos = pedidos.filter((p) => p.tabla === 'conta_cegid_factura')
    expect(suyos).toHaveLength(3)
    for (const p of suyos) {
      expect(p.filtros).toEqual({ company_id: 'e', ejercicio: 2026 })
      expect(p.orden).toEqual(['ejercicio', 'serie', 'codigo'])
    }
    expect(new Set(r.facturas.map((f) => `${f.ejercicio}/${f.serie}/${f.codigo}`)).size).toBe(2400)
    expect(r.facturas).toHaveLength(2400)
    // Por número, como llegaban antes.
    expect(r.facturas.every((f, i) => i === 0 || r.facturas[i - 1].codigo <= f.codigo)).toBe(true)
  })

  it('si la base corta, lo dice sin nombres de tabla ni textos en inglés', async () => {
    const { db } = base({}, { tabla: 'conta_cegid_factura', message: 'canceling statement due to statement timeout', code: '57014' })
    await expect(leerGuardadoCegid(db, 'e', 2026)).rejects.toThrow('No se ha podido leer las facturas de Cegid: Está tardando más de lo normal.')
  })
})
