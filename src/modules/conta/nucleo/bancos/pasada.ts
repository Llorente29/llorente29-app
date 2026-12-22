// src/modules/conta/nucleo/bancos/pasada.ts
//
// B32 · El aspecto nuevo concilia como el de antes. En el aspecto antiguo, Bancos (BancosPage) hace la pasada del día del
// agente (conciliar lo pendiente y cruzar los cobros de clientes, K14) la primera vez que alguien lo abre cada día. En el
// núcleo, Tesorería y Conciliar no la hacían ni tenían cómo lanzarla a mano: el 10/12 QBO subió un extracto con 40
// movimientos que no se conciliaron hasta la pasada de la noche.
//
// Aquí, lo que comparten las dos pantallas, con la MISMA función de siempre (pasarAgente, que desde el B31 nunca lanza y
// deja el fallo en «Lo que ha hecho Folvy»):
//   · la pasada del día al abrir, una vez por empresa y día (bank_agente_toca_hoy, como BancosPage);
//   · «Conciliar ahora», a mano;
//   · una pasada cada vez por empresa: si Tesorería y Conciliar están abiertas a la vez, o se lee un extracto mientras
//     corre la del día, la segunda espera a la primera (no dos conciliaciones a la vez sobre lo mismo);
//   · lo que se dice: mientras corre, que corre; al acabar, con cifras (regla 8); si falla, las frases del B31.

import { useCallback, useEffect, useRef, useState } from 'react'
import { agenteTocaHoy, pasarAgente, type PasadaHecha } from '@/modules/conta/services/bancosPantallas'
import type { ResultadoConciliar } from '@/modules/conta/services/bancosService'
import { fraseNoAplica, frasesDeFallo } from '@/modules/conta/lib/pasadaAgente'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { fraseCobros } from '../../../../../supabase/functions/_shared/cobro/porBancoBd.ts'

/** Quién lanza la pasada: la del día al abrir, «Conciliar ahora» o la lectura de un extracto. */
export type ComoPasa = 'dia' | 'mano' | 'extracto'

const varios = (n: number, uno: string, muchos: string) => `${n} ${n === 1 ? uno : muchos}`

/**
 * B32 · Lo que enseña la lista de la pantalla, LEÍDA DESPUÉS de la pasada: de aquí salen «te propone N (en ámbar)» y
 * «quedan N por aclarar», no del motor. Una sola verdad (Julio, 10/12: «o está pagado o no»): el motor cuenta lo que ha
 * decidido en TODOS los bancos de la empresa y con su vara («probable» aunque no traiga a qué va); la lista cuenta lo que
 * pinta en ámbar en ESTE banco. Si la frase leyera del motor, podría decir «te propone 2» con el pie en «0 propuestos».
 */
export interface EnLaLista {
  /** Las filas en ámbar: sin contabilizar y con lo que propone Sumied (en Conciliar, el «N propuestos» del pie). */
  propuestos: number
  /** Las sin contabilizar (el «N sin contabilizar» del pie). Lo que queda por aclarar es esto menos lo propuesto. */
  sinContabilizar: number
}

/**
 * Lo que ha hecho la conciliación, con cifras: «Sumied ha casado 3 movimientos, te propone 2 (en ámbar) y quedan 35 por
 * aclarar». Lo casado (y lo de antes del corte) es lo que ha HECHO el motor; lo propuesto y lo que queda, lo que ENSEÑA la
 * lista. `otrosBancos`: si la empresa tiene más de un banco, lo de la lista se dice «en este banco».
 */
export function cifrasDeLaConciliacion(r: Pick<ResultadoConciliar, 'casadosSolos' | 'antesDelCorte'>, lista: EnLaLista, otrosBancos = false): string {
  const propuestos = lista.propuestos, porAclarar = Math.max(0, lista.sinContabilizar - lista.propuestos)
  const antes = r.antesDelCorte ? ` (y ${r.antesDelCorte} de antes del corte, solo para enlazar)` : ''
  if (!r.casadosSolos && !propuestos && !porAclarar) return `Sumied no tenía nada pendiente que conciliar${antes}.`
  const casados = r.casadosSolos ? `ha casado ${varios(r.casadosSolos, 'movimiento', 'movimientos')}` : 'no ha casado ninguno solo'
  const propone = propuestos ? `te propone ${propuestos} (en ámbar)` : ''
  const quedan = porAclarar ? (porAclarar === 1 ? 'queda 1 por aclarar' : `quedan ${porAclarar} por aclarar`) : 'no queda nada por aclarar'
  if (otrosBancos) return `Sumied ${casados}${antes}. En este banco, ${propone ? `${propone} y ${quedan}` : quedan}.`
  return `Sumied ${casados}${propone ? `, ${propone}` : ''} y ${quedan}${antes}.`
}

const CABEZA: Record<ComoPasa, string> = { dia: 'Pasada del día', mano: 'Conciliado lo pendiente', extracto: 'Conciliado' }

/**
 * La frase verde de una pasada (regla 8): qué ha hecho, con cifras (lo de la lista, ya leída), y los cobros de clientes
 * si la empresa los cruza. Vacía si no ha salido nada (lo que no sale lo dicen las frases rojas, frasesDeFallo).
 */
export function fraseDeLaPasada(p: Pick<PasadaHecha, 'resultado' | 'cobros'>, como: ComoPasa, lista: EnLaLista, otrosBancos = false): string {
  const partes: string[] = []
  // AGE1 · Con estimación el agente no ha actuado: se dice, no «Sumied no tenía nada pendiente».
  if (p.resultado?.noAplica) partes.push(fraseNoAplica(p.resultado.noAplica.regimen))
  else if (p.resultado) partes.push(`${CABEZA[como]}: ${cifrasDeLaConciliacion(p.resultado, lista, otrosBancos)}`)
  if (p.cobros.resumen) partes.push(fraseCobros(p.cobros.resumen))
  return partes.join(' ')
}

// ── Una pasada cada vez por empresa ─────────────────────────────────────────────────────────────────────────────────
const enMarcha = new Map<string, Promise<PasadaHecha>>()
/** K8 (Julio, 21/12) · Cuántos movimientos lleva mirados la pasada en marcha de cada empresa, y de cuántos. */
const progreso = new Map<string, { hechas: number; de: number }>()
const oyentes = new Set<() => void>()
const avisar = () => { for (const f of oyentes) f() }
/** Las empresas a las que ya se les ha mirado hoy si toca la pasada del día, en esta visita a Sumied. */
const miradas = new Set<string>()

/** Si hay una pasada en marcha para la empresa (de esta pantalla o de otra). */
export const pasandoEn = (companyId: string) => enMarcha.has(companyId)

/** K8 · Lo que lleva la pasada en marcha de la empresa (null si no corre o aún no ha empezado a mirar). */
export const progresoEn = (companyId: string) => (enMarcha.has(companyId) ? progreso.get(companyId) ?? null : null)

/**
 * K8 · La frase mientras corre: cuántos lleva y de cuántos, si ya lo sabe, y que la lista no se bloquea (se puede seguir
 * trabajando: lo que se contabilice a mano mientras tanto, la pasada ya no lo toca).
 */
export function fraseMientrasCorre(p: { hechas: number; de: number } | null): string {
  if (!p || p.de === 0) return 'Sumied está conciliando lo pendiente… Puedes seguir trabajando en la lista.'
  return `Sumied está conciliando lo pendiente: lleva ${Math.min(p.hechas, p.de)} de ${p.de}. Puedes seguir trabajando en la lista.`
}

/**
 * La pasada del agente, en fila: si ya corre una para la empresa, ésta espera a que acabe. Nunca lanza (pasarAgente
 * tampoco): lo que no sale va en `fallos`.
 */
export function pasarEnFila(accountId: string, companyId: string, hoy: string, disparo: 'extracto' | 'diario'): Promise<PasadaHecha> {
  const antes = enMarcha.get(companyId)
  let ultimo = 0
  const avance = (hechas: number, de: number) => {
    if (enMarcha.get(companyId) !== p) return
    progreso.set(companyId, { hechas, de })
    // Sin avisar a cada movimiento: como mucho, cada 250 ms (y siempre el primero y el último).
    const ahora = Date.now()
    if (hechas === 0 || hechas === de || ahora - ultimo > 250) { ultimo = ahora; avisar() }
  }
  const p: Promise<PasadaHecha> = (antes ? antes.catch(() => null) : Promise.resolve(null)).then(() => pasarAgente(accountId, companyId, hoy, disparo, avance))
  enMarcha.set(companyId, p)
  progreso.delete(companyId)
  avisar()
  const quitar = () => { if (enMarcha.get(companyId) === p) { enMarcha.delete(companyId); progreso.delete(companyId); avisar() } }
  p.then(quitar, quitar)
  return p
}

/** Para las pruebas: olvidar lo de esta visita. */
export function olvidarPasadas() { enMarcha.clear(); progreso.clear(); miradas.clear(); oyentes.clear() }

export interface EstadoPasada {
  /** Si corre una pasada para la empresa (también si la ha lanzado la otra pantalla). */
  pasando: boolean
  /** Lo que dice la barra: mientras corre, que corre; al acabar, lo que ha hecho con cifras. */
  aviso: { tono: 'bien' | 'gris'; texto: string } | null
  /** Las frases rojas de lo que no ha salido (B31). Vacío si todo ha salido. */
  fallos: string[]
  /** Si lo que se ve es un reintento («Conciliar ahora» después de un fallo). */
  reintentada: boolean
  /** «Conciliar ahora». */
  conciliarAhora: () => void
  /** Lo que ha dejado la pasada de la lectura de un extracto (la lanza leerFicheroDelExtracto): lo conciliado, en esta
   *  barra (desde la lista, cuando se ha vuelto a leer), y lo que no ha salido, en la franja roja. */
  tomar: (p: PasadaHecha) => void
  /** Quitar el aviso verde (otra acción de la pantalla dice lo suyo). Las frases rojas se quedan hasta que salga bien. */
  olvidar: () => void
}

/**
 * La pasada del agente en una pantalla del núcleo (Tesorería, Conciliar). Al abrir, la del día si hoy no ha corrido; con
 * `conciliarAhora`, a mano. Al lanzar «Conciliar ahora», `alLanzar` (la pantalla quita su aviso de antes: lo que se lee
 * es lo de ahora); al acabar, `alAcabar` (la pantalla vuelve a leer: sube `vuelta`) y el menú, con sus cuentas.
 *
 * B32 · Una sola verdad: la frase de lo hecho no sale hasta que la lista se ha vuelto a leer después de la pasada
 * (`vuelta` llega a la que pidió la pasada y `lista` no es null), y lo propuesto y lo que queda los cuenta la lista. Hasta
 * entonces, la barra sigue diciendo que concilia.
 */
export function usePasadaDelAgente({ accountId, companyId, hoy, alAcabar, alLanzar, vuelta, lista, otrosBancos }: {
  accountId: string; companyId: string; hoy: string; alAcabar: () => void; alLanzar?: () => void
  /** La vuelta de lectura de la pantalla (sube con cada `alAcabar`). */
  vuelta: number
  /** Lo que enseña la lista, ya leída en esta vuelta; null mientras lee. */
  lista: EnLaLista | null
  /** Si la empresa tiene más de un banco (lo de la lista es de este). */
  otrosBancos: boolean
}): EstadoPasada {
  const [hecha, setHecha] = useState<{ empresa: string; pasada: PasadaHecha; como: ComoPasa; reintentada: boolean; trasVuelta: number } | null>(null)
  const [verde, setVerde] = useState(true)
  const [, setTic] = useState(0)
  const vivo = useRef(true)
  const acabar = useRef(alAcabar)
  const vueltaAhora = useRef(vuelta)
  /** Si la pasada en marcha la ha lanzado esta pantalla (entonces vuelve a leer ella, al acabar, y no el oyente). */
  const lanzadaAqui = useRef(false)
  useEffect(() => { acabar.current = alAcabar; vueltaAhora.current = vuelta })

  // Si otra pantalla lanza o acaba una pasada de esta empresa, ésta lo ve (y, al acabar, vuelve a leer).
  useEffect(() => {
    vivo.current = true
    let antes = companyId ? pasandoEn(companyId) : false
    const f = () => {
      const ahora = companyId ? pasandoEn(companyId) : false
      setTic((t) => t + 1)
      if (antes && !ahora && !lanzadaAqui.current) acabar.current()
      antes = ahora
    }
    oyentes.add(f)
    return () => { vivo.current = false; oyentes.delete(f) }
  }, [companyId])

  const lanzar = useCallback((como: ComoPasa) => {
    if (!accountId || !companyId || pasandoEn(companyId)) return
    setVerde(true)
    lanzadaAqui.current = true
    void pasarEnFila(accountId, companyId, hoy, 'diario').then((pasada) => {
      lanzadaAqui.current = false
      if (pasada.fallos.conciliar || pasada.fallos.cobros) console.error('[conciliar] la pasada no ha salido entera', pasada.fallos)
      refrescarCuentasMenu()
      // La frase espera a la lista leída DESPUÉS de esta pasada: la vuelta que se pide ahora.
      const trasVuelta = vueltaAhora.current + 1
      acabar.current()
      // Un reintento: «Conciliar ahora» con las frases rojas de la anterior aún a la vista.
      if (vivo.current) setHecha((antes) => ({ empresa: companyId, pasada, como, trasVuelta,
        reintentada: como === 'mano' && !!antes && antes.empresa === companyId && frasesDeFallo(antes.pasada.fallos).length > 0 }))
    })
  }, [accountId, companyId, hoy])

  // La pasada del día: una vez por empresa y día, si hoy no ha corrido (como Bancos del aspecto de antes).
  useEffect(() => {
    if (!accountId || !companyId) return
    const k = `${companyId}:${hoy}`
    if (miradas.has(k)) return
    miradas.add(k)
    agenteTocaHoy(companyId).then((toca) => { if (toca) lanzar('dia') }, (e: unknown) => console.error('[conciliar] no sé si toca la pasada del día', e))
  }, [accountId, companyId, hoy, lanzar])

  // La de la lectura de un extracto: la pantalla vuelve a leer después (su `recargar`), así que la frase espera a la
  // vuelta siguiente, como las demás. Lo leído lo dice la pantalla; lo conciliado, esta barra, desde la lista.
  const tomar = useCallback((pasada: PasadaHecha) => {
    setHecha({ empresa: companyId, pasada, como: 'extracto', reintentada: false, trasVuelta: vueltaAhora.current + 1 })
    setVerde(true)
  }, [companyId])

  const pasando = !!companyId && pasandoEn(companyId)
  const mia = hecha && hecha.empresa === companyId ? hecha : null
  // Lo hecho se dice cuando la lista que se ve ya es la de después de la pasada; antes, la barra sigue en «conciliando».
  const alDia = !!mia && vuelta >= mia.trasVuelta && lista !== null
  const leyendo = !!mia && !!mia.pasada.resultado && !alDia
  const frase = mia && alDia && lista ? fraseDeLaPasada(mia.pasada, mia.como, lista, otrosBancos) : ''
  const aviso = pasando || (verde && leyendo) ? { tono: 'gris' as const, texto: fraseMientrasCorre(pasando ? progresoEn(companyId) : null) }
    : verde && frase ? { tono: 'bien' as const, texto: mia?.reintentada ? `Ahora sí. ${frase}` : frase } : null
  return {
    pasando, aviso, fallos: mia ? frasesDeFallo(mia.pasada.fallos) : [], reintentada: !!mia?.reintentada,
    conciliarAhora: () => { if (pasando) return; alLanzar?.(); lanzar('mano') }, tomar, olvidar: () => setVerde(false),
  }
}
