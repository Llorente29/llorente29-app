// Bancos sin «Por validar» (Julio, 08/12). Desde el R08 (#747, 20/11) conciliar deja el asiento validado en la misma
// transacción (supabase/migrations/20261119T2040_r08_conciliar_valida.sql), y la bandeja «Por validar» de Bancos se
// quedaba siempre vacía mientras la pantalla seguía diciendo «sus asientos esperan en «Por validar»». Ahora: sin esa
// bandeja, sin su número en ninguna parte y con el texto que dice la verdad («ya están contabilizados»).
// Sustituye a pr2-bancos-validar.test.ts (S02 · PR 2, 22/10), que probaba la bandeja.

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
  it('bancos_validar de la base ya no suma ni sale en el chip', () => {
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
