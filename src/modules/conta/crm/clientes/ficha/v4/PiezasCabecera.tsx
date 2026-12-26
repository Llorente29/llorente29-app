// src/modules/conta/crm/clientes/ficha/v4/PiezasCabecera.tsx
//
// Quién es el cliente y sus cifras, como dos piezas sueltas que solo pintan lo que se les da: no leen nada ni conocen la
// ficha. Así las puede usar también otro sitio que tenga que decir «quién es» de un vistazo (por ejemplo, un aviso de
// llamada). La ficha las usa desde Cabecera.tsx.
import type { ReactNode } from 'react'
import { Ban } from 'lucide-react'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import { nombreSinCorte, type EstadoUnico } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'

export function IdentidadCliente({ id, nombre, estado, verEstado = false, alVerEstado, marcas, children, titulo: Titulo = 'h1' }: {
  id: string
  nombre: string
  estado: EstadoUnico | null
  verEstado?: boolean
  /** Con ello, el estado es un botón que enseña por qué lo tiene; sin ello, solo se lee. */
  alVerEstado?: () => void
  /** Etiquetas junto al estado («Solo renta»). */
  marcas?: ReactNode
  /** La línea de debajo del nombre: NIF, ciudad, quién lo lleva… */
  children?: ReactNode
  titulo?: 'h1' | 'h2'
}) {
  const dentro = estado && <>{estado.tono === 'suspendido' ? <Ban size={12} aria-hidden /> : <span className="f4-punto" aria-hidden />}{estado.texto}</>
  return (
    <div className="f4-quien">
      <span className={`f4-avatar eq-cara-${colorDe(id)}`} aria-hidden>{iniciales(nombre)}</span>
      <div className="f4-quien-texto">
        <div className="f4-nombre-linea">
          <Titulo className="f4-nombre" title={nombre}>{nombreSinCorte(nombre)}</Titulo>
          {estado && (alVerEstado
            ? <button type="button" className={`f4-estado f4-estado-${estado.tono}`} title={estado.detalle ?? 'Por qué tiene este estado'} aria-expanded={verEstado}
                aria-label={`Estado: ${estado.texto}. Ver por qué`} onClick={alVerEstado}>{dentro}</button>
            : <span className={`f4-estado f4-estado-${estado.tono}`}>{dentro}</span>)}
          {marcas}
        </div>
        <div className="f4-cab-linea">{children}</div>
      </div>
    </div>
  )
}

/** Una de las cifras de la cabecera. */
export interface CifraCabecera {
  id: string; etiqueta: string; valor: string; tip: string; rojo?: boolean; vacia?: boolean; alPulsar?: () => void
  /** Una línea pequeña debajo: el importe del próximo cobro, qué modelo vence… */
  pie?: string
}

export function CifrasCliente({ cifras }: { cifras: readonly CifraCabecera[] }) {
  return (
    <dl className="f4-cifras" aria-label="Cifras del cliente">
      {cifras.map((c) => {
        const dentro = (
          <>
            <dt>{c.etiqueta}</dt>
            <dd className={`${c.rojo ? 'f4-rojo' : ''}${c.vacia ? ' f4-tenue' : ''}`}>{c.valor}</dd>
            <dd className="f4-cifra-pie">{c.pie ?? ''}</dd>
          </>
        )
        return c.alPulsar
          ? <button key={c.id} type="button" className="f4-cifra" data-cifra={c.id} title={c.tip} onClick={c.alPulsar} aria-label={`${c.etiqueta}: ${c.valor}${c.pie ? ` (${c.pie})` : ''}. ${c.tip}`}>{dentro}</button>
          : <div key={c.id} className="f4-cifra" data-cifra={c.id} title={c.tip}>{dentro}</div>
      })}
    </dl>
  )
}
