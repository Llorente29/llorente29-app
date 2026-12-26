// src/modules/conta/piel/recibidas/FichaPiel.tsx
//
// D2 · Las piezas de la ficha «Introducción de facturas recibidas» con la piel nueva (maqueta aprobada del marco, 06/12):
//
//   · BandejaYContabilizar: a la derecha de la barra, «Bandeja ‹ 2 / 10 ›» (la cola de la lista de la que se viene) y el
//     botón principal: «Contabilizar y siguiente Ctrl ↵» en una leída, «Contabilizar y nueva» en una escrita a mano. Hace lo
//     mismo que Intro al final de la ficha (guardarYSiguiente): guarda, valida y pasa.
//   · AsientoQueSeGenera: «El asiento que se genera», abajo y siempre a la vista: el asiento de la factura (y el de su
//     pago) como la rejilla de la v0, con el debe, el haber y el descuadre; «Editar el asiento».
//
// La ficha (FichaRecibida) las pinta solo con el aspecto nuevo; sin él, la de hoy, igual.

import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react'
import { Boton, Caja, Pastilla, Rejilla, type Columna } from '../piezas'
import { EnLaBarra } from '@/modules/conta/piel/barraPartida/BarraPartida'
import { totalesDelAsiento, type GrupoAsiento, type LineaAsientoPiel } from './ficha'

export function BandejaYContabilizar({ pos, total, antes, despues, primario }: {
  /** La posición en la cola (desde 1) y cuántas hay; sin cola (a mano, o abierta desde otro sitio), sin bandeja. */
  pos: number | null; total: number
  antes: (() => void) | null; despues: (() => void) | null
  primario: { texto: string; tecla?: string; hacer: () => void; puede: boolean; titulo?: string } | null
}) {
  return (
    <span className="pl-fr-der">
      {pos !== null && total > 0 && (
        <span className="pl-fr-bandeja" role="group" aria-label="Bandeja">
          <span className="pl-fr-bandeja-nombre">Bandeja</span>
          <button type="button" aria-label="La anterior de la bandeja" disabled={!antes} onClick={antes ?? undefined}><ChevronLeft /></button>
          <b>{pos} / {total}</b>
          <button type="button" aria-label="La siguiente de la bandeja" disabled={!despues} onClick={despues ?? undefined}><ChevronRight /></button>
        </span>
      )}
      {primario && (
        <EnLaBarra hueco="accion"><Boton tipo="primario" tecla={primario.tecla} onClick={primario.hacer} disabled={!primario.puede} title={primario.titulo} data-prueba="contabilizar-piel">
          {primario.texto}
        </Boton></EnLaBarra>
      )}
    </span>
  )
}

/** D3 · «Descartar» (no es una factura, está repetida…), con su motivo. 26/12: a la izquierda, lejos de «Contabilizar». */
export function Descartar({ hacer, puede }: { hacer: () => void; puede: boolean }) {
  return (
    <button type="button" className="kp-barra-texto" onClick={hacer} disabled={!puede} title="Descartarla con su motivo: no es una factura, está repetida… (se puede deshacer)" data-prueba="descartar-piel">
      <Trash2 aria-hidden="true" />Descartar
    </button>
  )
}

const cifra = (n: number) => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function AsientoQueSeGenera({ grupos, nota, vivo, editar, fecha, aviso }: {
  grupos: readonly GrupoAsiento[]
  /** Por qué aún no hay asiento (falta la cuenta de gasto…), si no lo hay. */
  nota: ReactNode
  /** El de una factura por contabilizar: se rehace al teclear. */
  vivo: boolean
  editar: { puede: boolean; titulo: string; hacer: () => void }
  fecha: string
  /** X40 · Lo que se dice al lado del título mientras se rehace (al modificar una contabilizada: que sigue siendo el mismo asiento). */
  aviso?: string
}) {
  const filas: (LineaAsientoPiel & { clave: string; grupo: string | null })[] = grupos.flatMap((g, i) =>
    g.lineas.map((l, j) => ({ ...l, clave: `${i}-${j}`, grupo: j === 0 ? g.titulo : null })))
  const t = totalesDelAsiento(grupos)
  const columnas: Columna<(typeof filas)[number]>[] = [
    // X40 · Con «…» si no cabe: un título largo no puede echar fuera el Debe y el Haber.
    { id: 'asiento', titulo: 'Asiento', ancho: 96, maximo: 96, celda: (l) => (l.grupo ? <span className="pl-fr-grupo" title={l.grupo}>{l.grupo}</span> : null) },
    { id: 'cuenta', titulo: 'Cuenta', mono: true, ancho: 92, celda: (l) => (l.cuenta || <span className="pl-fr-falta" data-prueba="cuenta-falta">falta</span>) },
    { id: 'nombre', titulo: 'Nombre', maximo: 260, celda: (l) => <span title={l.nombre}>{l.nombre}</span> },
    { id: 'concepto', titulo: 'Concepto', maximo: 260, celda: (l) => <span title={l.concepto}>{l.concepto}</span> },
    { id: 'debe', titulo: 'Debe', numero: true, ancho: 92, celda: (l) => (l.lado === 'debe' ? cifra(l.importe) : '') },
    { id: 'haber', titulo: 'Haber', numero: true, ancho: 92, celda: (l) => (l.lado === 'haber' ? cifra(l.importe) : '') },
  ]
  return (
    <div className="pl-fr-asiento" data-prueba="asiento-que-se-genera">
      <Caja titulo="El asiento que se genera" nota={vivo ? <><span className="pl-fr-punto" aria-hidden="true" />{aviso ? <span data-prueba="asiento-aviso">{aviso} · </span> : null}se rehace al teclear</> : undefined}
        acciones={<Boton icono={<Pencil />} onClick={editar.hacer} disabled={!editar.puede} title={editar.titulo} data-prueba="editar-asiento">Editar el asiento</Boton>}
        pie={<>
          <span className="pl-fr-pie-izq">{fecha}{filas.length ? ` · ${filas.length} ${filas.length === 1 ? 'apunte' : 'apuntes'}` : ''}</span>
          <span>Total debe <b>{cifra(t.debe)}</b></span>
          <span>Total haber <b>{cifra(t.haber)}</b></span>
          <Pastilla tono={t.descuadre === 0 ? 'turquesa' : 'rojo'}>Descuadre {cifra(t.descuadre)}</Pastilla>
        </>}>
        {nota && <p className="pl-fr-nota" data-prueba="sin-propuesta">{nota}</p>}
        <Rejilla etiqueta="El asiento que se genera" columnas={columnas} filas={filas} clave={(l) => l.clave}
          vacia={nota ? '' : 'Aún no hay asiento: escribe la factura y sale aquí.'} />
      </Caja>
    </div>
  )
}
