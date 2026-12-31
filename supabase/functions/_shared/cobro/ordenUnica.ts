// supabase/functions/_shared/cobro/ordenUnica.ts
//
// UB1 (31/12/2026) · COBRAR EL MES CON UN SOLO BOTÓN: la cabeza pura de la orden única.
// El «Sí» de Julio guarda, por cliente, lo confirmado (céntimos). Cada tanda del servidor recalcula y esta función decide, por cliente:
//   · si sigue DENTRO (lo de ahora es, al céntimo, lo confirmado) o queda FUERA con su motivo (nunca frena a los demás);
//   · qué PASO le toca: notas → avisos → pausas (solo si tiene alguna) → cargos. El orden no cambia: avisar y pausar antes de cargar.
// Reanudar no repite: un paso hecho no se vuelve a dar, y un paso a medias se apunta «empezado» antes de enviar (el envío usa su clave).
// Puro; lo prueba tests/unit/modules/conta/gestoria/cuotas/ordenUnica.test.ts.

export const PASOS = ['nota', 'aviso', 'pausa', 'cargo'] as const
export type Paso = (typeof PASOS)[number]

export interface Confirmado { party_id: string; cobrar_cent: number; tienePausa: boolean }
export interface Ahora { party_id: string; cobrar_cent: number | null; parado?: string | null; duda?: boolean }
export interface Avance { party_id: string; hechos: Paso[]; empezado?: Paso | null; fuera?: string | null }

export type Decision =
  | { party_id: string; tipo: 'hecho' }
  | { party_id: string; tipo: 'fuera'; motivo: string }
  | { party_id: string; tipo: 'siguiente'; paso: Paso; reanuda: boolean }

/** Pasos que le tocan a un cliente: la pausa solo si queda alguna en GoCardless. */
export function pasosDe(c: Confirmado): Paso[] {
  return PASOS.filter((p) => p !== 'pausa' || c.tienePausa)
}

/** Qué hacer ahora con cada cliente confirmado. Un cliente ya fuera se queda fuera; no entra nadie que no estuviera en el «Sí». */
export function decidir(confirmados: Confirmado[], ahora: Ahora[], avances: Avance[]): Decision[] {
  const vivo = new Map(ahora.map((a) => [a.party_id, a]))
  const hecho = new Map(avances.map((a) => [a.party_id, a]))
  return confirmados.map((c): Decision => {
    const av = hecho.get(c.party_id) ?? { party_id: c.party_id, hechos: [] }
    if (av.fuera) return { party_id: c.party_id, tipo: 'fuera', motivo: av.fuera }
    const pasos = pasosDe(c)
    const quedan = pasos.filter((p) => !av.hechos.includes(p))
    if (quedan.length === 0) return { party_id: c.party_id, tipo: 'hecho' }
    const v = vivo.get(c.party_id)
    // Una vez cargado nada se discute; antes del cargo, lo de ahora tiene que ser lo confirmado.
    if (!v) return { party_id: c.party_id, tipo: 'fuera', motivo: 'ya no está en el cobro del mes' }
    if (v.parado) return { party_id: c.party_id, tipo: 'fuera', motivo: v.parado }
    if (v.duda) return { party_id: c.party_id, tipo: 'fuera', motivo: 'tiene una duda sin contestar' }
    if (v.cobrar_cent !== c.cobrar_cent) return { party_id: c.party_id, tipo: 'fuera', motivo: `ha cambiado: confirmado ${c.cobrar_cent} cént., ahora ${v.cobrar_cent ?? 'sin importe'}` }
    const paso = quedan[0]
    return { party_id: c.party_id, tipo: 'siguiente', paso, reanuda: av.empezado === paso }
  })
}

/** La cifra del «Sí» (norma 9): n y total de los que entran. */
export function cifraDelSi(confirmados: Confirmado[]): { n: number; total_cent: number } {
  return { n: confirmados.length, total_cent: confirmados.reduce((s, c) => s + c.cobrar_cent, 0) }
}

/** Resumen final: dentro (hechos) + fuera = confirmados; el total hecho es la suma de los hechos. Nunca «Hecho» a secas. */
export function resumen(confirmados: Confirmado[], decisiones: Decision[]) {
  const imp = new Map(confirmados.map((c) => [c.party_id, c.cobrar_cent]))
  const hechos = decisiones.filter((d) => d.tipo === 'hecho')
  const fuera = decisiones.filter((d): d is Extract<Decision, { tipo: 'fuera' }> => d.tipo === 'fuera')
  const faltan = decisiones.filter((d) => d.tipo === 'siguiente')
  return {
    hechos: hechos.length, hechos_cent: hechos.reduce((s, d) => s + (imp.get(d.party_id) ?? 0), 0),
    fuera: fuera.map((f) => ({ party_id: f.party_id, motivo: f.motivo })),
    faltan: faltan.length, acabado: faltan.length === 0,
  }
}
