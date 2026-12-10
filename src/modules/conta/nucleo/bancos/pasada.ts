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
import { frasesDeFallo } from '@/modules/conta/lib/pasadaAgente'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { fraseCobros } from '../../../../../supabase/functions/_shared/cobro/porBancoBd.ts'

/** Quién lanza la pasada: la del día al abrir, «Conciliar ahora» o la lectura de un extracto. */
export type ComoPasa = 'dia' | 'mano' | 'extracto'

const varios = (n: number, uno: string, muchos: string) => `${n} ${n === 1 ? uno : muchos}`

/** Lo que ha hecho la conciliación, con cifras: «Sumied ha casado 3, te propone 2 (en ámbar) y quedan 35 por aclarar». */
export function cifrasDeLaConciliacion(r: Pick<ResultadoConciliar, 'casadosSolos' | 'propuestos' | 'porAclarar' | 'antesDelCorte'>): string {
  const antes = r.antesDelCorte ? ` (y ${r.antesDelCorte} de antes del corte, solo para enlazar)` : ''
  if (!r.casadosSolos && !r.propuestos && !r.porAclarar) return `Sumied no tenía nada pendiente que conciliar${antes}.`
  const casados = r.casadosSolos ? `ha casado ${varios(r.casadosSolos, 'movimiento', 'movimientos')}` : 'no ha casado ninguno solo'
  const propone = r.propuestos ? `, te propone ${r.propuestos} (en ámbar)` : ''
  const quedan = r.porAclarar ? ` y ${r.porAclarar === 1 ? 'queda 1' : `quedan ${r.porAclarar}`} por aclarar` : ' y no queda nada por aclarar'
  return `Sumied ${casados}${propone}${quedan}${antes}.`
}

const CABEZA: Record<ComoPasa, string> = { dia: 'Pasada del día', mano: 'Conciliado lo pendiente', extracto: 'Conciliado' }

/**
 * La frase verde de una pasada (regla 8): qué ha hecho, con cifras, y los cobros de clientes si la empresa los cruza.
 * Vacía si no ha salido nada (lo que no sale lo dicen las frases rojas, frasesDeFallo).
 */
export function fraseDeLaPasada(p: Pick<PasadaHecha, 'resultado' | 'cobros'>, como: ComoPasa): string {
  const partes: string[] = []
  if (p.resultado) partes.push(como === 'extracto' ? cifrasDeLaConciliacion(p.resultado) : `${CABEZA[como]}: ${cifrasDeLaConciliacion(p.resultado)}`)
  if (p.cobros.resumen) partes.push(fraseCobros(p.cobros.resumen))
  return partes.join(' ')
}

// ── Una pasada cada vez por empresa ─────────────────────────────────────────────────────────────────────────────────
const enMarcha = new Map<string, Promise<PasadaHecha>>()
const oyentes = new Set<() => void>()
const avisar = () => { for (const f of oyentes) f() }
/** Las empresas a las que ya se les ha mirado hoy si toca la pasada del día, en esta visita a Sumied. */
const miradas = new Set<string>()

/** Si hay una pasada en marcha para la empresa (de esta pantalla o de otra). */
export const pasandoEn = (companyId: string) => enMarcha.has(companyId)

/**
 * La pasada del agente, en fila: si ya corre una para la empresa, ésta espera a que acabe. Nunca lanza (pasarAgente
 * tampoco): lo que no sale va en `fallos`.
 */
export function pasarEnFila(accountId: string, companyId: string, hoy: string, disparo: 'extracto' | 'diario'): Promise<PasadaHecha> {
  const antes = enMarcha.get(companyId)
  const p = (antes ? antes.catch(() => null) : Promise.resolve(null)).then(() => pasarAgente(accountId, companyId, hoy, disparo))
  enMarcha.set(companyId, p)
  avisar()
  const quitar = () => { if (enMarcha.get(companyId) === p) { enMarcha.delete(companyId); avisar() } }
  p.then(quitar, quitar)
  return p
}

/** Para las pruebas: olvidar lo de esta visita. */
export function olvidarPasadas() { enMarcha.clear(); miradas.clear(); oyentes.clear() }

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
  /** Lo que ha dejado la pasada de la lectura de un extracto (la lanza leerFicheroDelExtracto): para la franja roja. */
  tomar: (p: PasadaHecha) => void
  /** Quitar el aviso verde (otra acción de la pantalla dice lo suyo). Las frases rojas se quedan hasta que salga bien. */
  olvidar: () => void
}

/**
 * La pasada del agente en una pantalla del núcleo (Tesorería, Conciliar). Al abrir, la del día si hoy no ha corrido; con
 * `conciliarAhora`, a mano. Al lanzar «Conciliar ahora», `alLanzar` (la pantalla quita su aviso de antes: lo que se lee
 * es lo de ahora); al acabar, `alAcabar` (la pantalla vuelve a leer) y el menú, con sus cuentas.
 */
export function usePasadaDelAgente({ accountId, companyId, hoy, alAcabar, alLanzar }: {
  accountId: string; companyId: string; hoy: string; alAcabar: () => void; alLanzar?: () => void
}): EstadoPasada {
  const [hecha, setHecha] = useState<{ empresa: string; pasada: PasadaHecha; como: ComoPasa; reintentada: boolean } | null>(null)
  const [verde, setVerde] = useState(true)
  const [, setTic] = useState(0)
  const vivo = useRef(true)
  const acabar = useRef(alAcabar)
  useEffect(() => { acabar.current = alAcabar })

  // Si otra pantalla lanza o acaba una pasada de esta empresa, ésta lo ve (y, al acabar, vuelve a leer).
  useEffect(() => {
    vivo.current = true
    let antes = companyId ? pasandoEn(companyId) : false
    const f = () => {
      const ahora = companyId ? pasandoEn(companyId) : false
      setTic((t) => t + 1)
      if (antes && !ahora) acabar.current()
      antes = ahora
    }
    oyentes.add(f)
    return () => { vivo.current = false; oyentes.delete(f) }
  }, [companyId])

  const lanzar = useCallback((como: ComoPasa) => {
    if (!accountId || !companyId || pasandoEn(companyId)) return
    setVerde(true)
    void pasarEnFila(accountId, companyId, hoy, 'diario').then((pasada) => {
      if (pasada.fallos.conciliar || pasada.fallos.cobros) console.error('[conciliar] la pasada no ha salido entera', pasada.fallos)
      refrescarCuentasMenu()
      // Un reintento: «Conciliar ahora» con las frases rojas de la anterior aún a la vista.
      if (vivo.current) setHecha((antes) => ({ empresa: companyId, pasada, como,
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

  const tomar = useCallback((pasada: PasadaHecha) => {
    setHecha({ empresa: companyId, pasada, como: 'extracto', reintentada: false })
    // La frase verde de la lectura la dice la pantalla (con lo leído): aquí, solo la franja roja si algo no ha salido.
    setVerde(false)
  }, [companyId])

  const pasando = !!companyId && pasandoEn(companyId)
  const mia = hecha && hecha.empresa === companyId ? hecha : null
  const frase = mia ? fraseDeLaPasada(mia.pasada, mia.como) : ''
  const aviso = pasando ? { tono: 'gris' as const, texto: 'Sumied está conciliando lo pendiente…' }
    : verde && frase ? { tono: 'bien' as const, texto: mia?.reintentada ? `Ahora sí. ${frase}` : frase } : null
  return {
    pasando, aviso, fallos: mia ? frasesDeFallo(mia.pasada.fallos) : [], reintentada: !!mia?.reintentada,
    conciliarAhora: () => { if (pasando) return; alLanzar?.(); lanzar('mano') }, tomar, olvidar: () => setVerde(false),
  }
}
