// Bancos · deshacer lo conciliado deja el saldo como si no hubiera pasado nada (Julio, 08/12; 20261216T0200).
// Lo que no se puede quitar del diario se anula con un contraasiento de la MISMA fecha que el anulado: el par suma
// cero a cualquier fecha (bank_saldo_diario, bank_saldos_cuentas, el Mayor). Antes, con la de hoy, la 572 del mes
// del movimiento lo contaba dos veces (el anulado en el libro y el movimiento otra vez sin casar).

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const MIG = 'supabase/migrations/20261216T0200_bancos_deshacer_contraasiento_misma_fecha.sql'
const DOWN = 'supabase/vuelta-atras/20261216T0200_bancos_deshacer_contraasiento_misma_fecha.down.sql'
const PRUEBA = 'supabase/staging/sql/20261216_bancos_deshacer_misma_fecha_prueba.sql'
const t = readFileSync(MIG, 'utf8')
const sinComentarios = (s: string) => s.replace(/--.*$/gm, '')

describe('bank_deshacer: el contraasiento, con la fecha del anulado', () => {
  it('cambia un solo trozo: current_date por v_e.entry_date, y para si no está una sola vez', () => {
    expect(t).toContain("$v$        perform public.journal_entry_anular(v_e.id, 'Deshecho en Bancos: ' || trim(p_motivo), current_date, public.conta_nombre_actor());$v$")
    expect(t).toContain("perform public.journal_entry_anular(v_e.id, 'Deshecho en Bancos: ' || trim(p_motivo), v_e.entry_date, public.conta_nombre_actor());$n$")
    expect(t).toContain("/ length(v_viejo) <> 1 then\n    raise exception 'Bancos 0200: bank_deshacer no es la medida")
    expect(t).toContain("execute replace(v_def, v_viejo, v_nuevo);")
  })
  it('declarado, con respaldo antes de cambiar y su vuelta atrás desde el respaldo', () => {
    expect(t.split('\n').filter((l) => /^-- cambia:/.test(l))).toEqual([`-- cambia: public.bank_deshacer · prueba: ${PRUEBA}`])
    expect(t.indexOf("perform public._respaldar_funcion('public.bank_deshacer(uuid,text)', '20261216T0200_bancos_deshacer_contraasiento_misma_fecha');"))
      .toBeLessThan(t.indexOf('execute replace('))
    expect(readFileSync(DOWN, 'utf8')).toContain("select public._restaurar_funcion('public.bank_deshacer(uuid,text)', '20261216T0200_bancos_deshacer_contraasiento_misma_fecha');")
    expect(sinComentarios(t)).not.toMatch(/\b(insert\s+into|update\s+public\.|delete\s+from|grant|revoke|drop\s+)/i)
  })
  it('la prueba de staging mira la fecha del contraasiento y los saldos a cada fecha, con las dos varas', () => {
    const p = readFileSync(PRUEBA, 'utf8')
    for (const x of ["c.entry_date <> date '2026-11-13'", 'public.bank_saldo_diario(', 'public.bank_saldos_cuentas(', `\\i ${DOWN}`, `\\i ${MIG}`, 'rollback;']) expect(p).toContain(x)
  })
})
