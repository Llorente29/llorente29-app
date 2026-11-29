// tests/unit/modules/conta/r23/retirarDeCegid.test.ts
//
// R23 · respuesta 2 · Retirar de Cegid y volver a mandar (conta-cegid-mandar/retirar.ts), con un Cegid de mentira y la base
// en memoria: nunca contra el Cegid de QBO. Datos inventados (T11).
//   · retirar: borra en Cegid todas las líneas del mes; cada fila sigue «mandada» (la revisión de QBO, igual) con su
//     retirada_at; el mes apunta cuántas y cuánto; comprobado en Cegid que no queda ninguna;
//   · si alguna ya está facturada en Cegid, no se retira ninguna;
//   · si después de retirar sigue alguna en Cegid, lo dice y el mes no queda limpio (quedan_en_cegid > 0);
//   · volver a mandar: manda exactamente las mismas líneas (cliente, concepto, texto y base, una por fila) y cada fila
//     recupera su número nuevo; no sale si Sumied ya emitió;
//   · sin «Facturar con Sumied» encendido, no se retira nada.

import { describe, expect, it } from 'vitest'
import { retirarOVolver, type Contexto } from '../../../../../supabase/functions/conta-cegid-mandar/retirar'

type Fila = Record<string, unknown>

/** Una base en memoria con lo justo de PostgREST que usa retirar.ts. */
function baseEnMemoria(tablas: Record<string, Fila[]>, puedeVolver: () => Fila) {
  const desde = (t: string) => {
    const filtros: ((f: Fila) => boolean)[] = []
    let cambio: Fila | null = null, cuenta = false, rango: [number, number] | null = null
    const q = {
      select: (_c?: string, o?: { count?: string; head?: boolean }) => { cuenta = !!o?.head; return q },
      eq: (k: string, v: unknown) => { filtros.push((f) => f[k] === v); return q },
      is: (k: string) => { filtros.push((f) => f[k] == null); return q },
      not: (k: string) => { filtros.push((f) => f[k] != null); return q },
      order: () => q,
      range: (a: number, b: number) => { rango = [a, b]; return q },
      update: (c: Fila) => { cambio = c; return q },
      upsert: (fila: Fila) => {
        const xs = tablas[t] ?? (tablas[t] = [])
        const ya = xs.find((x) => x.company_id === fila.company_id && x.mes === fila.mes)
        if (ya) Object.assign(ya, fila); else xs.push({ ...fila })
        return Promise.resolve({ error: null })
      },
      maybeSingle: () => Promise.resolve({ data: (tablas[t] ?? []).filter((f) => filtros.every((p) => p(f)))[0] ?? null, error: null }),
      then: (ok: (r: unknown) => unknown) => {
        const xs = (tablas[t] ?? []).filter((f) => filtros.every((p) => p(f)))
        if (cambio) { for (const x of xs) Object.assign(x, cambio); return Promise.resolve({ error: null }).then(ok) }
        if (cuenta) return Promise.resolve({ count: xs.length, error: null }).then(ok)
        return Promise.resolve({ data: rango ? xs.slice(rango[0], rango[1] + 1) : xs, error: null }).then(ok)
      },
    }
    return q
  }
  return { from: desde, rpc: () => Promise.resolve({ data: puedeVolver(), error: null }) }
}

/** Un Cegid de mentira: sus incidencias por «cliente/número». */
function cegidDeMentira(inicial: { cliente: number; incidencia: number; facturada?: boolean }[], opciones: { noBorra?: number[] } = {}) {
  const hay = new Map(inicial.map((x) => [`${x.cliente}/${x.incidencia}`, { ...x }]))
  const creadas: Fila[] = []
  let siguiente = 900
  const api = {
    leerIncidencia: async (cliente: number, incidencia: number) => {
      const x = hay.get(`${cliente}/${incidencia}`)
      return x ? { cliente, incidencia, estaFacturado: x.facturada === true } : null
    },
    borrarIncidencia: async (cliente: number, incidencia: number) => { if (!opciones.noBorra?.includes(incidencia)) hay.delete(`${cliente}/${incidencia}`); return true },
    pagina: async () => ({ filas: [...hay.values()].map((x) => ({ cliente: x.cliente, incidencia: x.incidencia })), total: hay.size, ultima: true }),
    crearIncidencia: async (cuerpo: Fila) => { const n = siguiente++; creadas.push(cuerpo); hay.set(`${cuerpo.cliente}/${n}`, { cliente: Number(cuerpo.cliente), incidencia: n }); return { incidencia: n, datos: {} } },
  }
  return { api, hay, creadas }
}

const E = 'empresa-1', A = 'cuenta-1', MES = '2026-11'
const linea = (id: number, cliente: number, incidencia: number, base: number, concepto = '00001') => ({
  id: `f${id}`, company_id: E, mes: MES, estado: 'mandada', gc_cobro_id: `PM${id}`, cliente, incidencia, concepto, serie: '1',
  texto: `GESTORIA MENSUAL CLIENTE ${id}`, base, total: Math.round(base * 121) / 100, retirada_at: null, retirada_por: null, retirada_incidencia: null,
})
function escenario(opciones: { encendido?: boolean; facturada?: number; noBorra?: number[]; emitida?: boolean } = {}) {
  const lineas = [linea(1, 101, 11, 100), linea(2, 101, 12, 50, '0008'), linea(3, 102, 13, 33.06)]
  const tablas: Record<string, Fila[]> = {
    conta_cegid_incidencia: lineas,
    conta_gestoria_ajustes: [{ company_id: E, factura_sumied_desde: opciones.encendido === false ? null : '2026-11-28' }],
    conta_factura_sumied_mes: opciones.emitida ? [{ company_id: E, mes: MES, emitida_at: '2026-12-04T09:00:00Z', retiradas: 3 }] : [],
  }
  const cegid = cegidDeMentira(lineas.map((l) => ({ cliente: l.cliente, incidencia: l.incidencia, facturada: l.incidencia === opciones.facturada })), { noBorra: opciones.noBorra })
  const puede = () => {
    const m = tablas.conta_factura_sumied_mes[0]
    return m?.emitida_at ? { puede: false, porque: 'Sumied ya ha emitido facturas de 2026-11: ya no se puede volver a mandar a Cegid.' } : { puede: true }
  }
  const srv = baseEnMemoria(tablas, puede)
  const c = { srv, sb: srv, api: cegid.api, companyId: E, accountId: A, mes: MES, quien: 'Prueba' } as unknown as Contexto
  return { tablas, cegid, c, lineas }
}
const leer = async (r: Response) => ({ status: r.status, cuerpo: await r.json() as Fila })

describe('R23 · retirar de Cegid', () => {
  it('borra en Cegid las líneas del mes; cada fila sigue «mandada» con su retirada; el mes apunta cuántas y cuánto', async () => {
    const s = escenario()
    const r = await leer(await retirarOVolver('retirar', s.c))
    expect(r.status).toBe(200)
    expect(r.cuerpo.retiradas).toBe(3)
    expect(s.cegid.hay.size).toBe(0)
    expect(s.lineas.every((l) => l.estado === 'mandada' && l.retirada_at && l.retirada_incidencia === l.incidencia)).toBe(true)
    const totalCent = s.lineas.reduce((a, l) => a + Math.round(l.total * 100), 0)
    expect(s.tablas.conta_factura_sumied_mes[0]).toMatchObject({ retiradas: 3, retirado_cent: totalCent, quedan_en_cegid: 0 })
    expect(String(r.cuerpo.frase)).toContain('Comprobado en Cegid: no queda ninguna')
  })
  it('si una ya está facturada en Cegid, no se retira ninguna', async () => {
    const s = escenario({ facturada: 12 })
    const r = await leer(await retirarOVolver('retirar', s.c))
    expect(r.status).toBe(409)
    expect(s.cegid.hay.size).toBe(3)
    expect(s.lineas.every((l) => l.retirada_at === null)).toBe(true)
  })
  it('si después de retirar sigue alguna en Cegid, lo dice y el mes queda con quedan_en_cegid', async () => {
    const s = escenario({ noBorra: [13] })
    const r = await leer(await retirarOVolver('retirar', s.c))
    expect(r.status).toBe(409)
    expect(String(r.cuerpo.error)).toContain('siguen 1')
    expect(s.tablas.conta_factura_sumied_mes[0].quedan_en_cegid).toBe(1)
  })
  it('sin «Facturar con Sumied» encendido, no se retira nada', async () => {
    const s = escenario({ encendido: false })
    const r = await leer(await retirarOVolver('retirar', s.c))
    expect(r.status).toBe(409)
    expect(s.cegid.hay.size).toBe(3)
  })
})

describe('R23 · volver a mandar a Cegid', () => {
  it('manda exactamente las mismas líneas, una por fila, y cada fila recupera su número', async () => {
    const s = escenario()
    await retirarOVolver('retirar', s.c)
    const r = await leer(await retirarOVolver('volver_a_mandar', s.c))
    expect(r.status).toBe(200)
    expect(r.cuerpo.hechas).toBe(3)
    expect(s.cegid.creadas.map((x) => [x.cliente, x.concepto, x.textoConcepto, x.importe])).toEqual([
      [101, '00001', 'GESTORIA MENSUAL CLIENTE 1', 100], [101, '0008', 'GESTORIA MENSUAL CLIENTE 2', 50], [102, '00001', 'GESTORIA MENSUAL CLIENTE 3', 33.06]])
    expect(s.lineas.every((l) => l.retirada_at === null && Number(l.incidencia) >= 900)).toBe(true)
    expect(s.cegid.hay.size).toBe(3)
  })
  it('después de emitir no sale', async () => {
    const s = escenario({ emitida: true })
    const r = await leer(await retirarOVolver('volver_a_mandar', s.c))
    expect(r.status).toBe(409)
    expect(String(r.cuerpo.error)).toContain('ya ha emitido')
    expect(s.cegid.creadas).toHaveLength(0)
  })
})
