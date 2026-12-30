// tests/conta/erp10/a30.test.ts — A30 (05/12) · Las recibidas con inversión del sujeto pasivo de España (ISP interior), por la
// conexión con ERP10, como las guarda ERP10. Lo medido con «Mirar una factura de ERP10» (solo leyendo) en la 2026/2/372 del
// ERP10 de QBO INTEGRITY (HUB, 07/10/2026, metida a mano): TipoAsiento 2 · TipoFactura 6 · Bases 40 · PorcentajeIVA1 21 ·
// Cuotas 8,4 · TotalFactura 40 (las bases, sin la cuota) · TotalGastosIngresos 40 · Apuntes: 62900003 40; su asiento,
// 62900003 D 40 · 47200021 D 8,4 · 47700021 H 8,4 · 40000017 H 40. Con las cifras exactas de la que está parada: HUB
// STRIPE-1261, 07/11/2026. Datos de proveedor inventados (T11).

import { describe, expect, it } from 'vitest'
import { leerRecibida, recibidaParaApi, salePorLaConexion, type LineaRecibida, type RecibidaLeida, type RecibidaParaErp10 } from '../../../supabase/functions/_shared/erp10Ficheros'
import { facturaRecibidaErp10, PRIMERA_SUBCLASE, SIN_COMPROBAR_SUBCLASE, subclaseDe, TIPO_FACTURA_ISP, type RecibidaParaApi } from '../../../supabase/functions/_shared/erp10Escribir'
import { apartarSubclase, PARADA_SUBCLASE } from '../../../supabase/functions/_shared/erp10Sacar'
import { esIspInterior, marcarIspInterior } from '../../../supabase/functions/_shared/erp10IspInterior'
import { aRecibidas } from '../../../supabase/functions/_shared/erp10Lectura'
import { ISP_PRUEBA_DESDE, subclaseProbada } from '../../../supabase/functions/_shared/erp10Puerto'

const L = (cuenta: string, debe: number, haber: number, o: Partial<LineaRecibida> = {}): LineaRecibida =>
  ({ cuenta, debe, haber, tipoIva: null, baseIva: null, deducible: null, recargo: null, modeloRetencion: null, ...o })
const iva = (cuota: number, base: number) => L('47200021', cuota, 0, { tipoIva: 21, baseIva: base, deducible: 'yes' })
const HUB_LINEAS = [L('62900003', 40, 0), iva(8.40, 40), L('47700021', 0, 8.40), L('40000017', 0, 40)]
const asiento = (o: Partial<RecibidaParaErp10> = {}): RecibidaParaErp10 => ({
  entryId: 'a30-hub', fecha: '2026-11-07', factura: { numero: 'STRIPE-1261', fecha: '2026-11-07' }, proveedor: { nombre: 'HUB INVENTADO, S.L.', nif: 'B00000000' },
  lineas: HUB_LINEAS, operacion: 'isp', ispInterior: true, tienePdf: false, ...o,
})
const api = (r: RecibidaParaErp10): RecibidaParaApi => {
  const x = leerRecibida(r)
  if (!('fechaAsiento' in x)) throw new Error(`no se lee: ${x.porque}`)
  return recibidaParaApi(x as RecibidaLeida, new Map())
}
const factura = (x: RecibidaParaApi) => { const r = facturaRecibidaErp10(x); if ('porque' in r) throw new Error(r.porque); return r.factura }
const porque = (x: RecibidaParaApi) => { const r = facturaRecibidaErp10(x); return 'porque' in r ? r.porque : '' }

describe('A30 · HUB STRIPE-1261 (ISP interior) sale por la conexión, como la guarda ERP10', () => {
  it('lo que lee Sumied de su asiento: el IVA autoliquidado como IVA (de la 472), la 477 fuera de los gastos, total 40', () => {
    const x = api(asiento())
    expect(x).toMatchObject({
      tipoOperacion: 'ISP', ispInterior: true, proveedor: '40000017', total: 4000, retencion: null,
      gastos: [{ cuenta: '62900003', importe: 4000 }], iva: [{ pct: 21, base: 4000, cuota: 840 }],
    })
    expect(salePorLaConexion(x)).toBe(true)
    expect(subclaseDe({ clase: 'recibida', api: x })).toBe('recibida_isp')
  })
  it('la factura: TipoFactura 6, el 21 % en el hueco 1, TotalFactura = bases (40), solo el gasto en Apuntes, Fecha introducción 07/11/2026', () => {
    const f = factura(api(asiento()))
    expect(TIPO_FACTURA_ISP).toBe(6)
    expect(f).toMatchObject({
      Ejercicio: '2026', Serie: '2', TipoAsiento: 2, TipoFactura: 6,
      Fecha: 20261107, FechaFactura: 20261107, FechaIntroduccionFactura: 20261107,
      CuentaCliente: '40000017', NumeroFactura: 'STRIPE-1261',
      BaseImponible1: 40, PorcentajeIVA1: 21, CuotaIVA1: 8.4,
      TotalFactura: 40, TotalGastosIngresos: 40,
      Apuntes: [{ Linea: 1, Cuenta: '62900003', Importe: 40 }],
    })
    expect(f.Apuntes).toHaveLength(1)
    // A30b · Con ProrrataIva true, como la 2/372 metida a mano (la 2/418 sin él quedó sin su 477). Ni retención ni un segundo tipo.
    expect(f.ProrrataIva).toBe(true)
    expect(Object.keys(f).filter((k) => /Retencion|Imponible2|IVA2/.test(k))).toEqual([])
  })
  it('una recibida interior sigue igual: TipoFactura 1, total con la cuota', () => {
    const x = api(asiento({ operacion: 'interior', ispInterior: undefined, lineas: [L('62900003', 40, 0), iva(8.40, 40), L('40000017', 0, 48.40)] }))
    expect(factura(x)).toMatchObject({ TipoFactura: 1, TotalFactura: 48.4, TotalGastosIngresos: 40 })
    expect('ProrrataIva' in factura(x)).toBe(false)
    expect(subclaseDe({ clase: 'recibida', api: x })).toBeNull()
  })
})

describe('FRC2 · la inversión del sujeto pasivo de fuera de la UE sale como las metidas a mano en la 1557 (2026/2/284, 286 y 303)', () => {
  it('la misma factura que la de España, TipoFactura 6 y total sin la cuota, sin ProrrataIva; y es de las que se prueban', () => {
    const x = api(asiento({ ispInterior: false }))
    expect(salePorLaConexion(x)).toBe(true)
    expect('ProrrataIva' in factura(x)).toBe(false)
    expect({ ...factura(x), ProrrataIva: true }).toEqual(factura(api(asiento())))
    expect(factura(x)).toMatchObject({ TipoFactura: 6, TotalFactura: 40, CuotaIVA1: 8.4 })
    expect(subclaseDe({ clase: 'recibida', api: x })).toBe('recibida_isp')
  })
})

describe('A30 · lo que sigue sin salir por la conexión, con su porqué', () => {
  it('ISP sin saber si es de España: no', () => {
    const x = api(asiento({ ispInterior: null }))
    expect(salePorLaConexion(x)).toBe(false)
    expect(porque(x)).toContain('no se ha podido leer si es de España o de fuera de la UE')
  })
  it('ESP9 · la intracomunitaria, que no pasaba, sí: TipoFactura 7, el total sin la cuota, y su propia subclase', () => {
    const x = api(asiento({ operacion: 'intra_servicios', ispInterior: undefined }))
    expect(x.tipoOperacion).toBe('AIS')
    expect(salePorLaConexion(x)).toBe(true)
    expect(factura(x)).toMatchObject({ TipoAsiento: 2, TipoFactura: 7, ProrrataIva: true, BaseImponible1: 40, PorcentajeIVA1: 21, CuotaIVA1: 8.4, TotalFactura: 40, TotalGastosIngresos: 40 })
    expect(subclaseDe({ clase: 'recibida', api: x })).toBe('recibida_intra')
  })
  it('importación e intracomunitaria de bienes: ni siquiera se leen (con el Excel tampoco)', () => {
    expect('porque' in leerRecibida(asiento({ operacion: 'importacion' }))).toBe(true)
    expect('porque' in leerRecibida(asiento({ operacion: 'intra_bienes' }))).toBe(true)
  })
  it('ISP con retención: no', () => {
    const x = api(asiento({ lineas: [L('62300000', 1000, 0), iva(210, 1000), L('47700021', 0, 210), L('47510001', 0, 10, { modeloRetencion: '111' }), L('40000017', 0, 990)] }))
    expect(x.retencion).not.toBeNull()
    expect(salePorLaConexion(x)).toBe(false)
    expect(porque(x)).toBe('Es de inversión del sujeto pasivo y lleva retención, y eso por aquí no está medido. Sácala con el Excel.')
  })
  it('ISP con más de tres tipos de IVA: no', () => {
    const x: RecibidaParaApi = { ...api(asiento()), iva: [1, 2, 3, 4].map((p) => ({ pct: p, base: 1000, cuota: 10 })), gastos: [{ cuenta: '62900003', importe: 4000 }], total: 4000 }
    expect(salePorLaConexion(x)).toBe(false)
    expect(porque(x)).toContain('hasta tres')
  })
  it('ISP cuyo total no son las bases: no cuadra', () => {
    expect(porque({ ...api(asiento()), total: 4840 })).toBe('No cuadra: en una inversión del sujeto pasivo el total (48.4) son las bases (40), sin la cuota.')
  })
})

describe('A30 · ¿de España o de fuera de la UE? (como la regla 11)', () => {
  it('la factura manda; sin tipo en ella, la ficha', () => {
    expect(esIspInterior({ operacion: 'isp_interior', pais: 'US', regimen: null })).toBe(true)
    expect(esIspInterior({ operacion: 'fuera_ue', pais: 'ES', regimen: 'inversion_sujeto_pasivo' })).toBe(false)
    expect(esIspInterior({ operacion: null, pais: 'ES', regimen: 'inversion_sujeto_pasivo' })).toBe(true)
    expect(esIspInterior({ operacion: null, pais: null, regimen: 'inversion_sujeto_pasivo' })).toBe(true)
    expect(esIspInterior({ operacion: null, pais: 'US', regimen: null })).toBeNull()
    expect(esIspInterior({ operacion: null, pais: 'ES', regimen: 'general' })).toBeNull()
    expect(esIspInterior({ operacion: 'interior', pais: 'US', regimen: null })).toBeNull()
  })

  /** Una base de mentira: journal_entry y supplier_invoice, con la forma de la consulta de supabase-js. */
  const base = (o: { entradas: Record<string, unknown>[]; facturas: Record<string, unknown>[]; falla?: boolean }) => {
    const consultas: string[] = []
    const db = {
      from: (t: string) => {
        const filtros: [string, string, unknown][] = []
        const q = {
          select: () => q,
          eq: (c: string, v: unknown) => { filtros.push(['eq', c, v]); return q },
          in: (c: string, v: unknown[]) => {
            filtros.push(['in', c, v]); consultas.push(`${t}.${c}`)
            if (o.falla) return Promise.resolve({ data: null, error: { message: 'caída' } })
            const filas = (t === 'journal_entry' ? o.entradas : o.facturas)
              .filter((f) => filtros.every(([k, col, val]) => (k === 'eq' ? f[col] === val : (val as unknown[]).includes(f[col]))))
            return Promise.resolve({ data: filas, error: null })
          },
        }
        return q
      },
    }
    return { db, consultas }
  }
  const crudo = { recibidas: [
    { entryId: 'e-hub', operacion: 'isp', fecha: '2026-11-07', factura: {}, proveedor: {}, lineas: [] },
    { entryId: 'e-us', operacion: 'isp', fecha: '2026-11-07', factura: {}, proveedor: {}, lineas: [] },
    { entryId: 'e-int', operacion: 'interior', fecha: '2026-11-07', factura: {}, proveedor: {}, lineas: [] },
  ] }

  it('marca las ISP de la base: HUB (isp_interior en la factura) de España; la de EE. UU., fuera de la UE solo si lo dice la factura; la interior, sin tocar', async () => {
    const { db, consultas } = base({
      entradas: [
        { id: 'e-hub', company_id: 'co', source_type: 'supplier_invoice', source_id: 'f-hub' },
        { id: 'e-us', company_id: 'co', source_type: 'manual', source_id: null },
      ],
      facturas: [
        { id: 'f-hub', journal_entry_id: null, vat_operation: 'isp_interior', supplier: { country_code: 'ES', vat_regime: 'general' } },
        { id: 'f-us', journal_entry_id: 'e-us', vat_operation: 'fuera_ue', supplier: { country_code: 'US', vat_regime: null } },
      ],
    })
    const r = aRecibidas(await marcarIspInterior(db, 'co', crudo))
    expect(r.recibidas.map((x) => [x.entryId, x.ispInterior])).toEqual([['e-hub', true], ['e-us', false], ['e-int', undefined]])
    expect(consultas).toEqual(['journal_entry.id', 'supplier_invoice.journal_entry_id', 'supplier_invoice.id'])
  })
  it('FRC2 · una ISP sin factura enlazada, o sin su tipo de operación: no se sabe, y no sale por la conexión', async () => {
    const { db } = base({ entradas: [{ id: 'e-hub', company_id: 'co', source_type: 'manual', source_id: null }, { id: 'e-us', company_id: 'co', source_type: 'manual', source_id: null }],
      facturas: [{ id: 'f-us', journal_entry_id: 'e-us', vat_operation: null, supplier: { country_code: 'US', vat_regime: null } }] })
    expect(aRecibidas(await marcarIspInterior(db, 'co', crudo)).recibidas.map((x) => x.ispInterior ?? null)).toEqual([null, null, null])
  })
  it('si la base no contesta, no marca ninguna: no salen por la conexión (salen con el Excel)', async () => {
    const r = aRecibidas(await marcarIspInterior(base({ entradas: [], facturas: [], falla: true }).db, 'co', crudo))
    expect(r.recibidas.map((x) => x.ispInterior)).toEqual([undefined, undefined, undefined])
  })
  it('sin ninguna ISP, ni pregunta', async () => {
    const b = base({ entradas: [], facturas: [] })
    const solo = { recibidas: [crudo.recibidas[2]] }
    expect(await marcarIspInterior(b.db, 'co', solo)).toBe(solo)
    expect(b.consultas).toEqual([])
  })
})

describe('A30 · la primera ISP sale sola y se comprueba en el paso 3 antes de las demás (como A28)', () => {
  const sale = (n: number, isp: boolean) => ({ clase: 'recibida', entryId: `e${n}`, api: { retencion: null, tipoOperacion: isp ? 'ISP' : 'OI' } })
  const salen = [sale(1, false), sale(2, true), sale(3, true), sale(4, false)]
  it('sin ninguna probada: sale la primera ISP; la otra vuelve sin mandarse; las demás salen', () => {
    const a = apartarSubclase(salen, 'recibida_isp', { primera: null, igualada: false })
    expect(a.salen.map((x) => x.entryId)).toEqual(['e1', 'e2', 'e4'])
    expect(a.apartadas).toEqual([{ entryId: 'e3', porque: PRIMERA_SUBCLASE.recibida_isp }])
  })
  it('la de prueba fuera y sin igualar: no sale ninguna ISP', () => {
    const a = apartarSubclase(salen, 'recibida_isp', { primera: '2026-12-05T10:00:00Z', igualada: false })
    expect(a.salen.map((x) => x.entryId)).toEqual(['e1', 'e4'])
    expect(a.apartadas.map((x) => x.porque)).toEqual(Array(2).fill(SIN_COMPROBAR_SUBCLASE.recibida_isp))
  })
  it('igualada: salen todas', () => {
    expect(apartarSubclase(salen, 'recibida_isp', { primera: '2026-12-05T10:00:00Z', igualada: true })).toEqual({ salen, apartadas: [] })
  })
  it('los textos dicen qué mirar (472 y 477) y la cola la deja parada para el botón', () => {
    expect(PRIMERA_SUBCLASE.recibida_isp).toContain('con su 472 y su 477')
    expect(SIN_COMPROBAR_SUBCLASE.recibida_isp).toContain('dala por igualada')
    expect(PARADA_SUBCLASE.recibida_isp).toContain('«Salida a ERP10»')
  })
})

describe('A30b · la prueba de la ISP vuelve a empezar con la forma nueva (ProrrataIva)', () => {
  // Una base de mentira: cada tabla devuelve lo suyo y apunta los filtros de conta_erp10_envio.
  const base = (envios: { entry_id: string; creado_en: string; por_mirar?: string | null; asiento_visto_en?: string | null }[], igualados: { igualado_en: string }[], intra: string[] = []) => {
    const filtros: { gte?: [string, string] } = {}
    const tabla = (t: string) => {
      let rows: Record<string, unknown>[] = t === 'conta_erp10_salida_empresa' ? [{ desde: null }]
        : t === 'journal_ledger' ? [{ entry_id: 'e-418' }, { entry_id: 'e-nueva' }]
        : t === 'tax_rate' ? [{ id: 'ue' }]
        : t === 'conta_erp10_envio' ? [...envios].sort((a, b) => a.creado_en.localeCompare(b.creado_en))
        : igualados
      const q: Record<string, unknown> = {
        select: () => q, eq: () => q, like: () => q, order: () => q,
        in: (_c: string, ids: string[]) => { if (_c === 'tax_rate_id') { rows = intra.map((entry_id) => ({ entry_id })); return q } rows = rows.filter((r) => !('entry_id' in r) || ids.includes(r.entry_id as string) || t !== 'conta_erp10_envio'); return q },
        gte: (c: string, v: string) => { if (t === 'conta_erp10_envio') { filtros.gte = [c, v]; rows = rows.filter((r) => (r.creado_en as string) >= v) } return q },
        gt: (_c: string, v: string) => { rows = rows.filter((r) => (r.igualado_en as string) > v); return q },
        limit: (n: number) => Promise.resolve({ data: rows.slice(0, n), error: null }),
        maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
      }
      return q
    }
    return { db: { from: tabla } as never, filtros }
  }
  const o = { accountId: 'a', companyId: 'c' }

  it('la 2/418 (mandada antes, igualada a mano) ya no cuenta: la próxima ISP sale sola', async () => {
    const { db, filtros } = base([{ entry_id: 'e-418', creado_en: '2026-12-05T14:05:00Z' }], [{ igualado_en: '2026-12-05T16:08:00Z' }])
    expect(await subclaseProbada(db, o, 'recibida_isp')).toEqual({ primera: null, igualada: false })
    expect(filtros.gte).toEqual(['creado_en', ISP_PRUEBA_DESDE])
  })
  it('la primera ISP con la forma nueva, igualada después: las siguientes salen', async () => {
    const { db } = base([{ entry_id: 'e-nueva', creado_en: '2026-12-10T10:00:00Z' }], [{ igualado_en: '2026-12-11T09:00:00Z' }])
    expect(await subclaseProbada(db, o, 'recibida_isp')).toEqual({ primera: '2026-12-10T10:00:00Z', igualada: true })
  })
  it('ESP9 · la intracomunitaria también lleva 477: cada una se prueba por su lado', async () => {
    const isp = { entry_id: 'e-418', creado_en: '2026-12-10T10:00:00Z', asiento_visto_en: '2026-12-10T10:00:05Z' }
    const ue = { entry_id: 'e-nueva', creado_en: '2026-12-30T10:00:00Z', asiento_visto_en: '2026-12-30T10:00:05Z' }
    expect(await subclaseProbada(base([isp], [], ['e-nueva']).db, o, 'recibida_isp')).toEqual({ primera: isp.creado_en, igualada: true })
    expect(await subclaseProbada(base([isp], [], ['e-nueva']).db, o, 'recibida_intra')).toEqual({ primera: null, igualada: false })
    expect(await subclaseProbada(base([ue], [], ['e-nueva']).db, o, 'recibida_isp')).toEqual({ primera: null, igualada: false })
    expect(await subclaseProbada(base([isp, ue], [], ['e-nueva']).db, o, 'recibida_intra')).toEqual({ primera: ue.creado_en, igualada: true })
  })
  it('la retención no cambia: su prueba de antes sigue valiendo', async () => {
    const { db, filtros } = base([{ entry_id: 'e-418', creado_en: '2026-12-05T13:00:00Z' }], [{ igualado_en: '2026-12-05T16:08:00Z' }])
    expect(await subclaseProbada(db, o, 'recibida_retencion')).toEqual({ primera: '2026-12-05T13:00:00Z', igualada: true })
    expect(filtros.gte).toEqual(['creado_en', '1970-01-01T00:00:00Z'])
  })
  it('FRC1 · con el asiento visto en ERP10 no hace falta igualar; con uno mal, sí, y después de ese', async () => {
    const buena = { entry_id: 'e-418', creado_en: '2026-12-26T10:00:00Z', asiento_visto_en: '2026-12-26T10:00:05Z' }
    const mala = { entry_id: 'e-nueva', creado_en: '2026-12-27T10:00:00Z', por_mirar: 'inventado' }
    expect(await subclaseProbada(base([buena], []).db, o, 'recibida_retencion')).toEqual({ primera: buena.creado_en, igualada: true })
    expect(await subclaseProbada(base([buena, mala], [{ igualado_en: '2026-12-26T12:00:00Z' }]).db, o, 'recibida_retencion')).toEqual({ primera: buena.creado_en, igualada: false })
    expect(await subclaseProbada(base([buena, mala], [{ igualado_en: '2026-12-27T12:00:00Z' }]).db, o, 'recibida_retencion')).toEqual({ primera: buena.creado_en, igualada: true })
  })
})
