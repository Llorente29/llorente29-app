// src/modules/conta/bandeja/colaAprobar.ts
//
// Sumied (21/12) · «Aprobar N» con su rato para «Deshacer», el mismo de la Bandeja (BandejaPage.tsx), sin React, para la
// prueba (useAprobarConDeshacer.ts la enchufa a una pantalla). Un asiento validado ya no se toca
// (journal_entry_inalterable): lo aprobado espera ESPERA_DESHACER antes de hacerse; deshacer en ese rato lo deja como
// estaba; al salir de la pantalla, lo que espera se hace en ese momento (no se pierde un sí).
//
// En la ficha del cliente se entra y se sale de la pestaña a menudo. Por eso lo que se está haciendo se apunta fuera de la
// pantalla (`haciendose`): al volver no sale otra vez por aprobar, y su resultado llega a la que esté abierta.
//
// La Bandeja aún lleva la suya dentro (BandejaPage.tsx); cuando se pueda, que use esta y quede una sola.

import { ESPERA_DESHACER, NOMBRE_TIPO, pluralEs, textoEnEspera, textoResultado, type ItemBandeja, type Resultado, type TipoBandeja } from './bandeja'

interface Espera { id: number; tipo: TipoBandeja; xs: ItemBandeja[]; reloj: ReturnType<typeof setTimeout> }
export type AvisoAprobar = { texto: string; tono: 'ok' | 'falta'; deshacer?: number } | null
export interface EstadoAprobar {
  /** Lo que ya no se enseña: lo que espera a hacerse, lo que se está haciendo y lo hecho. */
  fuera: ReadonlySet<string>
  aviso: AvisoAprobar
  /** Lo que aún se puede deshacer. */
  esperando: ReadonlySet<number>
}
type Hacer = (tipo: TipoBandeja, xs: ItemBandeja[]) => Promise<Resultado>

const haciendose = new Set<string>()
const abiertas = new Set<(e: Espera, r: Resultado) => void>()
let siguienteId = 1

export function abrirCola(hacer: Hacer, alCambiar: (e: EstadoAprobar) => void) {
  const esperas = new Map<number, Espera>()
  let estado: EstadoAprobar = { fuera: new Set(haciendose), aviso: null, esperando: new Set() }

  const poner = (c: Partial<EstadoAprobar>) => {
    estado = { ...estado, ...c, esperando: new Set(esperas.keys()) }
    alCambiar(estado)
  }
  const con = (claves: readonly string[], volver: boolean): ReadonlySet<string> => {
    const n = new Set(estado.fuera)
    for (const c of claves) { if (volver) n.delete(c); else n.add(c) }
    return n
  }
  /** Lo hecho por esta pantalla o por la de antes: lo que falla vuelve, con el porqué. */
  const alAcabar = (e: Espera, r: Resultado) => {
    const t = textoResultado(e.tipo, e.xs, r)
    const a = estado.aviso
    // Un «ok» no pisa el «Deshacer» de otra cosa que aún espera; un fallo, siempre se dice.
    const seDice = t.tono === 'falta' || a?.deshacer === undefined || a.deshacer === e.id
    poner({ fuera: con(r.mal.map((m) => m.clave), true), aviso: seDice ? { texto: t.texto, tono: t.tono } : a })
  }
  const lanzar = async (e: Espera) => {
    clearTimeout(e.reloj)
    esperas.delete(e.id)
    for (const x of e.xs) haciendose.add(x.clave)
    let r: Resultado
    try { r = await hacer(e.tipo, e.xs) }
    catch (x) { r = { bien: [], mal: e.xs.map((i) => ({ clave: i.clave, nombre: i.titulo, porque: x instanceof Error ? x.message : String(x) })) } }
    for (const x of e.xs) haciendose.delete(x.clave)
    for (const avisar of [...abiertas]) avisar(e, r)
  }

  abiertas.add(alAcabar)
  return {
    inicial: estado,
    aprobar(tipo: TipoBandeja, xs: ItemBandeja[]) {
      if (xs.length === 0) return
      const id = siguienteId++
      const e: Espera = { id, tipo, xs, reloj: setTimeout(() => { void lanzar(e); poner({}) }, ESPERA_DESHACER) }
      esperas.set(id, e)
      poner({ fuera: con(xs.map((x) => x.clave), false), aviso: { texto: textoEnEspera(tipo, xs), tono: 'ok', deshacer: id } })
    },
    deshacer(id: number) {
      const e = esperas.get(id)
      if (!e) return
      clearTimeout(e.reloj)
      esperas.delete(id)
      const t = NOMBRE_TIPO[e.tipo]
      poner({ fuera: con(e.xs.map((x) => x.clave), true),
        aviso: { texto: `Deshecho: ${pluralEs(e.xs.length, t.uno, t.varios)} ${e.xs.length === 1 ? 'vuelve' : 'vuelven'} sin tocar.`, tono: 'ok' } })
    },
    cerrarAviso() { poner({ aviso: null }) },
    /** Al salir de la pantalla: lo que espera se hace ya. */
    salir() {
      abiertas.delete(alAcabar)
      for (const e of [...esperas.values()]) void lanzar(e)
    },
  }
}
