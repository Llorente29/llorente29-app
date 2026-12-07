// src/modules/conta/nucleo/Cinta.tsx
//
// K02 · La cinta del núcleo (maqueta nucleo_1 y nucleo_3): las pestañas en una
// línea, sobre el azul, con la elegida en claro. Debajo, en blanco, los botones
// de la pestaña elegida, en grupos, cada uno con su contador si lo lleva. El
// botón de la pantalla abierta, marcado.
//
// K13 (maqueta 17b, 24/11): la fila del menú mide 32 px y la del submenú 30, y
// el submenú se ve SIEMPRE, también a 1366: ya no hay «Ver los botones» ni
// «Plegar los botones». Los botones, solo con su nombre, como en ERP10.
//
// Cambiar de pestaña no cambia de pantalla (como en ERP10): solo enseña otros
// botones. Pulsar un botón abre su pantalla.
//
// Lo que no cabe en la fila no se esconde (regla 7): va a «Más ▾», al final,
// con el título de su grupo. Se mide al pintar y cada vez que cambia el ancho.
//
// K13r (maqueta 17d, aprobada por Julio el 05/12): la cinta de ERP10 con los colores de Sumied. Las pestañas, con su
// forma de ERP10 (el lado derecho en diagonal) y la elegida en claro; a su derecha, los iconos de lo de Sumied que tiene
// su sitio ahí. Debajo, los botones en grupos, como ERP10: los grandes con el icono y el nombre debajo, los pequeños de
// dos en dos en una columna, y el nombre del grupo abajo, en mayúsculas. Lo que ERP10 tiene y Sumied aún no, apagado.
//
// 19s (maqueta 19s, 2.ª vuelta, aprobada por Julio el 05/12): la solidez de ERP10. Las pestañas en marino apagado
// (#243349) con la letra en blanco y la elegida en crema; los iconos de Asientos y Definiciones, macizos y propios
// (iconosMacizos.tsx); la letra del sistema, en negro, a los tamaños de ERP10; lo que aún no está, el mismo icono al 38 %
// con el aviso «Aún no está en Sumied».

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import type { ContadoresPestanas } from '@/modules/conta/esqueleto/contadoresPestanas'
import { useDesplegable } from '@/modules/conta/marco/nuevo/useDesplegable'
import { ICONOS_NUCLEO } from './iconos'
import { Macizo } from './iconosMacizos'
import type { Boton, PestanaCinta } from './mapa'

/** 19s · El aviso de lo que ERP10 tiene y Sumied aún no. */
const AUN_NO = 'Aún no está en Sumied'
/** Permisos (05/12): el aviso de lo que quien entra no tiene permitido. */
const SIN_PERMISO = 'No tienes permiso. Pídeselo al administrador de tu despacho.'

/** Lo que se deja libre a la derecha para «Más ▾» cuando hace falta. */
const SITIO_DEL_MAS = 96

function Contador({ c }: { c: ContadoresPestanas[string] }) {
  if (!c) return null
  // Lo que suma dos cosas («por revisar» y «por aclarar»), cada una en su contador, como hoy.
  const partes = c.partes ?? [{ n: c.n, frase: c.frase }]
  return (
    <>
      {partes.map((x) => <span key={x.frase} className="k-contador" data-tono={c.tono} title={x.frase} aria-hidden="true">{x.n}</span>)}
      <span className="k-oculto">{` · ${c.frase}`}</span>
    </>
  )
}

function BotonCinta({ x, actual, contadores, pulsar, enMenu = false }: {
  x: Boton; actual: string | null; contadores: ContadoresPestanas; pulsar: (b: Boton) => void; enMenu?: boolean
}) {
  const Dibujo = ICONOS_NUCLEO[x.icono]
  const c = x.contador ? contadores[x.contador] : undefined
  const tam = enMenu ? undefined : x.chico ? 'chico' : 'grande'
  const lado = tam === 'grande' ? 32 : 16
  // 19s · Lo que Sumied aún no tiene: el mismo icono, apagado, en su sitio de ERP10, con el aviso «Aún no está en Sumied»
  // al pasar el ratón o llegar con el teclado (aria-disabled, no disabled: un botón desactivado no enseña su aviso).
  return (
    <button type="button" className={enMenu ? 'k-boton k-boton-menu' : 'k-boton'} aria-current={x.id === actual ? 'page' : undefined} data-tam={tam}
      data-boton={x.id} data-dos-lineas={(!enMenu && x.dosLineas) || undefined} data-sin-permiso={x.sinPermiso ? 'si' : undefined} aria-disabled={x.apagado || undefined}
      aria-describedby={x.sinPermiso ? 'k-sin-permiso' : x.apagado ? 'k-aun-no' : undefined}
      data-aviso={x.sinPermiso ? SIN_PERMISO : x.apagado ? AUN_NO : undefined} title={!x.apagado && x.llega ? `${x.etiqueta} · ${x.llega}` : undefined}
      onClick={() => { if (!x.apagado) pulsar(x) }}>
      {x.macizo ? <Macizo nombre={x.macizo} tam={lado} /> : <Dibujo size={tam === 'grande' ? 26 : 15} strokeWidth={tam === 'grande' ? 1.6 : 1.9} aria-hidden="true" />}
      <span>{x.etiqueta}</span>
      <Contador c={c} />
      {x.llega && <span className="k-contador" data-tono="llega">{x.llega}</span>}
    </button>
  )
}

export function Cinta({ pestanas, elegida, elegir, actual, contadores, pulsar, derecha }: {
  pestanas: PestanaCinta[]
  elegida: string
  elegir: (id: string) => void
  /** El id del botón de la pantalla abierta. */
  actual: string | null
  contadores: ContadoresPestanas
  pulsar: (b: Boton) => void
  /** K13r · Lo que va a la derecha de las pestañas (los iconos de ERP10 que tienen función en Sumied). */
  derecha?: ReactNode
}) {
  const pestana = pestanas.find((p) => p.id === elegida) ?? pestanas[0]
  const fila = useRef<HTMLDivElement | null>(null)
  // Cuántos botones caben en la fila (null: todos, sin medir todavía).
  const [caben, setCaben] = useState<number | null>(null)
  const { abierto: masAbierto, setAbierto: setMasAbierto, alternar: alternarMas, caja: masCaja, boton: masBoton } = useDesplegable()
  const clave = `${pestana?.id}|${pestana?.grupos.map((g) => g.botones.map((b) => b.id).join(',')).join('|')}`
  const [medida, setMedida] = useState(clave)
  if (medida !== clave) { setMedida(clave); setCaben(null) }

  // Medir con todos pintados (caben null): el primero que se sale, y desde él, a «Más ▾».
  useLayoutEffect(() => {
    const el = fila.current
    if (!el || caben !== null) return
    const botones = [...el.querySelectorAll<HTMLElement>('.k-cinta-grupo .k-boton')]
    const ancho = el.clientWidth
    const derecha = (b: HTMLElement) => b.getBoundingClientRect().right - el.getBoundingClientRect().left
    if (botones.every((b) => derecha(b) <= ancho)) return
    setCaben(Math.max(0, botones.findIndex((b) => derecha(b) > ancho - SITIO_DEL_MAS)))
  }, [caben, clave])
  // Si cambia el ancho de la fila (la ventana, los módulos plegados), se vuelve a medir.
  const anchoVisto = useRef(0)
  useLayoutEffect(() => {
    const el = fila.current
    if (!el) return
    anchoVisto.current = el.clientWidth
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === anchoVisto.current) return
      anchoVisto.current = el.clientWidth
      setCaben(null)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [pestana?.id])

  // Los grupos, partidos entre la fila y «Más ▾».
  let i = 0
  const enFila: { titulo: string; botones: Boton[] }[] = []
  const enMas: { titulo: string; botones: Boton[] }[] = []
  for (const g of pestana?.grupos ?? []) {
    const aqui: Boton[] = []
    const alla: Boton[] = []
    for (const b of g.botones) { (caben === null || i < caben ? aqui : alla).push(b); i += 1 }
    if (aqui.length) enFila.push({ titulo: g.titulo, botones: aqui })
    if (alla.length) enMas.push({ titulo: g.titulo, botones: alla })
  }

  return (
    <div className="k-cinta">
      <span id="k-aun-no" className="k-oculto">{AUN_NO}</span>
      <span id="k-sin-permiso" className="k-oculto">{SIN_PERMISO}</span>
      <div className="k-cinta-pestanas">
        <div role="tablist" aria-label="La cinta" className="k-cinta-lista">
          {pestanas.map((p) => (
            <button key={p.id} type="button" role="tab" id={`k-cinta-${p.id}`} aria-selected={p.id === pestana?.id}
              aria-controls="k-cinta-botones" className="k-cinta-pestana" onClick={() => elegir(p.id)}>{p.etiqueta}</button>
          ))}
        </div>
        {derecha && <div className="k-cinta-derecha">{derecha}</div>}
      </div>
      {pestana && (
        <div id="k-cinta-botones" role="tabpanel" aria-labelledby={`k-cinta-${pestana.id}`} className="k-cinta-botones" ref={fila}>
          {enFila.map((g) => (
            <div key={g.titulo} role="group" aria-label={g.titulo} className="k-cinta-grupo">
              <div className="k-cinta-grupo-botones">
                {columnas(g.botones).map((col, k) => (
                  <div key={k} className="k-cinta-columna" data-tam={col[0].chico ? 'chico' : 'grande'}>
                    {col.map((x) => <BotonCinta key={x.id} x={x} actual={actual} contadores={contadores} pulsar={pulsar} />)}
                  </div>
                ))}
              </div>
              <span className="k-cinta-grupo-nombre" aria-hidden="true">{g.titulo}</span>
            </div>
          ))}
          {enMas.length > 0 && (
            <div className="k-desplegable k-cinta-mas" ref={masCaja}>
              <button type="button" ref={masBoton} className="k-boton" aria-expanded={masAbierto} aria-haspopup="true" onClick={alternarMas}>
                Más <ChevronDown size={14} aria-hidden="true" />
              </button>
              {masAbierto && (
                <div className="k-menu k-menu-derecha" role="group" aria-label="Más botones">
                  <div className="k-menu-columna">
                    {enMas.map((g) => (
                      <div key={g.titulo} role="group" aria-label={g.titulo}>
                        <span className="k-menu-titulo">{g.titulo}</span>
                        {g.botones.map((x) => <BotonCinta key={x.id} x={x} actual={actual} contadores={contadores} enMenu
                          pulsar={(b) => { setMasAbierto(false); pulsar(b) }} />)}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** K13r · Los botones de un grupo en columnas, como ERP10: cada grande, la suya; los pequeños, de dos en dos. */
function columnas(botones: readonly Boton[]): Boton[][] {
  const out: Boton[][] = []
  for (const x of botones) {
    const ultima = out[out.length - 1]
    if (x.chico && ultima && ultima[0].chico && ultima.length < 2) ultima.push(x)
    else out.push([x])
  }
  return out
}
