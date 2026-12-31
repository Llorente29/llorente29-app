// src/modules/conta/notificaciones/piezas.tsx
//
// NOT1 · Lo que comparten la ficha de una notificación y «Apuntar una»: el buscador de cliente y el plazo para contestar.
import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Campo, Fecha } from '@/modules/conta/diseno'
import { fecha } from '@/modules/conta/certificados/modelo'
import type { Cliente } from '@/modules/conta/certificados/api'
import { plazoDeLaCarta, plazoDesde } from './api'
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

/** Qué día se abrió y hasta cuándo se puede contestar. Propone lo que dice la carta (con sus palabras); la tabla del despacho, solo si Sumied no la ha leído. */
export function CamposPlazo({ cuenta, tipo, carta, leida = false, valor, alCambiar }: { cuenta: string; tipo: string; carta?: string; leida?: boolean; valor: Plazo; alCambiar: (p: Plazo) => void }) {
  const q = useQuery({ queryKey: ['cyn-plazo-desde', cuenta, tipo, valor.abierta], queryFn: () => plazoDesde(cuenta, tipo, valor.abierta), enabled: !!valor.abierta && !carta && !leida, staleTime: 60_000 })
  const c = useQuery({ queryKey: ['cyn-plazo-carta', carta, valor.abierta], queryFn: () => plazoDeLaCarta(carta!, valor.abierta), enabled: !!carta && !!valor.abierta, staleTime: 60_000 })
  const leido = c.data?.hasta ?? null, recurso = c.data?.recurso ?? null, propuesto = leido ?? (carta || leida ? null : q.data?.hasta ?? null)
  return (
    <>
      <div className="nbz-fila">
        <Campo etiqueta="Se abrió el">{(p) => <Fecha {...p} valor={valor.abierta} alCambiar={(v) => alCambiar({ ...valor, abierta: v })} />}</Campo>
        {!valor.sin && <Campo etiqueta="Contestar antes del">{(p) => <Fecha {...p} valor={valor.hasta} alCambiar={(v) => alCambiar({ ...valor, hasta: v, origen: 'leido' })} />}</Campo>}
      </div>
      {!valor.sin && propuesto && propuesto !== valor.hasta && (
        <p>{leido ? 'Contando lo que dice la carta desde ese día' : `Lo normal en este tipo son ${q.data!.dias} días ${q.data!.habiles ? 'hábiles' : 'naturales'}`}: el {fecha(propuesto)}. Compruébalo en el documento.{' '}
          <button type="button" className="s-boton" data-variante="enlace" onClick={() => alCambiar({ ...valor, hasta: propuesto, origen: leido ? 'leido' : 'tabla' })}>Usar el {fecha(propuesto)}</button></p>
      )}
      {!valor.sin && leida && !carta && <p>La carta no dice ningún plazo. Si has visto uno, ponlo; si no hay que hacer nada, márcalo abajo.</p>}
      {!valor.sin && recurso && recurso !== valor.hasta && (
        <p>{c.data?.que === 'recurso' ? 'La carta no obliga a contestar. Si se quiere recurrir' : 'Para recurrir, que es opcional'}: hasta el {fecha(recurso)}, contando desde ese día.{' '}
          {c.data?.que === 'recurso' && <button type="button" className="s-boton" data-variante="enlace" onClick={() => alCambiar({ ...valor, hasta: recurso, origen: 'leido' })}>Vamos a recurrir</button>}</p>
      )}
      <label className="nbz-marca"><input type="checkbox" checked={valor.sin} onChange={(e) => alCambiar({ ...valor, sin: e.target.checked })} />No hay que contestarla</label>
    </>
  )
}
