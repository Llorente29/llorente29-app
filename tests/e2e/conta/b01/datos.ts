// tests/e2e/conta/b01/datos.ts
//
// B01 · Lo que comparten las dos pruebas de staging del frente B (motor y
// pantallas): el Norma 43 inventado de los tres bancos de la semilla
// (supabase/seeds/conta/seed_b01_staging.sql), el cliente de la base con la
// sesión del administrador de A (la misma RLS que la pantalla) y «deshacer
// todo», que deja los bancos B01 sin casados vivos ni propuestas.
// Datos inventados. Ninguna tarjeta dada de alta sobrevive a una prueba.

import { createClient } from '@supabase/supabase-js'
import { STAGING_URL, anonKey, pedirSesion, CUENTA_A, enCarril } from '../sesion'
import { escribirNorma43 } from '@/modules/conta/lib/norma43'
import type { Bd, Consulta } from '@/modules/conta/services/bancosNucleo'

export const EMPRESA_A = enCarril('3b34403a-a7d6-4a48-a8d7-737e8cababdc')
export const BANCOS_B01 = ['b0100000-0000-4000-8000-0000000000b1', 'b0100000-0000-4000-8000-0000000000b2', 'b0100000-0000-4000-8000-0000000000b3'].map((id) => enCarril(id))

export const FICHERO = escribirNorma43([
  { entidad: '0182', oficina: '9101', cuenta: '0000000011', nombre: 'TABERNA DE PRUEBA NORTE', desde: '2026-10-01', hasta: '2026-10-13', saldoInicialCent: 4_500_000, movimientos: [
    { fecha: '2026-10-02', importeCent: -49_888, comun: '03', ref1: '000000000477', concepto: 'RECIBO SUMINISTROS B01 DEL NORTE FRA B01-0477' },
    { fecha: '2026-10-03', importeCent: -1_250, comun: '17', concepto: 'COMISION MANTENIMIENTO' },
    { fecha: '2026-10-06', importeCent: -150_000, comun: '04', concepto: 'TRASPASO A CUENTA B01 SUR' },
    { fecha: '2026-10-08', importeCent: 341_218, comun: '04', ref2: 'B01-LIQ-0107', concepto: 'TRANSFERENCIA DE GLOVO LIQUIDACION 1-7 OCT' },
    { fecha: '2026-10-09', importeCent: -310_477, comun: '15', concepto: 'ADEUDO TGSS CUOTAS SEPTIEMBRE' },
    { fecha: '2026-10-09', importeCent: 127_817, comun: '04', ref1: '000000088213', concepto: 'TRANSFERENCIA RECIBIDA REF 88213' },
    { fecha: '2026-10-10', importeCent: -8_640, comun: '12', concepto: 'PAGO CON TARJETA MERCADO CENTRAL 0937' },
    { fecha: '2026-10-13', importeCent: -25_000, comun: '04', concepto: 'TRANSFERENCIA A SUMINISTROS B01 DEL NORTE' },
  ] },
  { entidad: '0182', oficina: '9102', cuenta: '0000000012', nombre: 'TABERNA DE PRUEBA NORTE', desde: '2026-10-01', hasta: '2026-10-13', saldoInicialCent: 800_000, movimientos: [
    { fecha: '2026-10-06', importeCent: 150_000, comun: '04', concepto: 'TRASPASO DE CUENTA B01 NORTE' },
    { fecha: '2026-10-07', importeCent: -4_530, comun: '03', concepto: 'RECIBO TELEFONO' },
    { fecha: '2026-10-12', importeCent: -310, comun: '17', concepto: 'COMISION TRANSFERENCIA' },
  ] },
  { entidad: '0182', oficina: '9103', cuenta: '0000000013', nombre: 'TABERNA DE PRUEBA NORTE', desde: '2026-10-01', hasta: '2026-10-13', saldoInicialCent: 250_000, movimientos: [
    { fecha: '2026-10-05', importeCent: 200_000, comun: '02', concepto: 'INGRESO EFECTIVO' },
    { fecha: '2026-10-11', importeCent: -22_000, comun: '04', concepto: 'TRANSFERENCIA A HERMANOS RUIZ' },
    { fecha: '2026-10-12', importeCent: -6_000, comun: '12', concepto: 'PAGO CON TARJETA GASOLINERA' },
    // Respuesta 3: un pago con una tarjeta que nadie ha dado de alta → «Por aclarar: tarjeta acabada en 1234, ¿de quién es?».
    { fecha: '2026-10-13', importeCent: -3_475, comun: '12', concepto: 'COMPRA TARJ. 1234 FERRETERIA LOPEZ' },
  ] },
])

type Fila = Record<string, unknown>

/** La base con la sesión del administrador de A. */
export async function baseDeA() {
  const sesion = await pedirSesion(CUENTA_A.email)
  const cliente = createClient(STAGING_URL, anonKey(), {
    global: { headers: { Authorization: `Bearer ${sesion.access_token}` } }, auth: { persistSession: false, autoRefreshToken: false },
  })
  const bd: Bd = {
    tabla: (t) => cliente.from(t) as unknown as Consulta,
    rpc: async <T,>(nombre: string, args: Record<string, unknown>) => {
      const { data, error } = await cliente.rpc(nombre, args)
      if (error) throw new Error(`${nombre}: ${error.message}`)
      return data as T
    },
  }
  /**
   * El libro de A, para comparar antes y después de una prueba de Bancos («como estaba»):
   *   · asientos: cuántos hay, sin los anulados ni sus contraasientos. Deshacer lo conciliado quita el asiento del
   *     diario si es el último de su serie y de la cadena; si no (otro detrás, o un deshacer de la propia prueba en
   *     medio), lo anula con su contraasiento (R08, #747), y ese par se queda en el diario, como debe;
   *   · saldos: el saldo de cada cuenta (en céntimos) en cada fecha con apuntes (journal_ledger: validado y anulado, la vara del
   *     Mayor y del cuadre de Bancos). Un anulado con su contraasiento deja el saldo como si no hubiera pasado nada
   *     en CUALQUIER fecha (Julio, 08/12: 20261216T0200, el contraasiento lleva la fecha del anulado). Con el
   *     contraasiento de hoy, la 572 de octubre contaba el movimiento dos veces y aquí sale distinto.
   */
  const libroDeA = async (): Promise<{ asientos: number; saldos: Record<string, string> }> => {
    const filas: Fila[] = []
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await cliente.from('journal_entry').select('id, status, source_type, reverses_entry_id').eq('company_id', EMPRESA_A)
        .order('id').range(desde, desde + 999)
      if (error) throw new Error(`los asientos de A: ${error.message}`)
      filas.push(...((data ?? []) as Fila[]))
      if ((data ?? []).length < 1000) break
    }
    const anulados = new Set(filas.filter((e) => e.status === 'anulado').map((e) => String(e.id)))
    const asientos = filas.filter((e) => !anulados.has(String(e.id)) && !(e.source_type === 'reversal' && anulados.has(String(e.reverses_entry_id)))).length
    const suma = new Map<string, number>()
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await cliente.from('journal_ledger').select('line_id, account_code, entry_date, debit, credit').eq('company_id', EMPRESA_A)
        .order('line_id').range(desde, desde + 999)
      if (error) throw new Error(`el libro de A: ${error.message}`)
      for (const l of (data ?? []) as Fila[]) {
        const k = `${String(l.account_code)} ${String(l.entry_date)}`
        suma.set(k, (suma.get(k) ?? 0) + Math.round(Number(l.debit) * 100) - Math.round(Number(l.credit) * 100))
      }
      if ((data ?? []).length < 1000) break
    }
    // El saldo de cada cuenta a cada fecha: lo acumulado, por cuenta y en orden de fecha; solo las fechas con apuntes.
    const saldos: Record<string, string> = {}
    const porCuenta = new Map<string, [string, number][]>()
    for (const [k, v] of suma) { const [c, d] = k.split(' '); porCuenta.set(c, [...(porCuenta.get(c) ?? []), [d, v]]) }
    for (const [c, dias] of [...porCuenta].sort(([a], [b]) => a.localeCompare(b))) {
      let acumulado = 0
      for (const [d, v] of dias.sort(([a], [b]) => a.localeCompare(b))) { acumulado += v; if (v !== 0) saldos[`${c} ${d}`] = `${acumulado} céntimos` }
    }
    return { asientos, saldos }
  }
  /**
   * Sin casados vivos ni propuestas en los bancos B01, y sin tarjetas dadas de alta en ellos.
   * Desde el R08 (#747, 20/11) conciliar deja el asiento VALIDADO, y deshacer lo quita del diario solo si es el
   * último de su serie y de la cadena; si no, lo anula con su contraasiento (dos asientos más). Así que se deshace
   * del último al primero (cadena de huellas, de mayor a menor): cada uno es el último cuando le toca y el libro
   * de A queda como estaba. En el orden de la base, quedaban anulados (s01d: 174 antes, 182 después). Lo que no es
   * el último cuando le toca (porque la prueba deshizo algo en medio) se anula, y libroDeA lo cuenta como debe.
   */
  const deshacerTodo = async (motivo: string) => {
    const { data: vivos } = await cliente.from('bank_match').select('id, movement_id, kind, journal_entry_id, bank_movement!inner(treasury_account_id)')
      .eq('status', 'vivo').in('bank_movement.treasury_account_id', BANCOS_B01)
    const asientos = [...new Set(((vivos ?? []) as Fila[]).map((v) => v.journal_entry_id).filter(Boolean).map(String))]
    const { data: cadena, error: errCadena } = asientos.length
      ? await cliente.from('journal_entry').select('id, chain_seq').in('id', asientos)
      : { data: [], error: null }
    if (errCadena) throw new Error(`la cadena de los asientos de Bancos: ${errCadena.message}`)
    const seq = new Map(((cadena ?? []) as Fila[]).map((e) => [String(e.id), e.chain_seq == null ? -1 : Number(e.chain_seq)]))
    const enOrden = [...((vivos ?? []) as Fila[])].sort((a, b) => (seq.get(String(b.journal_entry_id)) ?? -1) - (seq.get(String(a.journal_entry_id)) ?? -1))
    const hechos = new Set<string>()
    for (const v of enOrden) {
      if (hechos.has(String(v.id))) continue
      const r = await bd.rpc<{ deshechos: string[] }>('bank_deshacer', { p_match: v.id, p_motivo: motivo })
      for (const d of r.deshechos ?? []) hechos.add(String(d))
    }
    const { data: pendientes } = await cliente.from('bank_movement').select('id').in('treasury_account_id', BANCOS_B01).in('status', ['propuesto', 'por_aclarar'])
    for (const m of (pendientes ?? []) as Fila[]) await bd.rpc('bank_proponer', { p_movement: m.id, p_estado: 'pendiente', p_confianza: null, p_porque: null, p_propuesta: null })
    const { data: tarjetas } = await cliente.from('bank_card').select('id').in('treasury_account_id', BANCOS_B01).eq('is_active', true)
    for (const t of (tarjetas ?? []) as Fila[]) await bd.rpc('bank_tarjeta_baja', { p_id: t.id })
  }
  return { cliente, bd, libroDeA, deshacerTodo }
}

/**
 * La limpieza del final de una prueba de Bancos (W, 16/10): sale en rojo cuando
 * staging va cargado porque `bank_deshacer` choca con el motor de conciliación
 * que la página aún tiene en marcha (la pasada del agente, una recarga). No es
 * volumen: 1.222 llamadas, 29 ms de media. Así que:
 *   · primero se CIERRA la página (su motor deja de correr), y después se deshace;
 *   · si el cuerpo de la prueba ya había fallado, su error es el que sale: el de
 *     la limpieza se apunta en el registro y no lo tapa.
 */
export async function conLimpieza(page: { close: () => Promise<void> }, cuerpo: () => Promise<void>, limpieza: () => Promise<void>): Promise<void> {
  let fallo: unknown = null
  try {
    await cuerpo()
  } catch (e) {
    fallo = e
  }
  await page.close().catch(() => {})
  try {
    await limpieza()
  } catch (e) {
    if (!fallo) throw e
    console.log(`[limpieza] también ha fallado (el error de la prueba va arriba): ${e instanceof Error ? e.message : String(e)}`)
  }
  if (fallo) throw fallo
}
