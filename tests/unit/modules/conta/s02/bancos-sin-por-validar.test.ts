// Bancos sin «Por validar» (Julio, 08/12). Desde el R08 (#747, 20/11) conciliar deja el asiento validado en la misma
// transacción (supabase/migrations/20261119T2040_r08_conciliar_valida.sql), y la bandeja «Por validar» de Bancos se
// quedaba siempre vacía mientras la pantalla seguía diciendo «sus asientos esperan en «Por validar»». Ahora: sin esa
// bandeja, sin su número en ninguna parte y con el texto que dice la verdad («ya están contabilizados»).
// Sustituye a pr2-bancos-validar.test.ts (S02 · PR 2, 22/10), que probaba la bandeja.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { MovimientoBanco } from '@/modules/conta/lib/bancosVista'
import { BANDEJAS, bandejaDe, cuadreDe, enBandeja } from '@/modules/conta/lib/conciliarVista'
import { NOMBRE_SITIO, seDecideEnSuSitio } from '@/modules/conta/lib/diario'
import { YA_CONTABILIZADO, textoConfirmados } from '@/modules/conta/bancos/textosBancos'
import { porRevisar } from '@/modules/conta/nucleo/bancos/rejilla'
import { cuentasDePendientes } from '@/modules/conta/lib/cifrasLibro'
import { frasesDeLaBarra } from '@/modules/conta/esqueleto/cuentasBarra'

let n = 0
function mov(estado: MovimientoBanco['estado'], p: Partial<MovimientoBanco> = {}, porQuien: 'folvy' | 'persona' = 'folvy', asientoEstado: 'propuesto' | 'validado' = 'validado'): MovimientoBanco {
  n++
  return {
    id: `m${n}`, cuentaId: 'b', fecha: `2026-10-${String(1 + (n % 14)).padStart(2, '0')}`, importeCent: -10_000, conceptoBanco: 'Pago con tarjeta', conceptoLimpio: 'CATCHER',
    contraparte: 'CATCHER', tipo: 'PAGO CON TARJETA', estado, confianza: 'seguro', porque: null, propuesta: null, tarjeta: null, ticket: null, motivoIgnorado: null,
    casado: estado === 'casado' ? { id: `c${n}`, tipo: 'cuenta', porque: 'Casado solo: por la regla de UBER EATS', porQuien, asientoId: `e${n}`, asientoConcepto: `Pago ${n}`, asientoEstado } : null,
    ...p,
  }
}

describe('las bandejas de Movimientos, sin «Por validar»', () => {
  it('Para confirmar · Por aclarar · Casados solos · Todos', () => {
    expect(BANDEJAS.map((b) => b.nombre)).toEqual(['Para confirmar', 'Por aclarar', 'Casados solos', 'Todos'])
    expect(BANDEJAS.some((b) => (b.id as string) === 'validar')).toBe(false)
  })
  it('lo casado está en «Casados solos» (si lo casé yo) y en «Todos»; un asiento propuesto de antes no abre ninguna bandeja', () => {
    const viejo = mov('casado', {}, 'folvy', 'propuesto')
    expect(bandejaDe(viejo)).toBe('casados')
    expect(bandejaDe(mov('casado', {}, 'persona'))).toBeNull()
    expect(enBandeja(viejo, 'todos')).toBe(true)
  })
  it('los contadores y la banda: sin «por validar», aunque quede un asiento propuesto de antes', () => {
    const movs = [mov('casado'), mov('casado', {}, 'folvy', 'propuesto'), mov('casado', {}, 'persona'), mov('propuesto'), mov('por_aclarar')]
    const c = cuadreDe(movs, null, null, '2026-10')
    expect(c.cuenta).toEqual({ confirmar: 1, aclarar: 1, casados: 2, todos: 5 })
    expect(c.frase).toBe('He casado yo 2 de 5 movimientos de octubre. Te quedan 1 por confirmar y 1 por aclarar.')
    expect(cuadreDe([mov('casado'), mov('casado', {}, 'folvy', 'propuesto')], null, null, '2026-10').frase).toBe('He casado yo 2 de 2 movimientos de octubre. No te queda nada.')
  })
  it('Conciliar (la rejilla) cuenta lo mismo: por confirmar y por aclarar, nada de lo conciliado', () => {
    expect(porRevisar([mov('casado', {}, 'folvy', 'propuesto'), mov('casado'), mov('propuesto'), mov('por_aclarar'), mov('posible_repetido')])).toBe(3)
  })
})

describe('lo que dice al conciliar: ya está contabilizado', () => {
  it('«Confirmados los 2: sus asientos ya están contabilizados.»; con uno, en singular', () => {
    expect(textoConfirmados(2)).toBe('Confirmados los 2: sus asientos ya están contabilizados.')
    expect(textoConfirmados(1)).toBe('Confirmado: su asiento ya está contabilizado.')
    expect(YA_CONTABILIZADO).toBe('Su asiento ya está contabilizado')
  })
})

describe('el número de Bancos en el menú y el Inicio: para confirmar y por aclarar', () => {
  it('el chip: para confirmar y por aclarar, sin «por validar»', () => {
    const c = cuentasDePendientes({ comprasDecidir: 0, facturasParaMirar: 0, facturasPorAclarar: 0, asientosPorValidar: 0, bancosConfirmar: 5, bancosAclarar: 57 })
    expect(c.bancos).toBe(62)
    expect(c).not.toHaveProperty('bancosValidar')
    expect(frasesDeLaBarra(c).bancos).toBe('5 para confirmar, 57 por aclarar')
  })
})

describe('un asiento del banco que quedara propuesto (de antes del R08) se decide en Asientos', () => {
  it('no tiene otro sitio: Bancos ya no lo valida', () => {
    expect(seDecideEnSuSitio({ estado: 'propuesto', origen: 'bank' })).toBeNull()
    expect(Object.keys(NOMBRE_SITIO)).not.toContain('bancos')
  })
})

// La base, igual (20261216T0100, Julio, 08/12): conta_pendientes sin bancos_validar, y el contador de Asientos ya no
// aparta lo propuesto del banco (lo mismo que dice lib/diario: se decide en Asientos).
describe('la base: conta_pendientes sin «Por validar» de Bancos', () => {
  const MIG = 'supabase/migrations/20261216T0100_bancos_quitar_validar_de_la_base.sql'
  const DOWN = 'supabase/vuelta-atras/20261216T0100_bancos_quitar_validar_de_la_base.down.sql'
  const sinComentarios = (s: string) => s.replace(/--.*$/gm, '')
  const t = readFileSync(MIG, 'utf8')
  const cuerpo = sinComentarios(t.slice(t.indexOf('create or replace function public.conta_pendientes'), t.indexOf('end $$;')))

  it('devuelve sus siete claves, sin bancos_validar, y no mira los casados', () => {
    const ret = cuerpo.slice(cuerpo.indexOf('return jsonb_build_object('))
    expect([...ret.matchAll(/'([a-z_]+)', /g)].map((m) => m[1])).toEqual(['compras_decidir', 'compras_filas', 'facturas_para_mirar', 'facturas_por_aclarar',
      'asientos_por_validar', 'bancos_confirmar', 'bancos_aclarar'])
    expect(cuerpo).not.toMatch(/bancos_validar|v_validar|bank_match|'casado'/)
  })
  it('asientos_por_validar solo aparta lo propuesto de una recibida (no el banco), como seDecideEnSuSitio', () => {
    expect(cuerpo).toContain("and not (e.status = 'propuesto' and e.source_type = 'supplier_invoice')")
    expect(cuerpo).not.toMatch(/source_type in \(/)
    expect(seDecideEnSuSitio({ estado: 'propuesto', origen: 'bank' })).toBeNull()
    expect(seDecideEnSuSitio({ estado: 'propuesto', origen: 'supplier_invoice' })).toBe('recibidas')
  })
  it('cambia en caliente, declarado, con respaldo antes y su vuelta atrás desde el respaldo', () => {
    expect(t.split('\n').filter((l) => /^-- cambia:/.test(l))).toEqual([
      '-- cambia: public.conta_pendientes · prueba: supabase/staging/sql/20261216_bancos_quitar_validar_de_la_base_prueba.sql'])
    expect(t.indexOf("select public._respaldar_funcion('public.conta_pendientes(uuid)', '20261216T0100_bancos_quitar_validar_de_la_base');"))
      .toBeLessThan(t.indexOf('create or replace function public.conta_pendientes'))
    expect(readFileSync(DOWN, 'utf8')).toContain("select public._restaurar_funcion('public.conta_pendientes(uuid)', '20261216T0100_bancos_quitar_validar_de_la_base');")
    expect(sinComentarios(t)).not.toMatch(/\b(insert\s+into|update\s+public\.|delete\s+from|grant|revoke|drop\s+)/i)
  })
})
