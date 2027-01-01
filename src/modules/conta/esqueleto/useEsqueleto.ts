// src/modules/conta/esqueleto/useEsqueleto.ts
//
// S01 · El estado del esqueleto: las preferencias de la persona (de la base) y
// lo que decide qué sale en esta empresa (hostelería, Diez, interruptores).
//
//   · Las preferencias se enseñan al momento y se guardan detrás; si la base
//     dice que no, vuelven a como estaban y el aviso lo dice (regla 8: un
//     cambio que no se guarda no se calla).
//   · La primera vez que alguien entra sin fila, se trae lo que el M01 dejó
//     en su navegador (densidad, barra, documento) y se guarda en la base.
//   · Mientras se lee la empresa, nada de hostelería ni de Diez: mejor que
//     salga un momento tarde que un momento de más.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { crearPreferencias, guardarPreferencias, leerContexto, leerPreferencias } from '@/modules/conta/services/esqueletoService'
import { DE_SERIE, deNavegador, type Preferencias } from './preferencias'
import type { Analitica, Contexto } from './productos'
import { analiticaSabida } from './analiticaSabida'
import { ponerCuentaDelCrm, useCrmEnElMenu } from '@/modules/conta/crm/useCrmEnElMenu'
import { useRentaEnElMenu } from '@/modules/conta/renta/useRentaEnElMenu'

const almacen = (): Storage | null => { try { return window.localStorage } catch { return null } }

export const CONTEXTO_VACIO: Contexto = { hosteleria: false, diez: false, interruptores: new Set() }

export interface Aviso { texto: string; tono: 'ok' | 'falta' }

export function usePreferenciasEsqueleto(accountId: string | null, userId: string | null) {
  const clave = accountId && userId ? `${accountId}:${userId}` : null
  const [estado, setEstado] = useState<{ clave: string | null; prefs: Preferencias; cargadas: boolean }>({ clave: null, prefs: DE_SERIE, cargadas: false })
  const [aviso, setAviso] = useState<Aviso | null>(null)
  /** La clave en la que la persona ya ha cambiado algo. */
  const cambiadas = useRef<string | null>(null)

  useEffect(() => {
    if (!accountId || !userId || !clave) return
    let vivo = true
    cambiadas.current = null
    ;(async () => {
      try {
        const guardadas = await leerPreferencias(accountId, userId)
        const prefs = guardadas ?? await crearPreferencias(accountId, userId, { ...DE_SERIE, ...deNavegador(userId, almacen()) })
        // Lo que la persona ha cambiado mientras se leía manda sobre lo leído.
        if (vivo && cambiadas.current !== clave) setEstado({ clave, prefs, cargadas: true })
      } catch (e) {
        if (!vivo || cambiadas.current === clave) return
        // Sin poder leer, se trabaja con lo de serie y se dice.
        setEstado({ clave, prefs: { ...DE_SERIE, ...deNavegador(userId, almacen()) }, cargadas: true })
        setAviso({ texto: `${e instanceof Error ? e.message : String(e)}. Mientras, ves las de serie.`, tono: 'falta' })
      }
    })()
    return () => { vivo = false }
  }, [accountId, userId, clave])

  const cambiar = useCallback((cambio: Partial<Preferencias>, dicho?: string) => {
    if (!accountId || !userId) return
    // Lo de antes, para volver si la base dice que no (se coge en el mismo cambio).
    let antes: Preferencias = DE_SERIE
    cambiadas.current = clave
    setEstado((e) => {
      antes = e.clave === clave ? e.prefs : DE_SERIE
      return { clave, prefs: { ...antes, ...cambio }, cargadas: true }
    })
    guardarPreferencias(accountId, userId, cambio)
      .then((prefs) => {
        setEstado({ clave, prefs, cargadas: true })
        if (dicho) setAviso({ texto: dicho, tono: 'ok' })
      })
      .catch((e: unknown) => {
        setEstado({ clave, prefs: antes, cargadas: true })
        setAviso({ texto: `${e instanceof Error ? e.message : String(e)}. No ha cambiado nada.`, tono: 'falta' })
      })
  }, [accountId, userId, clave])

  const prefs = estado.clave === clave ? estado.prefs : DE_SERIE
  return { prefs, cargadas: estado.clave === clave && estado.cargadas, cambiar, aviso, quitarAviso: () => setAviso(null) }
}

export const EVENTO_CONTEXTO = 'folvy:conta:contexto-esqueleto'
/** Tras cambiar algo que decide qué sale (la marca de hostelería): el esqueleto lo vuelve a leer. */
export function refrescarContextoEsqueleto(): void {
  window.dispatchEvent(new Event(EVENTO_CONTEXTO))
}

/**
 * `empresaSabida` (D6b): si ya se sabe cuál es la empresa (la lista de empresas ha llegado). Mientras no, `companyId`
 * llega en blanco aunque vaya a haber una, y lo de la empresa (la analítica) no se da por sabido.
 */
export function useContextoEsqueleto(accountId: string | null, companyId: string | null, empresaSabida = true) {
  const clave = accountId ? `${accountId}:${companyId ?? ''}` : null
  const [estado, setEstado] = useState<{ clave: string | null; ctx: Contexto; error: string | null }>({ clave: null, ctx: CONTEXTO_VACIO, error: null })
  // F25 · La analítica llega antes que el resto del contexto (leerContexto la dice en cuanto la sabe).
  const [temprana, setTemprana] = useState<{ clave: string; analitica: Analitica | null } | null>(null)
  const [vuelta, setVuelta] = useState(0)
  useEffect(() => {
    const f = () => setVuelta((v) => v + 1)
    window.addEventListener(EVENTO_CONTEXTO, f)
    return () => window.removeEventListener(EVENTO_CONTEXTO, f)
  }, [])
  useEffect(() => {
    if (!accountId || !clave) return
    let vivo = true
    leerContexto(accountId, companyId, (analitica) => { if (vivo) setTemprana({ clave, analitica }) })
      .then((ctx) => { if (vivo) setEstado({ clave, ctx, error: null }) })
      .catch((e: unknown) => { if (vivo) setEstado({ clave, ctx: CONTEXTO_VACIO, error: e instanceof Error ? e.message : String(e) }) })
    return () => { vivo = false }
  }, [accountId, companyId, clave, vuelta])
  const alDia = estado.clave === clave
  // CRM07 · El CRM sale si la CUENTA lo tiene contratado y la PERSONA no lo ha quitado (crm/menu.ts). Se suma aquí y lo ven
  // todos los marcos.
  const sabido = alDia && !estado.error ? estado.ctx : null
  // Antes de pintar: el menú no sale un momento sin el CRM.
  useLayoutEffect(() => {
    // Sin saber si lo tiene contratado (no ha contestado la base), se queda lo que ya se supiera.
    if (sabido && sabido.crmContratado !== undefined) ponerCuentaDelCrm({ despacho: sabido.asesoria === true, contratado: sabido.crmContratado, soloCrm: sabido.soloCrm === true })
  }, [sabido])
  const crm = useCrmEnElMenu()
  const ctxBase = alDia ? estado.ctx : CONTEXTO_VACIO
  // Renta P1 · Lo mismo para «Renta» (renta/menu.ts).
  const renta = useRentaEnElMenu()
  const ctx = useMemo(() => (crm || renta ? { ...ctxBase, ...(crm ? { crm: true } : {}), ...(renta ? { renta: true } : {}) } : ctxBase), [ctxBase, crm, renta])
  // listo: ya se sabe lo de esta empresa (hasta entonces, lo de hostelería ni sale ni se niega).
  const deTemprana = temprana && temprana.clave === clave ? temprana : null
  return {
    ctx, error: alDia ? estado.error : null, listo: alDia && estado.error === null,
    /**
     * F25 · Los ejes de analítica de esta empresa y si ya se saben: en cuanto se leen (antes que el resto del
     * contexto), o al acabar de leerlo (también si falla: entonces null, «como antes del S01»).
     */
    // D6b · Y solo con la empresa ya sabida (analiticaSabida.ts): si no, al llegar la empresa pasaba de sabida a no sabida.
    analitica: analiticaSabida({ empresaSabida, alDia, error: estado.error, delContexto: estado.ctx.analitica, temprana: deTemprana }),
  }
}
