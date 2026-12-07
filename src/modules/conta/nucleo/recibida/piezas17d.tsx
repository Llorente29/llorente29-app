// src/modules/conta/nucleo/recibida/piezas17d.tsx
//
// E3 · Las piezas de la maqueta 17d (K13), compartidas por la recibida y la expedida: la casilla en su sitio (Caja), la
// lupa sola, el calendario, el ⊕, el icono de la ficha del tercero, el nombre de la serie y el asiento visto.

import { useContext, type CSSProperties, type ReactNode } from 'react'
import { FaltaEn } from './faltaEn'
import type { aVisual } from './fichaErp10'

// ── K13 · Las piezas de la 17b ──

/**
 * Una casilla de la maqueta 17b: su caja en su sitio (`data-sitio`; las medidas, en ficha17b.css) y, en la primera línea,
 * su `data-campo`, el de la maqueta (lo compara la e2e k13/calco). El rótulo encima, en azul; la caja, blanca; en gris el
 * texto de las que no se escriben; en ámbar, la que conviene mirar. La lupa, detrás (o delante, `lupa="antes"`); el ⊕, `mas`.
 */
export function Caja({ sitio, campo, rotulo, para, centro = false, rotuloGris = false, rotuloDos = false, gris = false, ambar = false, num = false, total = false, lupa, mas, title, datos, estilo, viene, children }: {
  /** D2 · Con la piel nueva: leído del PDF (`leido`, en verde) o propuesto por Sumied (`propuesto`, a trazos). Sin ella, nada. */
  viene?: 'leido' | 'propuesto'
  sitio: string; campo?: string; rotulo?: string; para?: string; centro?: boolean; rotuloGris?: boolean; rotuloDos?: boolean; gris?: boolean; ambar?: boolean; num?: boolean; total?: boolean
  lupa?: 'antes' | 'grande'; mas?: ReactNode; title?: string; datos?: Readonly<Record<`data-${string}`, string>>; estilo?: CSSProperties; children: ReactNode
}) {
  const falta = useContext(FaltaEn)
  const aqui = falta?.sitio === sitio
  return (
    <div className="kr-c" data-sitio={sitio} data-campo={campo ?? (sitio.startsWith('f') || sitio === 'obs-1' ? sitio : undefined)} data-gris={gris ? 'si' : undefined} data-ambar={ambar || aqui ? 'si' : undefined}
      data-falta={aqui ? 'si' : undefined} data-num={num ? 'si' : undefined} data-total={total ? 'si' : undefined} data-lupa={lupa} data-viene={viene} title={aqui ? falta.texto : title} style={estilo} {...datos}>
      {rotulo !== undefined && <label className="kr-rot" htmlFor={para} data-centro={centro ? 'si' : undefined} data-gris={rotuloGris ? 'si' : undefined} data-dos={rotuloDos ? 'si' : undefined}>{rotulo}</label>}
      {children}
      {mas}
    </div>
  )
}

const LUPA = <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M15.5 15.5l5 5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>

/** La lupa de una casilla que no se escribe (el documento, el saldo, el NIF): abre lo que se busca desde ella. */
export function LupaSola({ etiqueta, hacer, puede = true }: { etiqueta: string; hacer: () => void; puede?: boolean }) {
  return <button type="button" className="kr-lupa-sola" tabIndex={-1} aria-label={etiqueta} title={etiqueta} disabled={!puede} onClick={hacer}>{LUPA}</button>
}

/** El calendario detrás de una fecha, como ERP10: lleva a su casilla, que se escribe como en ERP10 (01/07/2026). */
export function Calendario({ para }: { para: string }) {
  return <button type="button" className="kr-cal" tabIndex={-1} aria-label="Ir a la fecha" title="Escribe la fecha: 01/07/2026, 1/7/26 o 01072026" onClick={() => document.getElementById(para)?.focus()} />
}

/** El ⊕ de la 17b detrás de su casilla: otra línea, otro pago u «Otros datos». Apagado, dice por qué. */
export function BotonMas17({ etiqueta, hacer, puede = true, abierto, titulo, lleno = false }: { etiqueta: string; hacer: () => void; puede?: boolean; abierto?: boolean; titulo?: string; lleno?: boolean }) {
  // 17d · El ⊕ de «Tipo de operación» va relleno, como el de ERP10; los demás, en hueco.
  return (
    <button type="button" className="kr-mas" aria-label={etiqueta} title={titulo ?? etiqueta} aria-expanded={abierto} disabled={!puede} onClick={hacer} data-pieza="mas" data-lleno={lleno ? 'si' : undefined}>
      {lleno
        ? <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="currentColor" /><path d="M12 6.5v11M6.5 12h11" stroke="#fff" strokeWidth="2.4" /></svg>
        : <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 7v10M7 12h10" stroke="currentColor" strokeWidth="2.2" /></svg>}
    </button>
  )
}

/** 17d · El icono de «Ficha proveedor», como el de ERP10 (dos personas). */
export const Personas = () => <svg viewBox="0 0 26 16" width="26" height="16" aria-hidden="true"><circle cx="8" cy="4.5" r="3.6" fill="currentColor" /><circle cx="18" cy="4.5" r="3.6" fill="currentColor" /><path d="M1 16c0-5 3-7 7-7s7 2 7 7zM11 16c0-5 3-7 7-7s7 2 7 7z" fill="currentColor" /></svg>

/** K13 · La cuenta de un apunte, entre paréntesis; la que falta, «(falta)» en ámbar (Julio, 24/11: nunca «()»). */
export function Cuenta({ codigo }: { codigo: string }) {
  return codigo ? <i className="kp-visual-cuenta">({codigo})</i> : <i className="kp-visual-cuenta kr-falta" data-prueba="cuenta-falta">(falta)</i>
}

/** Un asiento visto como en la 17b: el debe a la izquierda («importe (cuenta) nombre») y el haber a la derecha. */
export function AsientoVisto({ lineas, cifra: c }: { lineas: ReturnType<typeof aVisual>; cifra: (n: number) => string }) {
  const debe = lineas.filter((l) => l.lado === 'debe')
  const haber = lineas.filter((l) => l.lado === 'haber')
  if (!debe.length && !haber.length) return null
  return (
    <div className="kr-visual-cols">
      <div aria-label="Debe">{debe.map((l, i) => <div className="kr-al" key={i} data-falta={l.cuenta ? undefined : 'si'} title={`${l.cuenta || 'Falta la cuenta'} · ${l.nombre}`}><b className="kp-num">{c(l.importe)}</b> <Cuenta codigo={l.cuenta} /><span>{l.nombre}</span></div>)}</div>
      <div aria-label="Haber">{haber.map((l, i) => <div className="kr-ar" key={i} data-falta={l.cuenta ? undefined : 'si'} title={`${l.cuenta || 'Falta la cuenta'} · ${l.nombre}`}><span>{l.nombre}</span><span><Cuenta codigo={l.cuenta} /> <span className="kp-num">{c(l.importe)}</span></span></div>)}</div>
    </div>
  )
}
