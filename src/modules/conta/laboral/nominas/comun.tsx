// src/modules/conta/laboral/nominas/comun.tsx
//
// NOM2d · Lo que comparten las tres pantallas de Nóminas, con las piezas de Sumied (ASP6a): el marco de la página, el aviso de «cálculo de
// prueba», el aviso de hecho o fallo y la cuenta que suma a la vista.

import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { eurosExactos } from '@/modules/conta/lib/formato'
import { AvisoHecho, Boton } from '@/modules/conta/diseno'
import { EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { claveMes, sumaMeses, tituloMes, type Mes } from './nominas'

export interface Aviso { texto: string; mal?: boolean }

/** El marco de cada pantalla de Nóminas: encabezado de Sumied (título, frase con la cuenta, un solo botón principal) y el cuerpo. */
export function Pagina({ titulo, frase, principal, secundarios, prueba, children }: {
  titulo: ReactNode; frase?: ReactNode; principal?: ReactNode; secundarios?: ReactNode; prueba: string; children?: ReactNode
}) {
  return (
    <div className="s-pagina lab-nom" data-prueba={prueba}>
      <EncabezadoPagina titulo={titulo} frase={frase} principal={principal} secundarios={secundarios} />
      {children}
    </div>
  )
}

export function Atras({ volver, texto }: { volver: () => void; texto: string }) {
  return <button type="button" className="lab-nom-atras" onClick={volver} data-prueba="nom-volver"><ChevronLeft size={16} aria-hidden="true" />{texto}</button>
}

/** El aviso, en una línea y sin color de alarma: mientras las nóminas las haga Cegid, esto es solo una prueba. */
export function DePrueba({ oficial }: { oficial: boolean }) {
  if (oficial) return null
  return (
    <p className="s-aviso-lista lab-nom-prueba" data-prueba="nom-prueba">
      <b>Cálculo de prueba.</b> Las nóminas de esta empresa las hace Cegid. Aquí no se paga ni se presenta nada, y el trabajador no lo ve.
    </p>
  )
}

export function Dicho({ aviso }: { aviso: Aviso | null }) {
  if (!aviso) return null
  return <div data-prueba="nom-dicho"><AvisoHecho tono={aviso.mal ? 'falta' : 'ok'}>{aviso.texto}</AvisoHecho></div>
}

export interface Renglon { texto: string; importe: number; resta?: boolean; total?: boolean }

/** Una cuenta que se ve entera: lo que suma y lo que resta, y debajo el resultado. */
export function Cuenta({ filas, etiqueta }: { filas: readonly Renglon[]; etiqueta: string }) {
  return (
    <dl className="lab-nom-cuenta" aria-label={etiqueta}>
      {filas.map((f) => (
        <div key={f.texto} data-total={f.total || undefined}>
          <dt>{f.resta ? `Menos ${/^([A-ZÁÉÍÓÚ]{2}|Seguridad Social)/.test(f.texto) ? f.texto : f.texto.charAt(0).toLowerCase() + f.texto.slice(1)}` : f.texto}</dt>
          <dd>{f.resta ? '−' : ''}{eurosExactos(Math.abs(f.importe))}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Cuánto va hecho: dos tramos, lo hecho y lo que falta. */
export function Progreso({ hecho, falta }: { hecho: number; falta: number }) {
  return (
    <div className="lab-nom-progreso" aria-hidden="true">
      {hecho > 0 && <span data-tono="ok" style={{ flexGrow: hecho }} />}
      {falta > 0 && <span data-tono="falta" style={{ flexGrow: falta }} />}
    </div>
  )
}

/** El mes que se mira, con su flecha a cada lado: de diciembre de 2023 al mes que viene. */
export function SelectorMes({ mes, maximo, irMes }: { mes: Mes; maximo: Mes; irMes: (m: Mes) => void }) {
  return (
    <div className="lab-nom-mes" role="group" aria-label="Mes">
      <Boton onClick={() => irMes(sumaMeses(mes, -1))} disabled={claveMes(mes) <= '2023-12'} aria-label="Mes anterior" data-prueba="nom-mes-antes"><ChevronLeft size={16} aria-hidden="true" /></Boton>
      <b data-prueba="nom-mes">{tituloMes(mes)}</b>
      <Boton onClick={() => irMes(sumaMeses(mes, 1))} disabled={claveMes(mes) >= claveMes(maximo)} aria-label="Mes siguiente" data-prueba="nom-mes-despues"><ChevronRight size={16} aria-hidden="true" /></Boton>
    </div>
  )
}
