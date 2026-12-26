// src/modules/conta/crm/web/EstadoWeb.tsx
//
// CHW1 · Encima de la caja de contestar, en una conversación del chat de la web: si quien escribe sigue ahí, desde qué página, y si se ha ido,
// que lo contestado se le puede mandar también por correo. Sale solo si se pulsa.
import { useQuery } from '@tanstack/react-query'
import { Mail } from 'lucide-react'
import * as canal from '@/modules/conta/crm/canal'
import { paginaCorta } from './canales'

export default function EstadoWeb({ id, texto, ocupado, alPorCorreo }: { id: string; texto: string; ocupado: boolean; alPorCorreo: () => void }) {
  const q = useQuery({ queryKey: ['crm', 'canal', 'web-estado', id], queryFn: () => canal.estadoWeb(id), refetchInterval: 10_000 })
  const e = q.data
  if (!e) return null
  return (
    <span className="bdj-web" data-en-linea={e.en_linea}>
      <span role="status"><i aria-hidden="true" />{e.en_linea ? 'Está en la web ahora' : 'Ya no está en la web. Lo verá si vuelve'}</span>
      {e.pagina && <a href={e.pagina} target="_blank" rel="noopener noreferrer" title={`Desde dónde escribió: ${e.pagina}`}>{paginaCorta(e.pagina)}</a>}
      <span title="Ha escrito él mismo su nombre y su correo: nadie los ha comprobado">Comprueba quién es antes de darle datos</span>
      {!e.en_linea && e.por_correo && (
        <button type="button" className="bdj-enlace" disabled={ocupado || !texto.trim()} title={texto.trim() ? `Sale a ${e.correo}` : 'Escribe antes la respuesta'} onClick={alPorCorreo}><Mail size={12} aria-hidden />Mandársela por correo</button>
      )}
    </span>
  )
}
