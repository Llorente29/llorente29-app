// src/modules/conta/facturacion/recibos/datos.ts
//
// E9b · Lo que lee «Recibos y cobros», en tres llamadas a la vez (toda pantalla abre en menos de 1 s con los datos reales):
//   · conta_recibos_cobros (la 20261210T0625; E9e, la 1318): los recibos del mes, los pagadores sin ficha, lo leído, la
//     hora del cruce del banco (banco_cruzado_at) y lo que podría pagar cada recibo (propuestas);
//   · conta_impagados (la 20261210T0010 y la 0533): las cuotas devueltas con su pago atado, los avisos y las paradas;
//   · conta_recobro_parada (la tabla del R24r, solo lectura): quién paró cada recobro y cuándo (paso 2: «dice que ha
//     pagado» cuenta sus 5 días desde ahí).
// Y lo que escriben las operaciones sin envío (paso 2), con las funciones del R24r tal cual: conta_recobro_parar y
// conta_recobro_incobrable. Nada manda nada a ningún cliente.
// Nombres dentro de cadena (regla 40): conta_recibos_cobros, conta_impagados, conta_recobro_parada (recibo_id, parada,
// por, at), conta_recobro_parar(p_recibo, p_parada, p_quien_nombre) y conta_recobro_incobrable(p_recibo, p_quien_nombre),
// comprobados contra el esquema de producción el 10/12.

import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { ImpagadosBd, RecibosBd } from './modelo'

export interface DatosRecibos { recibos: RecibosBd; impagados: ImpagadosBd; ms: number }

type Parada = { recibo_id: string; parada: string; por: string | null; at: string }

async function leerParadas(empresa: string): Promise<Parada[]> {
  const { data, error } = await tabla('conta_recobro_parada').select('recibo_id, parada, por, at').eq('company_id', empresa)
  if (error) throw new Error(mensaje('No se han podido leer los avisos parados', error))
  return (data ?? []) as unknown as Parada[]
}

export async function leerRecibos(empresa: string, mes: string): Promise<DatosRecibos> {
  const t0 = performance.now()
  const [recibos, impagados, paradas] = await Promise.all([
    rpc<RecibosBd>('conta_recibos_cobros', { p_company: empresa, p_mes: mes }),
    rpc<ImpagadosBd>('conta_impagados', { p_company: empresa, p_hoy: null }),
    leerParadas(empresa),
  ])
  return {
    recibos: { mes, recibos: recibos?.recibos ?? [], sin_ficha: recibos?.sin_ficha ?? [], gocardless_leido_at: recibos?.gocardless_leido_at ?? null, bancos: recibos?.bancos ?? [],
      banco_cruzado_at: recibos?.banco_cruzado_at ?? null },
    impagados: {
      hoy: impagados?.hoy ?? new Date().toISOString().slice(0, 10), empresa: impagados?.empresa ?? 'la empresa', cuotas: impagados?.cuotas ?? [],
      cobros_sin_cuota: impagados?.cobros_sin_cuota ?? [], ajustes: impagados?.ajustes ?? { cada_dias: 3, avisos: 3, reclamar_solo: false },
      tpv: !!impagados?.tpv, iban: impagados?.iban ?? null, avisos: impagados?.avisos ?? [], paradas: impagados?.paradas ?? [],
      recibos_cerrados: impagados?.recibos_cerrados ?? [], paradas_detalle: paradas,
    },
    ms: Math.round(performance.now() - t0),
  }
}

/** Lo que dice la base cuando para, sin el nombre de la función delante: en pantalla, ni códigos ni jerga. */
async function sinNombre<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  try {
    return await rpc<T>(nombre, args)
  } catch (e) {
    throw new Error((e instanceof Error ? e.message : String(e)).replace(`${nombre}: `, ''), { cause: e })
  }
}

/** «Dice que ha pagado» o «Pausar los avisos» (con null, «Seguir con los avisos»). Devuelve la frase de la base. */
export async function pararRecobro(recibo: string, parada: 'dice_que_ha_pagado' | 'pausado' | null, quien: string | null): Promise<string> {
  const r = await sinNombre<{ frase: string }>('conta_recobro_parar', { p_recibo: recibo, p_parada: parada, p_quien_nombre: quien })
  return r?.frase ?? ''
}

/** «Incobrable o baja»: cada recibo de lo que debe. Devuelve la frase de la base. */
export async function darIncobrable(recibos: readonly string[], quien: string | null): Promise<string> {
  let frase = ''
  for (const id of recibos) frase = (await sinNombre<{ frase: string }>('conta_recobro_incobrable', { p_recibo: id, p_quien_nombre: quien }))?.frase ?? frase
  return frase
}
