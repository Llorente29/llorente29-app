// tests/unit/modules/conta/r23/cambiarCliente.test.ts
//
// R23k · «Cambiar el cliente» y «Repartir un cobro entre dos clientes» (conta-cegid-mandar/cambiar.ts), con un Cegid de
// mentira y la base en memoria: nunca contra el Cegid de QBO. Datos inventados (T11).
//   · cambiar: cada línea en Cegid se borra del cliente de antes y se crea en el nuevo (la misma fila, con su número
//     nuevo); una retirada solo cambia de cliente; al acabar, se apunta (las correcciones con ellas);
//   · no cambia nada si alguna línea ya está facturada en Cegid, si el mes ya está emitido, si el cliente nuevo tiene otro
//     NIF en Cegid o no tiene ficha con su código;
//   · si Cegid para a mitad, la línea queda «mandando» sin número y el siguiente intento la acaba;
//   · repartir: la línea se queda con su parte (la misma incidencia, cambiada en Cegid) y la otra va al otro cliente;
//     partes que no salen al céntimo, no; las cuentas puras (repartoCobro.ts).
//   · A32 (Julio, 06/12, decisión 3) · desde diciembre de 2026: las dos se permiten en lo aún sin factura aunque el mes ya tenga
//     facturas y el cliente ya esté facturado; lo facturado se queda con su factura y no se reparte; una línea apuntada solo en
//     Sumied cambia solo en Sumied (nada a Cegid). Las de arriba son de noviembre (como eran).

import { describe, expect, it } from 'vitest'
import { cambiarCliente, repartir, type ContextoCambio } from '../../../../../supabase/functions/conta-cegid-mandar/cambiar'
import { baseAl21, claveDelCobro, mitad, repartoDeLinea } from '../../../../../supabase/functions/_shared/repartoCobro'

type Fila = Record<string, unknown>

function base(tablas: Record<string, Fila[]>, rpcs: Record<string, (a: Fila) => unknown> = {}) {
  const llamadas: { fn: string; args: Fila }[] = []
  const desde = (t: string) => {
    const filtros: ((f: Fila) => boolean)[] = []
    let cambio: Fila | null = null
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { filtros.push((f) => f[k] === v); return q },
      in: (k: string, vs: unknown[]) => { filtros.push((f) => vs.includes(f[k])); return q },
      limit: () => q,
      update: (c: Fila) => { cambio = c; return q },
      maybeSingle: () => Promise.resolve({ data: (tablas[t] ?? []).filter((f) => filtros.every((p) => p(f)))[0] ?? null, error: null }),
      then: (ok: (r: unknown) => unknown) => {
        const xs = (tablas[t] ?? []).filter((f) => filtros.every((p) => p(f)))
        if (cambio) { for (const x of xs) Object.assign(x, cambio); return Promise.resolve({ error: null }).then(ok) }
        return Promise.resolve({ data: xs, error: null }).then(ok)
      },
    }
    return q
  }
  return { srv: { from: desde, rpc: (fn: string, args: Fila) => { llamadas.push({ fn, args }); const r = rpcs[fn]?.(args); return Promise.resolve(r instanceof Error ? { data: null, error: r } : { data: r ?? null, error: null }) } }, llamadas }
}

function cegid(inicial: { cliente: number; incidencia: number; facturada?: boolean }[], falla: { crear?: number } = {}) {
  const hay = new Map(inicial.map((x) => [`${x.cliente}/${x.incidencia}`, { ...x }]))
  const creadas: Fila[] = [], modificadas: Fila[] = [], borradas: string[] = []
  let siguiente = 500, crear = 0
  return {
    hay, creadas, modificadas, borradas,
    api: {
      leerIncidencia: async (c: number, i: number) => { const x = hay.get(`${c}/${i}`); return x ? { estaFacturado: x.facturada === true } : null },
      borrarIncidencia: async (c: number, i: number) => { hay.delete(`${c}/${i}`); borradas.push(`${c}/${i}`); return true },
      crearIncidencia: async (cuerpo: Fila) => {
        crear++
        if (falla.crear === crear) throw new Error('Cegid no contesta')
        const n = siguiente++; hay.set(`${cuerpo.cliente}/${n}`, { cliente: Number(cuerpo.cliente), incidencia: n }); creadas.push(cuerpo); return { incidencia: n }
      },
      modificarIncidencia: async (cuerpo: Fila) => { modificadas.push(cuerpo); return cuerpo },
    },
  }
}

const EMP = 'empresa-prueba'
const MES = '2026-11'
function tablas(extra: Partial<Record<string, Fila[]>> = {}): Record<string, Fila[]> {
  return {
    conta_factura_sumied_mes: [],
    conta_factura_sumied_emitida: [],
    conta_cobro_cliente: [{ company_id: EMP, codigo_cliente: 802, party_id: 'p802' }],
    party: [{ id: 'p802', tax_id: 'B00000802' }],
    conta_cegid_cuota_revisada: [],
    conta_cegid_incidencia: [
      { id: 'l1', company_id: EMP, mes: MES, serie: '1', cliente: 801, gc_cobro_id: 'PRU-G1', incidencia: 11, concepto: '00001', texto: 'GESTORIA MENSUAL PRUEBA', base: 120, total: 145.2, estado: 'mandada', retirada_at: null },
      { id: 'l2', company_id: EMP, mes: MES, serie: '1', cliente: 801, gc_cobro_id: 'PRU-G2', incidencia: 12, concepto: '0008', texto: 'GESTION LABORAL TRABAJADOR PRUEBA', base: 20, total: 24.2, estado: 'mandada', retirada_at: null },
      { id: 'l0', company_id: EMP, mes: MES, serie: '1', cliente: 801, gc_cobro_id: 'PRU-G1', incidencia: 3, concepto: '00001', texto: 'GESTORIA MENSUAL PRUEBA', base: 120, total: 145.2, estado: 'deshecha', retirada_at: null },
    ],
    ...extra,
  } as Record<string, Fila[]>
}
const ctx = (srv: unknown, api: unknown, ficha: { existe: boolean; nif: string | null; cuotas: number } = { existe: true, nif: 'B00000802', cuotas: 0 }, mes = MES): ContextoCambio =>
  ({ srv, api: api as ContextoCambio['api'], companyId: EMP, accountId: 'cuenta', mes, quien: 'Prueba', ficha: async () => ficha })
const leer = async (r: Response) => ({ status: r.status, j: await r.json() as Fila })

describe('R23k · cambiar el cliente', () => {
  it('borra en Cegid la de antes y crea la del nuevo, la misma fila con su número nuevo, y lo apunta', async () => {
    const t = tablas(); const b = base(t); const cg = cegid([{ cliente: 801, incidencia: 11 }, { cliente: 801, incidencia: 12 }])
    const { status, j } = await leer(await cambiarCliente(ctx(b.srv, cg.api), { serie: '1', de: 801, a: 802 }))
    expect(status).toBe(200)
    expect(j.frase).toMatch(/es ahora del cliente 802/)
    expect(cg.borradas.sort()).toEqual(['801/11', '801/12'])
    expect(cg.creadas.map((x) => x.cliente)).toEqual([802, 802])
    const vivas = t.conta_cegid_incidencia.filter((x) => x.estado === 'mandada')
    expect(vivas.map((x) => [x.id, x.cliente, x.estado])).toEqual([['l1', 802, 'mandada'], ['l2', 802, 'mandada']])
    expect(vivas.every((x) => Number(x.incidencia) >= 500)).toBe(true)
    expect(t.conta_cegid_incidencia.find((x) => x.id === 'l0')!.cliente).toBe(801)
    expect(b.llamadas).toEqual([{ fn: '_conta_qbo_cambio_apuntar', args: expect.objectContaining({ p_tipo: 'cambiar', p_de: 801, p_a: 802, p_claves: ['PRU-G1', 'PRU-G2'], p_cent: 16940 }) }])
  })

  it('una línea ya retirada de Cegid solo cambia de cliente en Sumied', async () => {
    const t = tablas(); t.conta_cegid_incidencia[0].retirada_at = '2026-11-30T10:00:00Z'; t.conta_cegid_incidencia[0].incidencia = null
    const b = base(t); const cg = cegid([{ cliente: 801, incidencia: 12 }])
    const { status } = await leer(await cambiarCliente(ctx(b.srv, cg.api), { serie: '1', de: 801, a: 802 }))
    expect(status).toBe(200)
    expect(cg.borradas).toEqual(['801/12'])
    expect(cg.creadas).toHaveLength(1)
    expect(t.conta_cegid_incidencia.find((x) => x.id === 'l1')).toMatchObject({ cliente: 802, incidencia: null, estado: 'mandada' })
  })

  it('no toca nada si una línea ya está facturada en Cegid, si el mes ya se emitió, o si el cliente nuevo no cuadra', async () => {
    const casos: [string, Partial<Record<string, Fila[]>>, Parameters<typeof cegid>[0], { existe: boolean; nif: string | null; cuotas: number } | undefined, RegExp][] = [
      ['facturada', {}, [{ cliente: 801, incidencia: 11, facturada: true }, { cliente: 801, incidencia: 12 }], undefined, /ya está facturada/],
      ['emitido', { conta_factura_sumied_mes: [{ company_id: EMP, mes: MES, emitida_at: '2026-11-30' }] }, [], undefined, /ya ha emitido/],
      ['otro NIF', {}, [], { existe: true, nif: 'B99999999', cuotas: 0 }, /otro NIF/],
      ['sin ficha', { conta_cobro_cliente: [] }, [], undefined, /no tiene ficha en Sumied/],
      ['cuota fija', {}, [], { existe: true, nif: 'B00000802', cuotas: 1 }, /Facturar hasta/],
    ]
    for (const [, extra, en, ficha, frase] of casos) {
      const t = tablas(extra); const b = base(t); const cg = cegid(en)
      const { status, j } = await leer(await cambiarCliente(ctx(b.srv, cg.api, ficha), { serie: '1', de: 801, a: 802 }))
      expect(status).toBe(409)
      expect(String(j.error)).toMatch(frase)
      expect(cg.borradas).toEqual([]); expect(cg.creadas).toEqual([])
      expect(t.conta_cegid_incidencia.filter((x) => x.estado === 'mandada').every((x) => x.cliente === 801)).toBe(true)
    }
  })

  it('si Cegid para a mitad, la línea queda «mandando» sin número y el siguiente intento la acaba', async () => {
    const t = tablas(); const b = base(t); const cg = cegid([{ cliente: 801, incidencia: 11 }, { cliente: 801, incidencia: 12 }], { crear: 2 })
    const r1 = await leer(await cambiarCliente(ctx(b.srv, cg.api), { serie: '1', de: 801, a: 802 }))
    expect(r1.status).toBe(502)
    expect(String(r1.j.error)).toMatch(/sigue donde se quedó/)
    expect(t.conta_cegid_incidencia.find((x) => x.id === 'l2')).toMatchObject({ cliente: 802, incidencia: null, estado: 'mandando' })
    const r2 = await leer(await cambiarCliente(ctx(b.srv, cg.api), { serie: '1', de: 801, a: 802 }))
    expect(r2.status).toBe(200)
    expect(t.conta_cegid_incidencia.find((x) => x.id === 'l2')).toMatchObject({ cliente: 802, estado: 'mandada' })
    expect(cg.hay.has('801/12')).toBe(false)
  })
})

describe('R23k · repartir un cobro entre dos clientes', () => {
  it('cambia en Cegid la incidencia de la línea con lo que se queda y manda la del otro cliente', async () => {
    const t = tablas()
    const b = base(t, {
      _conta_qbo_partir_linea: (a) => {
        const l = t.conta_cegid_incidencia.find((x) => x.id === a.p_id)!
        Object.assign(l, { base: Number(a.p_base_queda) / 100, total: Number(a.p_cent_queda) / 100 })
        t.conta_cegid_incidencia.push({ ...l, id: 'l1r', gc_cobro_id: 'PRU-G1:reparto', cliente: a.p_a, incidencia: null, estado: 'mandando', base: Number(a.p_base_otra) / 100, total: Number(a.p_cent_otra) / 100 })
        return 'l1r'
      },
    })
    const cg = cegid([{ cliente: 801, incidencia: 11 }])
    const { status, j } = await leer(await repartir(ctx(b.srv, cg.api), { clave: 'PRU-G1', a: 802, cent: 7260 }))
    expect(status).toBe(200)
    expect(j.frase).toMatch(/72,60 € se quedan .* 72,60 € van/)
    expect(cg.modificadas).toEqual([expect.objectContaining({ cliente: 801, incidencia: 11, importe: 60 })])
    expect(cg.creadas).toEqual([expect.objectContaining({ cliente: 802, importe: 60 })])
    expect(t.conta_cegid_incidencia.find((x) => x.id === 'l1r')).toMatchObject({ estado: 'mandada', cliente: 802 })
    expect(b.llamadas.map((x) => x.fn)).toEqual(['_conta_qbo_partir_linea', '_conta_qbo_cambio_apuntar'])
  })

  it('partes que no salen al céntimo con el IVA, no', async () => {
    const t = tablas(); const b = base(t); const cg = cegid([{ cliente: 801, incidencia: 11 }])
    const { status, j } = await leer(await repartir(ctx(b.srv, cg.api), { clave: 'PRU-G1', a: 802, cent: 7004 }))
    expect(status).toBe(409)
    expect(String(j.error)).toMatch(/IVA al 21|base de la línea/)
    expect(b.llamadas).toEqual([]); expect(cg.modificadas).toEqual([]); expect(cg.creadas).toEqual([])
  })

  it('las cuentas', () => {
    expect(baseAl21(7260)).toBe(6000)
    expect(baseAl21(7004)).toBeNull()
    expect(repartoDeLinea(14520, 12000, 7260)).toEqual({ ok: true, queda: { cent: 7260, base: 6000 }, otra: { cent: 7260, base: 6000 } })
    expect(repartoDeLinea(14520, 12000, 14520).ok).toBe(false)
    expect(repartoDeLinea(14520, 12000, null).ok).toBe(false)
    expect(mitad(14520, 12000)).toBe(7260)
    expect(mitad(14521, 12001)).toBeNull()
    expect(claveDelCobro('PRU-G1:reparto')).toBe('PRU-G1')
  })
})

describe('A32 · diciembre de 2026: cambiar y repartir lo aún sin factura', () => {
  const DIC = '2026-12'
  // Las líneas de diciembre, apuntadas solo en Sumied (sin número de Cegid). La del cobro PRU-G1 ya está en la 2026/1/2750; el mes
  // ya tiene facturas y el 801 ya tiene la suya.
  const dic = (extra: Partial<Record<string, Fila[]>> = {}) => {
    const t = tablas({
      conta_factura_sumied_mes: [{ company_id: EMP, mes: DIC, emitida_at: '2026-12-02' }],
      conta_factura_sumied_emitida: [{ company_id: EMP, mes: DIC, serie: '1', cliente: 801 }],
      conta_gc_cobro_factura: [{ company_id: EMP, gc_id: 'PRU-G1', invoice_id: 'f2750' }],
      ...extra,
    })
    for (const l of t.conta_cegid_incidencia) Object.assign(l, { mes: DIC, incidencia: null, solo_sumied: true })
    return t
  }

  it('cambiar: lleva al nuevo solo lo sin factura, solo en Sumied; lo facturado se queda con su factura', async () => {
    const t = dic(); const b = base(t); const cg = cegid([])
    const { status, j } = await leer(await cambiarCliente(ctx(b.srv, cg.api, undefined, DIC), { serie: '1', de: 801, a: 802 }))
    expect(status).toBe(200)
    expect(j.frase).toMatch(/lo que aún no tenía factura .* es ahora del cliente 802; 1 línea ya facturada se queda con su factura/)
    expect(t.conta_cegid_incidencia.find((x) => x.id === 'l1')).toMatchObject({ cliente: 801 })
    expect(t.conta_cegid_incidencia.find((x) => x.id === 'l2')).toMatchObject({ cliente: 802, estado: 'mandada', incidencia: null })
    expect(cg.borradas).toEqual([]); expect(cg.creadas).toEqual([])
    expect(b.llamadas).toEqual([{ fn: '_conta_qbo_cambio_apuntar', args: expect.objectContaining({ p_claves: ['PRU-G2'], p_cent: 2420 }) }])
  })

  it('cambiar: si todo lo del cliente ya está facturado, no se cambia nada', async () => {
    const t = dic({ conta_gc_cobro_factura: [{ company_id: EMP, gc_id: 'PRU-G1', invoice_id: 'f2750' }, { company_id: EMP, gc_id: 'PRU-G2', invoice_id: 'f2750' }] })
    const b = base(t); const cg = cegid([])
    const { status, j } = await leer(await cambiarCliente(ctx(b.srv, cg.api, undefined, DIC), { serie: '1', de: 801, a: 802 }))
    expect(status).toBe(409)
    expect(String(j.error)).toMatch(/ya está en una factura emitida/)
    expect(t.conta_cegid_incidencia.every((x) => x.cliente === 801)).toBe(true)
    expect(b.llamadas).toEqual([])
  })

  it('repartir: lo facturado no; lo sin factura sí, sin tocar Cegid', async () => {
    const t = dic(); const cg = cegid([])
    const b = base(t, {
      _conta_qbo_partir_linea: (a) => {
        const l = t.conta_cegid_incidencia.find((x) => x.id === a.p_id)!
        Object.assign(l, { base: Number(a.p_base_queda) / 100, total: Number(a.p_cent_queda) / 100 })
        t.conta_cegid_incidencia.push({ ...l, id: 'l2r', gc_cobro_id: 'PRU-G2:reparto', cliente: a.p_a, estado: 'mandada', base: Number(a.p_base_otra) / 100, total: Number(a.p_cent_otra) / 100 })
        return 'l2r'
      },
    })
    const no = await leer(await repartir(ctx(b.srv, cg.api, undefined, DIC), { clave: 'PRU-G1', a: 802, cent: 7260 }))
    expect(no.status).toBe(409)
    expect(String(no.j.error)).toMatch(/ya está en una factura emitida: no se reparte/)
    const si = await leer(await repartir(ctx(b.srv, cg.api, undefined, DIC), { clave: 'PRU-G2', a: 802, cent: 1210 }))
    expect(si.status).toBe(200)
    expect(t.conta_cegid_incidencia.find((x) => x.id === 'l2r')).toMatchObject({ cliente: 802, estado: 'mandada', solo_sumied: true })
    expect(cg.modificadas).toEqual([]); expect(cg.creadas).toEqual([])
    expect(b.llamadas.map((x) => x.fn)).toEqual(['_conta_qbo_partir_linea', '_conta_qbo_cambio_apuntar'])
  })
})
