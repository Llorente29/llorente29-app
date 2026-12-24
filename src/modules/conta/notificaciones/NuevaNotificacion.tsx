// src/modules/conta/notificaciones/NuevaNotificacion.tsx
//
// NOT1 · Apuntar una notificación a mano: también una que ya se ha abierto, con su plazo y sus documentos.
import { useId, useState } from 'react'
import { Boton, Campo, Dialogo, Fecha, Selector, Texto } from '@/modules/conta/diseno'
import type { Persona } from '@/modules/conta/crm/canal'
import type { Cliente } from '@/modules/conta/certificados/api'
import { diaMadrid, TIPOS_NOTIFICACION } from '@/modules/conta/certificados/modelo'
import { apuntar, colgar, type Hacer } from './api'
import { ORGANISMOS, plazoListo, viaDe, VIAS, type Plazo } from './modelo'
import { CampoCliente, CamposPlazo } from './piezas'

export function NuevaNotificacion({ cuenta, clientes, personas, hacer, ocupado, cerrar }: {
  cuenta: string; clientes: readonly Cliente[]; personas: readonly Persona[]; hacer: Hacer; ocupado: boolean; cerrar: () => void
}) {
  const hoy = diaMadrid(new Date()), organismos = useId()
  const [d, setD] = useState({ party_id: '', organismo: 'Agencia Tributaria', via: 'dehu', tipo: 'requerimiento', asunto: '', referencia: '', puesta_el: hoy, responsable_id: '' })
  const [abierta, setAbierta] = useState(false)
  const [p, setP] = useState<Plazo>({ abierta: hoy, hasta: '', sin: false, origen: 'leido' })
  const [archivos, setArchivos] = useState<File[]>([])
  const listo = !!d.party_id && !!d.organismo.trim() && !!d.asunto.trim() && !!d.puesta_el && (!abierta || plazoListo(p))
  const guardar = () => void hacer(async () => {
    const r = await apuntar(cuenta, { ...d, ...(abierta ? { abierta_el: p.abierta, plazo_hasta: p.sin ? '' : p.hasta } : {}) })
    if (!archivos.length) return r.texto
    // Ya está apuntada: si un documento falla, se dice las dos cosas, y se puede añadir desde su ficha.
    try { return `${r.texto} ${await colgar(cuenta, r.id, archivos)}` } catch (e) { return `${r.texto} Pero falta el documento: ${(e as Error).message} Añádelo desde su ficha.` }
  }).then((ok) => { if (ok) cerrar() })
  return (
    <Dialogo lateral titulo="Apuntar una notificación" alCerrar={cerrar}
      acciones={<Boton variante="principal" disabled={!listo || ocupado} onClick={guardar}>{ocupado ? 'Guardando…' : 'Apuntarla'}</Boton>}>
      <CampoCliente clientes={clientes} elegido={d.party_id} alElegir={(v) => setD({ ...d, party_id: v })} />
      <div className="nbz-fila">
        <Campo etiqueta="Organismo">{(c) => <>
          <input {...c} className="s-control" list={organismos} value={d.organismo} onChange={(e) => setD({ ...d, organismo: e.target.value, via: viaDe(e.target.value) })} />
          <datalist id={organismos}>{ORGANISMOS.map((o) => <option key={o} value={o} />)}</datalist></>}</Campo>
        <Campo etiqueta="Tipo">{(c) => <Selector {...c} valor={d.tipo} alCambiar={(v) => setD({ ...d, tipo: v })} opciones={Object.entries(TIPOS_NOTIFICACION).map(([valor, texto]) => ({ valor, texto }))} />}</Campo>
      </div>
      <Campo etiqueta="Asunto">{(c) => <Texto {...c} maxLength={300} valor={d.asunto} alCambiar={(v) => setD({ ...d, asunto: v })} />}</Campo>
      <div className="nbz-fila">
        <Campo etiqueta="A disposición desde el" ayuda={abierta ? undefined : 'Hay diez días naturales para abrirla.'}>{(c) => <Fecha {...c} valor={d.puesta_el} alCambiar={(v) => setD({ ...d, puesta_el: v })} />}</Campo>
        <Campo etiqueta="Llega por">{(c) => <Selector {...c} valor={d.via} alCambiar={(v) => setD({ ...d, via: v })} opciones={Object.entries(VIAS).map(([valor, texto]) => ({ valor, texto }))} />}</Campo>
      </div>
      <div className="nbz-bloque" data-destacado={abierta ? '' : undefined}>
        <label className="nbz-marca"><input type="checkbox" checked={abierta} onChange={(e) => setAbierta(e.target.checked)} />Ya está abierta</label>
        {abierta && <CamposPlazo cuenta={cuenta} tipo={d.tipo} valor={p} alCambiar={setP} />}
      </div>
      <Campo etiqueta="Quién la lleva" ayuda="Recibe los avisos antes de que venza.">{(c) => <Selector {...c} valor={d.responsable_id} alCambiar={(v) => setD({ ...d, responsable_id: v })}
        opciones={[{ valor: '', texto: 'Quien lleva a este cliente' }, ...personas.map((x) => ({ valor: x.user_id, texto: x.nombre }))]} />}</Campo>
      <Campo etiqueta="Referencia (si la tiene)">{(c) => <Texto {...c} maxLength={120} valor={d.referencia} alCambiar={(v) => setD({ ...d, referencia: v })} />}</Campo>
      <Campo etiqueta="Documentos">{(c) => <input {...c} type="file" multiple className="nbz-archivo" onChange={(e) => setArchivos([...(e.target.files ?? [])])} />}</Campo>
    </Dialogo>
  )
}
