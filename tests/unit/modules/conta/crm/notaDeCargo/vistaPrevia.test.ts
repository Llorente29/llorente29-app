// NC1 · Regla 31. La vista previa de la nota de cargo de la ficha da EXACTAMENTE lo mismo que `calcular()` de la edge
// function conta-cobro con las mismas entradas: se ejecuta el `calcular()` de verdad (servidor.ts), cliente a cliente, y
// se comparan las dos salidas enteras (líneas, total, cambios, clic, parado, factura y lo que se cobra). Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { vistaPrevia, fiscalDeLosAjustes, type PantallaDelCobro } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/vistaPrevia'
import type { ReciboAnterior } from '../../../../../../supabase/functions/_shared/cobro/recibo'
import type { SuscripcionGuardada } from '../../../../../../supabase/functions/_shared/cobro/gocardless'
import { calcularDelServidor } from './servidor'
import { E, MES, P, anteriores, pantalla, suscripciones } from './comun'

const calcular = calcularDelServidor()

function comparar(p: PantallaDelCobro, ant: Map<string, ReciboAnterior>, subs: Map<string, SuscripcionGuardada[]>, aj: Parameters<typeof fiscalDeLosAjustes>[0]) {
  const fiscal = fiscalDeLosAjustes(aj)
  const servidor = calcular({ clientes: p.clientes, servicios: p.servicios, precios: p.precios, asignaciones: p.asignaciones, niveles: p.niveles,
    paquetes: p.paquetes, lineas_de_paquete: p.lineasDePaquete, ajustes: p.ajustes, fiscal: p.fiscal }, E, MES, ant, fiscal, subs)
  const out: { party: string; servidor: unknown; ficha: unknown }[] = []
  for (const c of p.clientes) {
    const party = String(c.cliente_id)
    const gc = c.cliente_en_gocardless ? String(c.cliente_en_gocardless) : ''
    const v = vistaPrevia(p, E, party, MES, ant.get(party) ?? null, subs.get(gc) ?? [], fiscal)
    const enRecibos = servidor.recibos.find((r) => r.party_id === party) ?? null
    const enNoEntran = servidor.sinRecibo.find((r) => r.cliente_id === party) ?? null
    out.push({ party, servidor: enRecibos ?? (enNoEntran ? { porque: enNoEntran.porque, boton: enNoEntran.boton } : null),
      ficha: v.hay ? v.recibo : v.noEntra })
  }
  return { out, servidor }
}

describe('NC1 · la vista previa de la nota de cargo = calcular() del servidor (regla 31)', () => {
  it('con precios con IVA: cliente a cliente, la misma salida entera', () => {
    const { out, servidor } = comparar(pantalla(), anteriores(), suscripciones(), { precios_con_iva: true, iva_pct: 21, retencion_pct: 0 })
    // La población cubre todos los caminos: con nota, parada, frente a GoCardless, sin cuota y de baja.
    expect(servidor.recibos.length).toBe(5)
    expect(servidor.sinRecibo.length).toBe(2)
    for (const x of out) expect(x.ficha, x.party).toEqual(x.servidor)
  })
  it('con tarifas sin IVA y la retención de la ficha (C0): también igual', () => {
    const p = pantalla()
    p.fiscal = { empresas: [{ company_id: E, precios_con_iva: false, iva_pct: 21, retiene_por_cliente: true }], retienen: [{ party_id: P.normal, pct: 15 }], servicios_sin_retencion: [] }
    const { out, servidor } = comparar(p, anteriores(), suscripciones(), { precios_con_iva: false, iva_pct: 21, retencion_pct: 0 })
    expect(servidor.recibos.some((r) => r.factura && (r.factura as { retencionCent: number }).retencionCent > 0)).toBe(true)
    for (const x of out) expect(x.ficha, x.party).toEqual(x.servidor)
  })
  it('el servidor de verdad se está ejecutando (si alguien cambia calcular(), esto lo nota)', () => {
    const { servidor } = comparar(pantalla(), anteriores(), suscripciones(), null)
    const normal = servidor.recibos.find((r) => r.party_id === P.normal)!
    expect([normal.total_cent, normal.cobrar_cent]).toEqual([20570, 20570])
  })
  it('GC1 · el de baja al que GoCardless cobra (activa, o pausada por Sumied): los dos lo cobran, igual; pausada por otro, los dos lo dejan fuera', () => {
    const p = pantalla()
    const c = p.clientes.find((x) => String(x.cliente_id) === P.baja)!
    c.cliente_en_gocardless = 'CU_PRUEBA_CINCO'
    const sus = (o: Partial<SuscripcionGuardada>): SuscripcionGuardada => ({ importeCent: 6050, intervalo: 'monthly', cada: 1, estado: 'active', proximoCobro: null, inicio: '2025-01-01', ...o })
    for (const [s, cobra] of [[sus({}), true], [sus({ estado: 'paused', pausadaPorSumied: true }), true], [sus({ estado: 'paused' }), false]] as const) {
      const subs = suscripciones(); subs.set('CU_PRUEBA_CINCO', [s])
      const { out, servidor } = comparar(p, anteriores(), subs, { precios_con_iva: true, iva_pct: 21, retencion_pct: 0 })
      const r = servidor.recibos.find((x) => x.party_id === P.baja)
      expect(!!r, JSON.stringify(s)).toBe(cobra)
      if (r) expect((r.cambios as { tipo: string }[])[0].tipo).toBe('situacion')
      for (const x of out) expect(x.ficha, x.party).toEqual(x.servidor)
    }
  })
})
