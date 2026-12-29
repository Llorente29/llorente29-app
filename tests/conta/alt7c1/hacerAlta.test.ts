// tests/conta/alt7c1/hacerAlta.test.ts
// ALT7c1 · El cuerpo del alta movido a _shared/erp10AltaHacer.ts: con ERP10 y la base simulados, hace las mismas llamadas que la edge de
// día de antes (mismas lecturas GET, misma RPC de alta, mismas traídas en el mismo orden), y retoma los pasos ya hechos. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { hacerAlta, type ContextoAlta } from '../../../supabase/functions/_shared/erp10AltaHacer'

type Fila = Record<string, unknown>
const llamadasGet: string[] = []

function cliente(opts: { tipo?: number; epigrafe?: string } = {}) {
  const lista = (ruta: string): Fila[] => {
    if (ruta.includes('/actividades')) return [{ Codigo: 1, Epigrafe: opts.epigrafe ?? '844', TipoActividad: 1, NombreFiscal: '', FechaInicio: 20180101, FechaFin: 0, GrupoIngresos: 0, GrupoGastos: 0, RecargoEquivalencia: 0 }]
    return []
  }
  return {
    get: async (ruta: string) => { llamadasGet.push(ruta); return ruta.startsWith('/api/parametros') ? { status: 200, json: { CIF: 'X1234567L', NombreFiscal: 'Ficticia Uno', NombreComercial: 'Ficticia Uno', TipoContabilidad: opts.tipo ?? 1, DigitosPlanContable: 0 } } : { status: 200, json: [] } },
    todas: async (ruta: string) => { llamadasGet.push(ruta); return lista(ruta) },
  } as never
}

/** Un «srv» mínimo: cualquier .from(...).select().eq()... termina en una lista vacía, salvo el catálogo del IAE. */
function srvFalso(rpcs: { fn: string; args: Fila }[]) {
  const cadena = (tabla: string): unknown => {
    const datos = tabla === 'iae_heading' ? [{ code: '1_844' }] : []
    const p: Record<string, unknown> = {}
    const m = new Proxy(p, { get: (_t, k) => k === 'then' ? (ok: (v: unknown) => void) => ok({ data: datos, error: null }) : k === 'maybeSingle' ? () => Promise.resolve({ data: null, error: null }) : () => m })
    return m
  }
  return {
    from: (t: string) => cadena(t),
    rpc: async (fn: string, args: Fila) => { rpcs.push({ fn, args }); return { data: { hecho: true, company_id: '00000000-0000-0000-0000-0000000000aa', texto: 'Alta hecha' }, error: null } },
  }
}

function contexto(rpcs: { fn: string; args: Fila }[], traer: { fn: string; args: Fila }[], extra: Partial<ContextoAlta> = {}): ContextoAlta {
  return {
    srv: srvFalso(rpcs), cliente: cliente(), quien: '00000000-0000-0000-0000-000000000001', quienNombre: null, topeLecturaMs: 5000, pasos: {},
    rpcTraer: async (fn, args) => { traer.push({ fn, args }); return { data: { avisos: [] }, error: null } },
    leerActividades: async () => ({ data: [{ id: 'act-1', iae_code: '1_844', description: 'x', ended_on: null, erp10_number: 1 }], error: null }),
    ...extra,
  }
}
const pedido = { despacho: '00000000-0000-0000-0000-000000000002', codigo: '22', accion: 'dar_de_alta' as const, regimen: 'simplificada', territorio: 'peninsula_baleares' }

describe('ALT7c1 · hacerAlta', () => {
  it('«ver» no escribe nada y devuelve la propuesta', async () => {
    const rpcs: { fn: string; args: Fila }[] = []; const traer: { fn: string; args: Fila }[] = []
    const s = await hacerAlta(contexto(rpcs, traer), { ...pedido, accion: 'ver' })
    expect(s.status).toBe(200)
    expect((s.body as { ok: boolean }).ok).toBe(true)
    expect(rpcs).toEqual([]); expect(traer).toEqual([])
  })

  // 22/12 · Como en el lote: nadie elige el territorio. ERP10 no lo aclara y decide el código postal que Sumied ya tiene.
  const conCps = async (cps: unknown, error: unknown = null) => {
    const rpcs: { fn: string; args: Fila }[] = []
    const ctx = contexto(rpcs, [])
    const srv = ctx.srv as { rpc: (fn: string, args: Fila) => Promise<unknown> }; const alta = srv.rpc
    srv.rpc = async (fn, args) => fn === 'conta_alta_erp10_codigos_postales' ? { data: cps, error } : alta(fn, args)
    const s = await hacerAlta(ctx, { ...pedido, territorio: undefined })
    return { s, elegido: (rpcs[0]?.args.p_propuesta as { elegido?: { territorio?: string } } | undefined)?.elegido?.territorio }
  }
  it('sin territorio elegido: con un código postal de península se da de alta', async () => {
    const { s, elegido } = await conCps([{ fuente: 'facturación de Cegid', cp: '28001' }])
    expect(s.status).toBe(200)
    expect(elegido).toBe('peninsula_baleares')
  })
  it('sin territorio elegido: con uno de Canarias, sin ninguno o si no se pueden leer, se elige a mano', async () => {
    for (const { s, elegido } of [await conCps([{ fuente: 'Bitrix24', cp: '35001' }]), await conCps([]), await conCps(null, { code: '42883' })]) {
      expect(s.status).toBe(409)
      expect((s.body as { pideTerritorio?: boolean }).pideTerritorio).toBe(true)
      expect(elegido).toBeUndefined()
    }
  })

  it('dar de alta: una RPC de alta y tres traídas, en el mismo orden que la edge de día', async () => {
    llamadasGet.length = 0
    const rpcs: { fn: string; args: Fila }[] = []; const traer: { fn: string; args: Fila }[] = []
    const s = await hacerAlta(contexto(rpcs, traer), pedido)
    expect(s.status).toBe(200)
    expect(rpcs.map((r) => r.fn)).toEqual(['conta_alta_erp10_codigo'])
    expect(rpcs[0].args).toMatchObject({ p_despacho: pedido.despacho, p_quien: '00000000-0000-0000-0000-000000000001' })
    expect(traer.map((t) => t.fn)).toEqual(['traer_erp10', 'traer_erp10_ingresos', 'importar_empresa_erp10_bienes'])
    for (const t of traer) expect(t.args.p_company).toBe('00000000-0000-0000-0000-0000000000aa')
    expect(llamadasGet.every((g) => g.startsWith('/api/'))).toBe(true)
    expect(s.resultado.company_id).toBe('00000000-0000-0000-0000-0000000000aa')
    expect(Object.values(s.resultado.pasos).every((p) => p.ok)).toBe(true)
  })

  it('un paso que falla no tumba a los demás y queda con su causa', async () => {
    const rpcs: { fn: string; args: Fila }[] = []; const traer: { fn: string; args: Fila }[] = []
    const ctx = contexto(rpcs, traer, { rpcTraer: async (fn, args) => { traer.push({ fn, args }); return fn === 'traer_erp10_ingresos' ? { data: null, error: { message: 'tiempo agotado', code: '57014' } } : { data: {}, error: null } } })
    const s = await hacerAlta(ctx, pedido)
    expect(s.status).toBe(200)
    expect(traer).toHaveLength(3)
    expect(s.resultado.pasos.ingresos).toEqual({ ok: false, n: 0, sqlstate: '57014' })
    expect(s.resultado.pasos.recibidas.ok).toBe(true)
    expect(s.resultado.pasos.bienes.ok).toBe(true)
    expect(s.resultado.avisos.join(' ')).toMatch(/emitidas y los otros ingresos/)
  })

  // 28/12 · Con más de 380 empresas en el despacho, todas en una dirección no caben: van en grupos, y el freno del código ya usado las mira todas.
  it('con 850 empresas, ve que el código ya es de la última y no pide más de 100 de una vez', async () => {
    const rpcs: { fn: string; args: Fila }[] = []
    const ctx = contexto(rpcs, [])
    const empresas = Array.from({ length: 850 }, (_, i) => ({ id: `empresa-${i + 1}`, legal_name: `Inventada ${i + 1}`, trade_name: null, tax_id: null }))
    const pedidas: number[] = []
    const srv = ctx.srv as { from: (t: string) => unknown }; const deAntes = srv.from
    srv.from = (tabla) => {
      const filas: Fila[] = tabla === 'company' ? empresas : tabla === 'conta_despacho_empresa' ? empresas.map((m, i) => ({ codigo: `9${i}`, company_id: m.id, erp10: null })) : [{ company_id: 'empresa-850' }]
      if (tabla !== 'account_connector' && tabla !== 'company' && tabla !== 'conta_despacho_empresa') return deAntes(tabla)
      // En «company», las de la cuenta son solo las 400 primeras: las demás se piden por su identificador.
      let datos = tabla === 'company' ? filas.slice(0, 400) : filas
      const q = {
        select: () => q, eq: () => q, limit: () => q,
        in: (_c: string, v: string[]) => { pedidas.push(v.length); datos = filas.filter((x) => v.includes(String(x.id ?? x.company_id))); return q },
        then: (ok: (r: unknown) => unknown) => ok({ data: datos, error: null }),
      }
      return q
    }
    const s = await hacerAlta(ctx, pedido)
    expect(rpcs).toEqual([])
    expect(s.status).not.toBe(200)
    expect(JSON.stringify(s.body)).toContain('Inventada 850')
    expect(Math.max(...pedidas)).toBeLessThanOrEqual(100)
    expect(pedidas.reduce((a, b) => a + b, 0)).toBe(450 + 850)
  })

  it('retoma: con el alta y las recibidas ya hechas, solo trae lo que falta y no vuelve a dar de alta', async () => {
    const rpcs: { fn: string; args: Fila }[] = []; const traer: { fn: string; args: Fila }[] = []
    const ctx = contexto(rpcs, traer, { companyId: '00000000-0000-0000-0000-0000000000aa', pasos: { alta: { ok: true, n: 1 }, recibidas: { ok: true, n: 5 } } })
    const s = await hacerAlta(ctx, pedido)
    expect(rpcs).toEqual([])
    expect(traer.map((t) => t.fn)).toEqual(['traer_erp10_ingresos', 'importar_empresa_erp10_bienes'])
    expect(s.resultado.pasos.recibidas).toEqual({ ok: true, n: 5 })
  })

  it('un epígrafe que no existe entra con su grupo, y el aviso queda guardado en el paso, también al retomar', async () => {
    const rpcs: { fn: string; args: Fila }[] = []; const traer: { fn: string; args: Fila }[] = []
    const s = await hacerAlta(contexto(rpcs, traer, { cliente: cliente({ epigrafe: '844.9' }) }), pedido)
    expect(s.resultado.pasos.alta).toMatchObject({ ok: true, avisos: [expect.stringMatching(/844\.9 .*no existe/)] })
    const otra = await hacerAlta(contexto(rpcs, traer, { companyId: '00000000-0000-0000-0000-0000000000aa', pasos: { alta: s.resultado.pasos.alta } }), pedido)
    expect(otra.resultado.pasos.alta).toEqual(s.resultado.pasos.alta)
  })

  it('módulos (el 51), con directa elegida de antes (el lote de la noche): no escribe y dice por qué', async () => {
    const rpcs: { fn: string; args: Fila }[] = []; const traer: { fn: string; args: Fila }[] = []
    const s = await hacerAlta(contexto(rpcs, traer, { cliente: cliente({ tipo: 2 }) }), pedido)
    expect(s.status).toBe(409)
    expect(s.resultado.frenosPropuesta).toEqual(['Está en módulos en ERP10: se da de alta en módulos.'])
    expect((s.body as { frenos: string[] }).frenos).toEqual(s.resultado.frenosPropuesta)
    expect(rpcs).toEqual([]); expect(traer).toEqual([])
  })
  it('módulos en el lote de la noche, con otro freno además: la causa sigue siendo la de módulos', async () => {
    const c = { ...(cliente({ tipo: 2 }) as unknown as Record<string, unknown>), todas: async (ruta: string) => ruta.includes('/actividades') ? [{ Codigo: 1, Epigrafe: '000', TipoActividad: 1, NombreFiscal: '', FechaInicio: 20180101, FechaFin: 0 }] : [] } as never
    const s = await hacerAlta(contexto([], [], { cliente: c }), pedido)
    expect(s.status).toBe(409)
    expect(s.resultado.frenosPropuesta.length).toBeGreaterThan(1)
    expect(s.resultado.frenosPropuesta).toContain('Está en módulos en ERP10: se da de alta en módulos.')
  })
  it('módulos elegido y en ERP10: se da de alta con su I.V.A. y se trae como a los demás', async () => {
    const rpcs: { fn: string; args: Fila }[] = []; const traer: { fn: string; args: Fila }[] = []
    const s = await hacerAlta(contexto(rpcs, traer, { cliente: cliente({ tipo: 2 }) }), { ...pedido, regimen: 'modulos' })
    expect(s.status).toBe(200)
    expect(rpcs[0].args.p_propuesta).toMatchObject({ perfil: { tax_regime_propuesto: 'modulos', vat_scheme_code: 'simplificado' }, elegido: { regimen: 'modulos', modelos: ['303', '131'] } })
    expect(traer.map((t) => t.fn)).toEqual(['traer_erp10', 'traer_erp10_ingresos', 'importar_empresa_erp10_bienes'])
  })
  it('módulos elegido y ERP10 la lleva en directa: no', async () => {
    const rpcs: { fn: string; args: Fila }[] = []
    const s = await hacerAlta(contexto(rpcs, []), { ...pedido, regimen: 'modulos' })
    expect(s.status).toBe(409)
    expect((s.body as { error: string }).error).toMatch(/no la lleva en módulos/)
    expect(rpcs).toEqual([])
  })

  it('retomar con el alta hecha pero sin empresa: error claro, no repite el alta', async () => {
    const rpcs: { fn: string; args: Fila }[] = []; const traer: { fn: string; args: Fila }[] = []
    await expect(hacerAlta(contexto(rpcs, traer, { pasos: { alta: { ok: true, n: 1 } } }), pedido)).rejects.toThrow(/Falta la empresa/)
    expect(rpcs).toEqual([])
  })

  it('el sqlstate de un fallo de las recibidas llega al paso', async () => {
    const rpcs: { fn: string; args: Fila }[] = []; const traer: { fn: string; args: Fila }[] = []
    const ctx = contexto(rpcs, traer, { rpcTraer: async (fn, args) => { traer.push({ fn, args }); return fn === 'traer_erp10' ? { data: null, error: { message: 'tiempo', code: '57014' } } : { data: {}, error: null } } })
    const s = await hacerAlta(ctx, pedido)
    expect(s.resultado.pasos.recibidas).toEqual({ ok: false, n: 0, sqlstate: '57014' })
  })
})
