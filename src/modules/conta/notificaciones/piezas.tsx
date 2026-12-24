// src/modules/conta/notificaciones/piezas.tsx
//
// NOT1 · Lo que comparten la ficha de una notificación y «Apuntar una»: el buscador de cliente y el plazo para contestar.
import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Campo, Fecha } from '@/modules/conta/diseno'
import { fecha } from '@/modules/conta/certificados/modelo'
import type { Cliente } from '@/modules/conta/certificados/api'
import { plazoDesde } from './api'
import { clienteDe, etiquetaCliente, type Plazo } from './modelo'

/** Se escribe el nombre o el NIF y se elige de la lista. */
export function CampoCliente({ clientes, elegido, alElegir }: { clientes: readonly Cliente[]; elegido: string; alElegir: (party: string) => void }) {
  const lista = useId()
  const [texto, setTexto] = useState<string | null>(null)
  const actual = clientes.find((c) => c.party_id === elegido)
  const escrito = texto ?? (actual ? etiquetaCliente(actual) : '')
  return (
    <Campo etiqueta="Cliente" aviso={escrito && !elegido ? 'Elige uno de la lista.' : null}>
      {(p) => <>
        <input {...p} type="search" className="s-control" list={lista} autoComplete="off" placeholder="Nombre o NIF" value={escrito}
          onChange={(e) => { setTexto(e.target.value); alElegir(clienteDe(clientes, e.target.value)?.party_id ?? '') }} />
        <datalist id={lista}>{clientes.map((c) => <option key={c.party_id} value={etiquetaCliente(c)} />)}</datalist>
      </>}
    </Campo>
  )
}

/** Qué día se abrió y hasta cuándo se puede contestar. La tabla del despacho propone; lo que vale es lo que diga el documento. */
export function CamposPlazo({ cuenta, tipo, valor, alCambiar }: { cuenta: string; tipo: string; valor: Plazo; alCambiar: (p: Plazo) => void }) {
  const q = useQuery({ queryKey: ['cyn-plazo-desde', cuenta, tipo, valor.abierta], queryFn: () => plazoDesde(cuenta, tipo, valor.abierta), enabled: !!valor.abierta, staleTime: 60_000 })
  const propuesto = q.data?.hasta ?? null
  return (
    <>
      <div className="nbz-fila">
        <Campo etiqueta="Se abrió el">{(p) => <Fecha {...p} valor={valor.abierta} alCambiar={(v) => alCambiar({ ...valor, abierta: v })} />}</Campo>
        {!valor.sin && <Campo etiqueta="Contestar antes del">{(p) => <Fecha {...p} valor={valor.hasta} alCambiar={(v) => alCambiar({ ...valor, hasta: v, origen: 'leido' })} />}</Campo>}
      </div>
      {!valor.sin && propuesto && propuesto !== valor.hasta && (
        <p>Lo normal en este tipo son {q.data!.dias} días {q.data!.habiles ? 'hábiles' : 'naturales'}: el {fecha(propuesto)}. Compruébalo en el documento.{' '}
          <button type="button" className="s-boton" data-variante="enlace" onClick={() => alCambiar({ ...valor, hasta: propuesto, origen: 'tabla' })}>Usar el {fecha(propuesto)}</button></p>
      )}
      <label className="nbz-marca"><input type="checkbox" checked={valor.sin} onChange={(e) => alCambiar({ ...valor, sin: e.target.checked })} />No hay que contestarla</label>
    </>
  )
}
