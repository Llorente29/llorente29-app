// src/modules/conta/libros/darloPorBueno.ts
//
// X14m · «Darlo por bueno» en segundo plano, para las dos pantallas de «Traer de ERP10» (la de un botón y la de los ficheros).
// La pantalla lo pide (pedirDarPorBueno) y lo sigue cada 2 segundos (avanceDarPorBueno) mientras está en cola o en marcha.
// Al abrir la pantalla mira si ya hay uno pedido: si se cierra y se vuelve, sigue enseñando por dónde va y no deja pulsar otra
// vez. Cuando acaba bien, llama a alAcabar (la pantalla vuelve a leer y dice «Dado por bueno el … por …»). Si no se puede
// mirar cómo va, lo dice (lectura) y lo vuelve a mirar: nunca en silencio (regla 8).

import { useCallback, useEffect, useRef, useState } from 'react'
import { darloEnMarcha, type AvanceDarlo } from '@/modules/conta/lib/traer/darlo'
import { avanceDarPorBueno, pedirDarPorBueno } from '@/modules/conta/services/traerService'

const CADA_MS = 2000

export function useDarloPorBueno(carga: string | null, alAcabar: () => void) {
  const [avance, setAvance] = useState<AvanceDarlo | null>(null)
  const [lectura, setLectura] = useState<string | null>(null)
  const acabar = useRef(alAcabar)
  useEffect(() => { acabar.current = alAcabar }, [alAcabar])

  const enMarcha = darloEnMarcha(avance)
  // Al abrir (o al cambiar de carga), lo que haya pedido; y mientras va, cada 2 segundos.
  useEffect(() => {
    if (!carga) return
    let vivo = true
    let reloj: ReturnType<typeof setTimeout> | undefined
    const mirar = async () => {
      try {
        const a = await avanceDarPorBueno(carga)
        if (!vivo) return
        setAvance(a); setLectura(null)
        if (a.estado === 'hecho') { acabar.current(); return }
        if (darloEnMarcha(a)) reloj = setTimeout(() => { void mirar() }, CADA_MS)
      } catch (e) {
        if (!vivo) return
        setLectura(`No se ha podido mirar cómo va: ${e instanceof Error ? e.message : 'no ha contestado.'} Lo vuelvo a mirar en unos segundos.`)
        reloj = setTimeout(() => { void mirar() }, CADA_MS * 2)
      }
    }
    void mirar()
    return () => { vivo = false; if (reloj) clearTimeout(reloj) }
  }, [carga, enMarcha])

  /** Lo pide. Si la base no lo deja, lanza su frase (la pantalla la enseña). */
  const pedir = useCallback(async (quien: string | null) => {
    if (!carga) return
    const a = await pedirDarPorBueno(carga, quien)
    setAvance(a); setLectura(null)
  }, [carga])

  return { avance, enMarcha, lectura, pedir }
}
