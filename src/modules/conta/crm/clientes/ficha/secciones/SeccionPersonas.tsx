// FD8 · Sección «Personas y empresas» (§4.11): filas `rel` con cara, nombre, relación y %, y la línea de contexto de SU ficha.
// Las propuestas (de Bitrix24 o del motor) suben arriba con «Confirmar» / «Descartar»; cada botón confirma o falla en pantalla
// con contenido (regla 8) y quitar una relación apuntada a mano se puede deshacer. Nada se esconde (regla 7). Escribe solo con
// las funciones de CRM25 (relaciones/api.ts): nada va a Bitrix24 y nada toca facturación ni cobros.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ExternalLink, Pencil, Plus, Trash2, X } from 'lucide-react'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import { rutaConta } from '@/config/navegacion'
import { Esqueleto, Tarjeta, VacioConAccion, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { rutaFichaCliente } from '@/modules/conta/crm/clientes/ficha/cobros'
import { relaciones } from '@/modules/conta/crm/clientes/ficha/modelo'
import { correosDe, filasPersonas, fraseDecision, resumenPersonas, type FilaPersona } from '@/modules/conta/crm/clientes/ficha/modeloPersonas'
import { useEstadosOtras } from '@/modules/conta/crm/clientes/ficha/datosPersonas'
import { decidirRelacion, guardarRelacion, leerRelaciones, quitarRelacion } from '@/modules/conta/crm/clientes/relaciones/api'
import { llevaPorcentaje, PAPELES, relacionesDeFicha } from '@/modules/conta/crm/clientes/relaciones/modelo'
import { FormRelacion } from '@/modules/conta/crm/clientes/relaciones/PanelRelaciones'
import { VACIO, type Borrador } from '@/modules/conta/crm/clientes/relaciones/borrador'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/ficha/personas.css'

export default function SeccionPersonas({ ctx }: { ctx: ContextoFicha }) {
  const { cuenta, partyId } = ctx
  const d = ctx.datos
  const qc = useQueryClient()
  const avisar = useAviso()
  const q = useQuery({ queryKey: ['crm', cuenta, 'relaciones', partyId], staleTime: 60_000, queryFn: () => leerRelaciones(cuenta, partyId) })
  const rels = useMemo(() => (q.data ? relacionesDeFicha(partyId, q.data.filas, q.data.nombres) : []), [q.data, partyId])
  const ids = useMemo(() => [...new Set(rels.map((r) => r.otraFicha).filter((x): x is string => !!x))], [rels])
  const estados = useEstadosOtras(cuenta, ids)
  const filas = useMemo(() => filasPersonas(rels, estados.data?.estados ?? new Map(), estados.data?.notas ?? new Map()), [rels, estados.data])
  const delCrm = useMemo(() => relaciones(partyId, d.fuentes, d.duplicados, d.nombres), [partyId, d.fuentes, d.duplicados, d.nombres])
  const correos = useMemo(() => correosDe(d.fuentes), [d.fuentes])
  const [borrador, setBorrador] = useState<Borrador | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const total = filas.length + delCrm.length

  const refrescar = () => Promise.all([qc.invalidateQueries({ queryKey: ['crm', cuenta, 'relaciones'] }), qc.invalidateQueries({ queryKey: ['crm', cuenta, 'bandeja'] })])
  const hacer = async (clave: string, fn: () => Promise<unknown>, ok: string, mal: string, deshacer?: () => Promise<string | void>) => {
    setOcupado(clave); setError(null)
    try { await fn(); await refrescar(); avisar(ok, deshacer ? { deshacer: async () => { const t = await deshacer(); await refrescar(); return t } } : undefined); return true }
    catch (e) { const t = `${mal}: ${(e as Error).message}`; setError(t); avisar(t, { mal: true }); return false }
    finally { setOcupado(null) }
  }

  const guardar = async () => {
    if (!borrador) return
    const pct = borrador.porcentaje.trim() ? Number(borrador.porcentaje.replace(',', '.')) : null
    const nombre = borrador.conParty ? null : borrador.conNombre.trim()
    const papel = PAPELES.find((p) => p.id === borrador.papel)!.etiqueta.toLowerCase()
    const quien = borrador.conParty ? 'la ficha elegida' : `«${nombre}»`
    const hecho = await hacer('form', () => guardarRelacion(cuenta, {
      id: borrador.id, party: partyId, conParty: borrador.conParty, conNombre: nombre, papel: borrador.papel,
      porcentaje: llevaPorcentaje(borrador.papel) ? pct : null, detalle: borrador.detalle.trim() || null,
    }), `Guardada: ${quien} como ${papel}${pct && llevaPorcentaje(borrador.papel) ? ` (${pct} %)` : ''}.`, 'No se ha guardado la relación')
    if (hecho) setBorrador(null)
  }
  const editar = (f: FilaPersona) => setBorrador({
    id: f.id, conParty: f.otraFicha, conNombre: f.otraFicha ? '' : f.nombre, papel: f.papelId,
    porcentaje: f.porcentaje ? String(f.porcentaje).replace('.', ',') : '', detalle: f.detalle ?? '',
  })
  const decidir = (f: FilaPersona, confirmar: boolean) => hacer(f.id, () => decidirRelacion(cuenta, f.id, confirmar), fraseDecision(f, confirmar), confirmar ? 'No se ha confirmado' : 'No se ha descartado')
  // Quitar una apuntada a mano se deshace volviendo a apuntarla igual. Una de Bitrix24 o del motor queda descartada y no vuelve.
  const quitar = (f: FilaPersona) => {
    const aMano = f.origen === 'a_mano'
    return hacer(f.id, () => quitarRelacion(cuenta, f.id),
      `Quitada la relación con ${f.nombre}.${aMano ? '' : ' Sumied no la volverá a proponer.'}`, 'No se ha quitado',
      aMano ? async () => {
        await guardarRelacion(cuenta, { id: null, party: f.desdeLaOtra ? (f.otraFicha as string) : partyId, conParty: f.desdeLaOtra ? partyId : f.otraFicha, conNombre: f.otraFicha ? null : f.nombre, papel: f.papelId, porcentaje: f.porcentaje, detalle: f.detalle })
        return `Recuperada la relación con ${f.nombre}.`
      } : undefined)
  }

  const abrir = () => { setBorrador(VACIO); setError(null) }
  const propuestas = filas.filter((f) => f.propuesta)
  const confirmadas = filas.filter((f) => !f.propuesta)

  return (
    <div className="pe-seccion">
      <Tarjeta titulo="Relaciones" sub={resumenPersonas(confirmadas.length, propuestas.length, delCrm.length)} sinCuerpo={total > 0 || !!borrador}
        derecha={<button type="button" className="eq-boton eq-boton-chico" onClick={abrir} aria-label="Relacionar con otra persona o empresa"><Plus size={13} aria-hidden /> Relacionar</button>}>
        {borrador && (
          <div className="pe-form">
            <FormRelacion cuenta={cuenta} partyId={partyId} b={borrador} cambiar={setBorrador} ocupado={ocupado === 'form'} guardar={() => void guardar()} cancelar={() => setBorrador(null)} />
          </div>
        )}
        {q.isLoading ? <div className="fc-tarjeta-cuerpo"><Esqueleto filas={3} etiqueta="Cargando personas y empresas…" /></div>
          : q.isError ? <div className="fc-error" role="alert"><span>{(q.error as Error).message}</span><button type="button" className="eq-boton eq-boton-chico" onClick={() => void q.refetch()}>Reintentar</button></div>
          : total === 0 ? (!borrador && <div className="fc-tarjeta-cuerpo"><VacioConAccion texto="Sin personas relacionadas." accion={{ etiqueta: '＋ Relacionar', onClick: abrir }} /></div>)
          : (
            <ul className="pe-lista" aria-label="Personas y empresas">
              {propuestas.map((f) => <Fila key={f.id} f={f} ocupado={ocupado} decidir={decidir} editar={editar} quitar={quitar} />)}
              {confirmadas.map((f) => <Fila key={f.id} f={f} ocupado={ocupado} decidir={decidir} editar={editar} quitar={quitar} />)}
              {delCrm.map((r) => (
                <li key={r.clave} className="pe-fila">
                  <Cara id={r.clave} nombre={r.nombre} />
                  <div className="pe-texto">
                    <div className="pe-nombre">{r.otraFicha ? <Link className="pe-enlace" to={rutaFichaCliente(r.otraFicha)}>{r.nombre}</Link> : <b>{r.nombre}</b>}</div>
                    <div className="pe-relacion">{r.detalle}</div>
                  </div>
                  <div className="pe-lado"><Chip tono={r.tono}>{r.papel}</Chip>
                    {r.url && <a href={r.url} target="_blank" rel="noreferrer noopener" className="pe-icono" aria-label={`Ver ${r.nombre} en Bitrix24`}><ExternalLink size={13} aria-hidden /></a>}</div>
                </li>
              ))}
            </ul>
          )}
        {correos.length > 0 && (
          <details className="pe-correos">
            <summary><span aria-hidden>@</span> {correos.length} {correos.length === 1 ? 'correo' : 'correos'} <span className="pe-tenue">· para qué sirve cada uno</span></summary>
            <ul>{correos.map((c) => <li key={c.correo}><span>{c.correo}</span><span className="pe-tenue">{c.paraQue}</span></li>)}</ul>
          </details>
        )}
      </Tarjeta>
      {error && <p className="eq-error" role="alert">{error}</p>}
      {delCrm.some((r) => r.otraFicha) && <p className="pe-nota">Unir los duplicados o convertirlos en relación: en la <Link to={rutaConta('crm/clientes/duplicados')}>bandeja de duplicados</Link>.</p>}
    </div>
  )
}

function Cara({ id, nombre }: { id: string; nombre: string }) {
  return <span className={`eq-cara eq-cara-${colorDe(id)} pe-cara`} aria-hidden>{iniciales(nombre)}</span>
}

function Fila({ f, ocupado, decidir, editar, quitar }: {
  f: FilaPersona; ocupado: string | null
  decidir: (f: FilaPersona, confirmar: boolean) => Promise<boolean>; editar: (f: FilaPersona) => void; quitar: (f: FilaPersona) => Promise<boolean>
}) {
  const quieto = ocupado !== null
  return (
    <li className={`pe-fila${f.propuesta ? ' pe-propuesta' : ''}`}>
      <Cara id={f.otraFicha ?? f.id} nombre={f.nombre} />
      <div className="pe-texto">
        <div className="pe-nombre">{f.otraFicha ? <Link className="pe-enlace" to={rutaFichaCliente(f.otraFicha)}>{f.nombre}</Link> : <b>{f.nombre}</b>}
          {f.propuesta && <Chip tono="ambar">{f.quienPropone}</Chip>}</div>
        <div className="pe-relacion">{f.relacion}{f.detalle ? ` · ${f.detalle}` : ''}</div>
        {f.contexto && <div className={`pe-contexto${f.tonoContexto === 'aviso' ? ' pe-contexto-aviso' : ''}`}>{f.contexto}</div>}
      </div>
      {f.propuesta ? (
        <div className="pe-lado">
          <button type="button" className="eq-boton eq-boton-chico eq-boton-principal" disabled={quieto} onClick={() => void decidir(f, true)} aria-label={`Confirmar la relación con ${f.nombre}`}><Check size={12} aria-hidden /> {ocupado === f.id ? 'Guardando…' : 'Confirmar'}</button>
          <button type="button" className="eq-boton eq-boton-chico" disabled={quieto} onClick={() => void decidir(f, false)} aria-label={`Descartar la relación con ${f.nombre}`}><X size={12} aria-hidden /> Descartar</button>
        </div>
      ) : (
        <div className="pe-lado pe-acciones">
          {!f.desdeLaOtra && <button type="button" className="pe-icono" disabled={quieto} onClick={() => editar(f)} aria-label={`Cambiar la relación con ${f.nombre}`}><Pencil size={13} aria-hidden /></button>}
          <button type="button" className="pe-icono" disabled={quieto} onClick={() => void quitar(f)} aria-label={`Quitar la relación con ${f.nombre}`}><Trash2 size={13} aria-hidden /></button>
        </div>
      )}
    </li>
  )
}

