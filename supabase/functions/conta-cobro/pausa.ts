// supabase/functions/conta-cobro/pausa.ts
//
// C4 (16/12/2026) · Pausar y reanudar por tandas las suscripciones de GoCardless de una empresa. Lo llama conta-cobro con
// { accion: 'pausar' | 'reanudar', empresa, suscripciones: ['SB…'], comprobar?: true, confirmar?: { n, cent } }.
//
//   1. Lee EN VIVO cada suscripción (y, para reanudar, los cargos del cliente en el mes de su siguiente cargo) y decide
//      con _shared/cobro/pausa.ts qué se hace y qué se salta. Con «comprobar», contesta eso y no toca nada.
//   2. Si lo confirmado (cuántas y por cuánto al mes) no es lo de ahora, no toca nada.
//   3. Abre la tanda en el registro (conta_cobro_pausa_empezar: una suscripción no está en dos tandas a la vez), pausa o
//      reanuda una a una y cierra cada fila con lo que contestó GoCardless; al pausar, apunta los cargos que la
//      suscripción ya tenía creados (pausar no los anula).
//
// En real, con la clave de cobro y los tres cerrojos del C3, y además solo un administrador de la plataforma (Julio): la
// pausa real necesita su OK. En pruebas (sandbox), cualquier administradora o encargada de la cuenta.

import { BASES, cabeceras, type Entorno } from '../conta-gocardless-leer/lector.ts'
import { leerCargos, type CargoEnVivo } from '../_shared/cobro/frenos.ts'
import {
  cargosYaCreados, fraseFinal, leerSuscripcion, mesAlReanudar, pausaCuadra, queHacerAlPausar, queHacerAlReanudar, resumenDePausa,
  type AccionPausa, type QueHacer, type SuscripcionLeida, type UltimoDeSumied,
} from '../_shared/cobro/pausa.ts'

type Fila = Record<string, unknown>
const SB = /^SB[0-9A-Z]{4,40}$/i
const hoyEnMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())

export interface ConexionPausa { entorno: Entorno; lectura: string; escritura: string }
/** UB1 · Una orden del cobro con un botón: en vez de lo confirmado de la tanda, cada suscripción por el importe del «Sí» y con su permiso justo antes. */
export interface PausaDeOrden {
  esperado(sub: string): number | undefined
  permiso(sub: string, cent: number): Promise<{ porque: string; todo: boolean } | null>
}
export interface Respuesta { status: number; body: Fila }

/** El mensaje de error de GoCardless, en una línea. */
async function errorDeGc(r: Response): Promise<string> {
  const b = await r.json().catch(() => null) as { error?: { message?: string; errors?: { message?: string; reason?: string }[] } } | null
  const m = [b?.error?.message, ...(b?.error?.errors ?? []).map((e) => e.message ?? e.reason)].filter(Boolean).join(' · ')
  return `GoCardless contestó ${r.status}${m ? `: ${m}` : ''}`
}

async function leerCargosDelCliente(entorno: Entorno, token: string, cliente: string, desde: string, hasta?: string): Promise<CargoEnVivo[]> {
  const q = `customer=${encodeURIComponent(cliente)}&charge_date[gte]=${desde}${hasta ? `&charge_date[lte]=${hasta}` : ''}&limit=500`
  const r = await fetch(`${BASES[entorno]}/payments?${q}`, { headers: cabeceras(token) })
  if (!r.ok) throw new Error(await errorDeGc(r))
  return leerCargos(await r.json())
}

// deno-lint-ignore no-explicit-any
export async function pausarOReanudar(admin: any, empresa: string, cx: ConexionPausa, cuerpo: Fila, quien: string, quienId: string | null, orden?: PausaDeOrden): Promise<Respuesta> {
  const accion: AccionPausa = cuerpo.accion === 'reanudar' ? 'reanudar' : 'pausar'
  const pedidas = [...new Set((Array.isArray(cuerpo.suscripciones) ? cuerpo.suscripciones : []).map((x) => String(x).trim()))]
  if (!pedidas.length) return { status: 400, body: { error: 'Marca las suscripciones de la tanda.' } }
  if (pedidas.length > 150) return { status: 400, body: { error: 'Una tanda es de 150 suscripciones como mucho.' } }
  if (pedidas.some((x) => !SB.test(x))) return { status: 400, body: { error: 'Alguna suscripción no tiene forma de suscripción de GoCardless (SB…).' } }

  // Solo las de ESTA empresa (la copia de su GoCardless), con su cliente.
  const { data: copia, error: e1 } = await admin.from('conta_gc_suscripcion').select('gc_id, gc_cliente_id, importe').eq('company_id', empresa).in('gc_id', pedidas)
  if (e1) throw new Error(`No se han podido leer las suscripciones: ${e1.message}`)
  const deAqui = new Map(((copia ?? []) as Fila[]).map((x) => [String(x.gc_id), x]))
  const fuera = pedidas.filter((x) => !deAqui.has(x))
  if (fuera.length) return { status: 400, body: { error: `${fuera.length === 1 ? 'Una suscripción no es' : `${fuera.length} suscripciones no son`} del GoCardless de esta empresa (${fuera.slice(0, 3).join(', ')}): no se toca nada.` } }
  const clientes = [...new Set([...deAqui.values()].map((x) => String(x.gc_cliente_id ?? '')).filter(Boolean))]
  const { data: nom } = await admin.from('conta_gc_cliente').select('gc_id, nombre').eq('company_id', empresa).in('gc_id', clientes.length ? clientes : ['-'])
  const nombres = new Map(((nom ?? []) as Fila[]).map((x) => [String(x.gc_id), String(x.nombre ?? '')]))
  const ultimos: Record<string, UltimoDeSumied> = {}
  if (accion === 'reanudar') {
    const { data: u, error: e2 } = await admin.rpc('conta_cobro_pausa_ultimo', { p_company: empresa, p_subs: pedidas })
    if (e2) throw new Error(`No se ha podido leer el registro de pausas: ${e2.message}`)
    Object.assign(ultimos, u ?? {})
  }

  // 1 · En vivo, de cinco en cinco. Lo que no se puede leer se salta (nunca se toca a ciegas).
  const hoy = hoyEnMadrid()
  type Plan = { id: string; cliente: string | null; nombre: string; sub: SuscripcionLeida | null; que: QueHacer; importeCent: number }
  const plan: Plan[] = []
  for (let i = 0; i < pedidas.length; i += 5) {
    plan.push(...await Promise.all(pedidas.slice(i, i + 5).map(async (id): Promise<Plan> => {
      const c = deAqui.get(id)!
      const cliente = c.gc_cliente_id ? String(c.gc_cliente_id) : null
      const nombre = (cliente && nombres.get(cliente)) || cliente || id
      const importeCopia = Math.round(Number(c.importe ?? 0) * 100)
      try {
        const r = await fetch(`${BASES[cx.entorno]}/subscriptions/${encodeURIComponent(id)}`, { headers: cabeceras(cx.lectura) })
        if (!r.ok) throw new Error(await errorDeGc(r))
        const sub = leerSuscripcion(await r.json())
        let que: QueHacer
        if (accion === 'pausar') que = queHacerAlPausar(sub)
        else {
          que = queHacerAlReanudar(sub, ultimos[id] ?? null, [])
          if (que.tipo === 'hacer') {
            if (!cliente) que = { tipo: 'saltar', porque: 'Sin cliente de GoCardless: no se pueden mirar sus cargos antes de reanudar.' }
            else {
              const { desde, hasta } = mesAlReanudar(sub, hoy)
              que = queHacerAlReanudar(sub, ultimos[id] ?? null, await leerCargosDelCliente(cx.entorno, cx.lectura, cliente, desde, hasta))
            }
          }
        }
        return { id, cliente, nombre, sub, que, importeCent: sub.importeCent }
      } catch (e) {
        return { id, cliente, nombre, sub: null, que: { tipo: 'saltar', porque: `${e instanceof Error ? e.message : String(e)}: no se toca sin mirar antes.` }, importeCent: importeCopia }
      }
    })))
  }
  if (orden) for (const p of plan) {
    if (p.que.tipo === 'hacer' && orden.esperado(p.id) !== p.importeCent) p.que = { tipo: 'saltar', porque: 'Su importe en GoCardless ya no es el que se confirmó.' }
  }
  const resumen = resumenDePausa(accion, plan)
  const detalle = plan.map((p) => ({ id: p.id, cliente: p.nombre, importe_cent: p.importeCent, estado: p.sub?.estado ?? null,
    proximo: p.sub?.proximos[0] ?? null, hacer: p.que.tipo === 'hacer', porque: p.que.tipo === 'saltar' ? p.que.porque : null }))
  if (cuerpo.comprobar === true) return { status: 200, body: { ok: true, entorno: cx.entorno, resumen, filas: detalle, frase: `Comprobado en GoCardless: ${resumen.frase}` } }
  if (!orden && !pausaCuadra(resumen, cuerpo.confirmar as Fila | null)) {
    return { status: 409, body: { error: `Lo que confirmaste ya no es lo de ahora en GoCardless (${resumen.frase}): no se ha tocado nada. Vuelve a comprobar.`, resumen, filas: detalle } }
  }
  const saltada = (p: Plan, porque: string, todo = false): Fila => ({ id: p.id, cliente: p.nombre, estado: 'saltada', estado_gc: p.sub?.estado ?? null, importe_cent: p.importeCent, porque, ...(todo ? { todo } : {}) })
  if (orden && resumen.n === 0) return { status: 200, body: { ok: true, frase: resumen.frase, hechas: 0, fallos: 0, saltadas: resumen.saltadas, filas: plan.map((p) => saltada(p, p.que.tipo === 'saltar' ? p.que.porque : '')) } }
  if (resumen.n === 0) return { status: 400, body: { error: `No hay nada que ${accion === 'pausar' ? 'pausar' : 'reanudar'}: ${resumen.frase}`, filas: detalle } }

  // 2 · La tanda en el registro.
  const { data: t, error: e3 } = await admin.rpc('conta_cobro_pausa_empezar', {
    p_company: empresa, p_entorno: cx.entorno, p_accion: accion, p_quien: quien, p_quien_id: quienId,
    p_filas: plan.map((p) => ({ gc_suscripcion_id: p.id, gc_cliente_id: p.cliente, cliente: p.nombre, importe_cent: p.importeCent,
      estado_gc_antes: p.sub?.estado ?? null, proximo_antes: p.sub?.proximos[0] ?? null, hacer: p.que.tipo === 'hacer',
      porque: p.que.tipo === 'saltar' ? p.que.porque : null })),
  })
  if (e3) return { status: 409, body: { error: e3.message } }
  const filasReg = ((t as Fila).filas ?? {}) as Record<string, string>

  // 3 · Una a una.
  let hechas = 0, cent = 0, fallos = 0, conCargo = 0
  const resultado: Fila[] = []
  for (const p of plan) {
    if (p.que.tipo !== 'hacer') { resultado.push(orden ? saltada(p, p.que.porque) : { id: p.id, cliente: p.nombre, estado: 'saltada', porque: p.que.porque }); continue }
    const fila = filasReg[p.id]
    const no = orden ? await orden.permiso(p.id, p.importeCent) : null
    if (no) {
      const { error: eN } = await admin.rpc('conta_cobro_pausa_acabar', { p_fila: fila, p_estado: 'fallo', p_estado_gc: null, p_proximo: null, p_cargos: [], p_porque: `No se ha pausado: ${no.porque}.` })
      if (eN) console.error(`conta-cobro · C4 · cerrar ${p.id} · ${eN.message}`)
      fallos++
      resultado.push(saltada(p, no.porque, no.todo))
      continue
    }
    let estado: 'hecha' | 'fallo' = 'fallo', estadoGc: string | null = null, proximo: string | null = null, porque: string | null = null
    let ya: CargoEnVivo[] = []
    try {
      const r = await fetch(`${BASES[cx.entorno]}/subscriptions/${encodeURIComponent(p.id)}/actions/${accion === 'pausar' ? 'pause' : 'resume'}`, {
        method: 'POST', headers: { ...cabeceras(cx.escritura), 'Content-Type': 'application/json' }, body: JSON.stringify({ data: {} }),
      })
      if (!r.ok) porque = await errorDeGc(r)
      else {
        const s = leerSuscripcion(await r.json())
        estado = 'hecha'; estadoGc = s.estado; proximo = s.proximos[0] ?? null
        if (accion === 'pausar' && p.cliente) {
          try { ya = cargosYaCreados(p.id, await leerCargosDelCliente(cx.entorno, cx.lectura, p.cliente, hoy), hoy) }
          catch (e) { porque = `Pausada, pero no se han podido mirar sus cargos ya creados (${e instanceof Error ? e.message : String(e)}).` }
          if (ya.length) porque = `Ya tenía ${ya.length === 1 ? 'su cargo creado' : `${ya.length} cargos creados`} (${ya.map((c) => `${c.id} el ${c.fecha}`).join(', ')}): pausar no lo anula.`
        }
      }
    } catch (e) {
      porque = `No se sabe si GoCardless lo ha hecho (${e instanceof Error ? e.message : String(e)}): vuelve a comprobar.`
    }
    const { error: e4 } = await admin.rpc('conta_cobro_pausa_acabar', { p_fila: fila, p_estado: estado, p_estado_gc: estadoGc, p_proximo: proximo,
      p_cargos: ya.map((c) => ({ id: c.id, importe_cent: c.importeCent, fecha: c.fecha, estado: c.estado })), p_porque: porque })
    if (e4) console.error(`conta-cobro · C4 · cerrar ${p.id} · ${e4.message}`)
    if (estado === 'hecha') { hechas++; cent += p.importeCent; if (ya.length) conCargo++ } else fallos++
    resultado.push({ id: p.id, cliente: p.nombre, estado, estado_gc: estadoGc, proximo, porque, cargos_ya_creados: ya.length })
  }
  const frase = fraseFinal(accion, hechas, cent, fallos, resumen.saltadas, conCargo)
  return { status: 200, body: { ok: fallos === 0, entorno: cx.entorno, lote: (t as Fila).lote, frase, hechas, fallos, saltadas: resumen.saltadas, filas: resultado } }
}
