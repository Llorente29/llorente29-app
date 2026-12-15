// src/modules/conta/crm/clientes/relaciones/PanelRelaciones.tsx
//
// CRM25 · El panel «Relaciones» de la ficha 360, fiel a la maqueta aprobada (nombre, papel con su %, de dónde sale, y
// «+ Añadir»). Junta tres cosas: las relaciones apuntadas (conta_crm_relacion, vistas desde las dos fichas), sus contactos
// del CRM externo y las propuestas del motor (posible duplicado o relación), que se deciden en la bandeja. Una propuesta
// de Bitrix24 se confirma o se descarta aquí mismo. Regla 7: no se esconde ninguna; regla 8: cada botón confirma o falla
// en pantalla.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ExternalLink, Link2, Pencil, Plus, Trash2, X } from 'lucide-react'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import { rutaConta } from '@/config/navegacion'
import { rutaFichaCliente } from '@/modules/conta/crm/clientes/ficha/cobros'
import type { Relacion } from '@/modules/conta/crm/clientes/ficha/modelo'
import { leerClientes } from '@/modules/conta/crm/clientes/api'
import { decidirRelacion, guardarRelacion, leerRelaciones, quitarRelacion } from '@/modules/conta/crm/clientes/relaciones/api'
import { llevaPorcentaje, ORIGEN, PAPELES, relacionesDeFicha, type Papel, type RelacionDeFicha } from '@/modules/conta/crm/clientes/relaciones/modelo'
import { Chip } from '@/modules/conta/crm/piel/Piel'

interface Borrador { id: string | null; conParty: string | null; conNombre: string; papel: Papel; porcentaje: string; detalle: string }
const VACIO: Borrador = { id: null, conParty: null, conNombre: '', papel: 'administrador', porcentaje: '', detalle: '' }

export function PanelRelaciones({ cuenta, partyId, delCrm }: { cuenta: string; partyId: string; delCrm: Relacion[] }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', cuenta, 'relaciones', partyId], staleTime: 60_000, queryFn: () => leerRelaciones(cuenta, partyId) })
  const rels = useMemo(() => (q.data ? relacionesDeFicha(partyId, q.data.filas, q.data.nombres) : []), [q.data, partyId])
  const [borrador, setBorrador] = useState<Borrador | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const total = rels.length + delCrm.length

  const refrescar = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['crm', cuenta, 'relaciones'] }),
    qc.invalidateQueries({ queryKey: ['crm', cuenta, 'bandeja'] }),
  ])
  const hacer = async (fn: () => Promise<unknown>, ok: string, mal: string) => {
    setOcupado(true); setAviso(null)
    try { await fn(); setAviso({ ok: true, texto: ok }); await refrescar(); return true } catch (e) { setAviso({ ok: false, texto: `${mal}: ${(e as Error).message}` }); return false } finally { setOcupado(false) }
  }

  const guardar = async () => {
    if (!borrador) return
    const pct = borrador.porcentaje.trim() ? Number(borrador.porcentaje.replace(',', '.')) : null
    const nombre = borrador.conParty ? null : borrador.conNombre.trim()
    const quien = borrador.conParty ? 'la ficha elegida' : `«${nombre}»`
    const hecho = await hacer(() => guardarRelacion(cuenta, {
      id: borrador.id, party: partyId, conParty: borrador.conParty, conNombre: nombre, papel: borrador.papel,
      porcentaje: llevaPorcentaje(borrador.papel) ? pct : null, detalle: borrador.detalle.trim() || null,
    }), `Guardada: ${quien} como ${PAPELES.find((p) => p.id === borrador.papel)!.etiqueta.toLowerCase()}${pct && llevaPorcentaje(borrador.papel) ? ` (${pct} %)` : ''}.`, 'No se ha guardado la relación')
    if (hecho) setBorrador(null)
  }

  const editar = (r: RelacionDeFicha) => setBorrador({
    id: r.id, conParty: r.otraFicha, conNombre: r.otraFicha ? '' : r.nombre, papel: r.papelId,
    porcentaje: r.porcentaje ? String(r.porcentaje).replace('.', ',') : '', detalle: r.detalle ?? '',
  })

  return (
    <section className="crm-tarjeta fc-panel" aria-label="Relaciones">
      <header className="fc-panel-cab">
        <Link2 size={15} aria-hidden /><b>Relaciones</b><span className="fc-tenue">{total}</span>
        <button className="cl-enlace fc-der" onClick={() => { setBorrador(VACIO); setAviso(null) }} aria-label="Añadir una relación"><Plus size={13} aria-hidden /> Añadir</button>
      </header>
      {q.isError && <p className="eq-error" role="alert">{(q.error as Error).message}</p>}
      {total === 0 && !borrador && <p className="fc-tenue">Sin relaciones ni contactos. Apunta su administrador, sus socios o su familia con «Añadir».</p>}

      {borrador && <FormRelacion cuenta={cuenta} partyId={partyId} b={borrador} cambiar={setBorrador} ocupado={ocupado} guardar={() => void guardar()} cancelar={() => setBorrador(null)} />}

      <ul className="fc-lista">
        {rels.map((r) => (
          <li key={r.id} className="fc-rel">
            <span className={`eq-cara eq-cara-${colorDe(r.otraFicha ?? r.id)}`} style={{ width: 28, height: 28, fontSize: 11 }} aria-hidden>{iniciales(r.nombre)}</span>
            <div className="fc-rel-texto">
              <div>{r.otraFicha ? <Link className="cl-enlace" to={rutaFichaCliente(r.otraFicha)}>{r.nombre}</Link> : <b>{r.nombre}</b>}</div>
              <div className="fc-tenue">{r.papel}{r.detalle ? ` · ${r.detalle}` : ''}</div>
              {r.propuesta && (
                <div className="rl-propuesta">
                  <span className="fc-tenue">{ORIGEN[r.origen]}: ¿es correcto?</span>
                  <button className="eq-boton eq-boton-accion" disabled={ocupado} onClick={() => void hacer(() => decidirRelacion(cuenta, r.id, true), `Confirmada: ${r.nombre} (${r.papel}).`, 'No se ha confirmado')}><Check size={12} aria-hidden /> Sí</button>
                  <button className="eq-boton" disabled={ocupado} onClick={() => void hacer(() => decidirRelacion(cuenta, r.id, false), `Descartada: ${r.nombre}. Sumied no la volverá a proponer.`, 'No se ha descartado')}><X size={12} aria-hidden /> No</button>
                </div>
              )}
            </div>
            {r.propuesta ? <Chip tono="ambar">Propuesta</Chip> : (
              <span className="rl-acciones">
                {!r.desdeLaOtra && <button className="cl-enlace" disabled={ocupado} onClick={() => editar(r)} aria-label={`Cambiar la relación con ${r.nombre}`}><Pencil size={12} aria-hidden /></button>}
                <button className="cl-enlace" disabled={ocupado} onClick={() => void hacer(() => quitarRelacion(cuenta, r.id), `Quitada la relación con ${r.nombre}.`, 'No se ha quitado')} aria-label={`Quitar la relación con ${r.nombre}`}><Trash2 size={12} aria-hidden /></button>
              </span>
            )}
          </li>
        ))}
        {delCrm.map((r) => (
          <li key={r.clave} className="fc-rel">
            <span className={`eq-cara eq-cara-${colorDe(r.clave)}`} style={{ width: 28, height: 28, fontSize: 11 }} aria-hidden>{iniciales(r.nombre)}</span>
            <div className="fc-rel-texto">
              <div>{r.otraFicha ? <Link className="cl-enlace" to={rutaFichaCliente(r.otraFicha)}>{r.nombre}</Link> : <b>{r.nombre}</b>}</div>
              <div className="fc-tenue">{r.detalle}</div>
            </div>
            <Chip tono={r.tono}>{r.papel}</Chip>
            {r.url && <a href={r.url} target="_blank" rel="noreferrer noopener" className="cl-enlace" aria-label={`Ver ${r.nombre} en Bitrix24`}><ExternalLink size={12} aria-hidden /></a>}
          </li>
        ))}
      </ul>
      {delCrm.some((r) => r.otraFicha) && <p className="fc-tenue">Unir los duplicados o convertirlos en relación: en la <Link className="cl-enlace" to={rutaConta('crm/clientes/duplicados')}>bandeja de duplicados</Link>.</p>}
      {aviso && <p className={aviso.ok ? 'fc-esc-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
    </section>
  )
}

/** Añadir o cambiar una relación: otra ficha de cliente (buscándola) o una persona sin ficha, su papel y su %. */
function FormRelacion({ cuenta, partyId, b, cambiar, ocupado, guardar, cancelar }: {
  cuenta: string; partyId: string; b: Borrador; cambiar: (b: Borrador) => void; ocupado: boolean; guardar: () => void; cancelar: () => void
}) {
  const clientes = useQuery({ queryKey: ['crm', cuenta, 'clientes'], staleTime: 60_000, queryFn: () => leerClientes(cuenta) })
  const [busca, setBusca] = useState('')
  const elegida = b.conParty ? clientes.data?.find((c) => c.id === b.conParty) : null
  const t = busca.trim().toLowerCase()
  const opciones = t.length >= 2
    ? (clientes.data ?? []).filter((c) => c.id !== partyId && !c.archivado && (c.nombre.toLowerCase().includes(t) || (c.nif ?? '').toLowerCase().includes(t))).slice(0, 6)
    : []
  const listo = (b.conParty || b.conNombre.trim()) && !ocupado
  return (
    <div className="rl-form" role="group" aria-label={b.id ? 'Cambiar la relación' : 'Nueva relación'}>
      <label className="rl-campo">Quién
        {elegida
          ? <span className="rl-elegida"><b>{elegida.nombre}</b>{elegida.nif ? ` · ${elegida.nif}` : ''} <button className="cl-enlace" onClick={() => cambiar({ ...b, conParty: null })}>Cambiar</button></span>
          : <input className="fc-esc-campo" value={b.conParty ? '' : (busca || b.conNombre)} placeholder="Busca un cliente o escribe el nombre de la persona"
              onChange={(e) => { setBusca(e.target.value); cambiar({ ...b, conParty: null, conNombre: e.target.value }) }} aria-label="Quién" />}
      </label>
      {!elegida && opciones.length > 0 && (
        <ul className="rl-opciones" aria-label="Clientes que encajan">
          {opciones.map((c) => (
            <li key={c.id}><button className="cl-enlace" onClick={() => { cambiar({ ...b, conParty: c.id, conNombre: '' }); setBusca('') }}>{c.nombre}{c.nif ? ` · ${c.nif}` : ''}</button></li>
          ))}
        </ul>
      )}
      {!elegida && t.length >= 2 && opciones.length === 0 && !clientes.isLoading && <p className="fc-tenue">Ningún cliente se llama así: se apuntará «{busca.trim()}» como persona sin ficha.</p>}
      <div className="rl-fila">
        <label className="rl-campo">Es su
          <select className="fc-esc-campo" value={b.papel} onChange={(e) => cambiar({ ...b, papel: e.target.value as Papel })} aria-label="Qué es">
            {PAPELES.map((p) => <option key={p.id} value={p.id}>{p.etiqueta}</option>)}
          </select>
        </label>
        {llevaPorcentaje(b.papel) && (
          <label className="rl-campo rl-pct">%
            <input className="fc-esc-campo" inputMode="decimal" value={b.porcentaje} onChange={(e) => cambiar({ ...b, porcentaje: e.target.value })} aria-label="Porcentaje" placeholder="60" />
          </label>
        )}
      </div>
      <input className="fc-esc-campo" value={b.detalle} maxLength={500} onChange={(e) => cambiar({ ...b, detalle: e.target.value })} placeholder="Nota (opcional): hermano de Ana, desde 2021…" aria-label="Nota de la relación" />
      <div className="rl-fila">
        <button className="eq-boton eq-boton-accion" disabled={!listo} onClick={guardar}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
        <button className="eq-boton" onClick={cancelar}>Cancelar</button>
      </div>
    </div>
  )
}
