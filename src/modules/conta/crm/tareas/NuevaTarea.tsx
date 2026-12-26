// src/modules/conta/crm/tareas/NuevaTarea.tsx
//
// TAR3 · «Nueva tarea»: qué hay que hacer, de qué cliente, quién la lleva y para cuándo, con un clic cada cosa. Intro la
// crea. También desde una plantilla del despacho (con su lista y sus subtareas). Si algo falla, se dice aquí mismo y lo
// escrito no se pierde (regla 8).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import * as canal from '@/modules/conta/crm/canal'
import { conMotivoSiSuspendido } from '@/modules/conta/crm/suspension/pedirMotivo'
import * as api from '@/modules/conta/crm/tareas/api'
import { nacenEnLosDos } from '@/modules/conta/crm/tareas/apiEspejo'
import { ElegirRecordatorio, ElegirRepetir } from '@/modules/conta/crm/tareas/Vuelve'
import { diaCorto, fechaDeFila, opcionesDeFecha, textoRepetir, venceElDia, type Repetir } from '@/modules/conta/crm/tareas/modelo'

export default function NuevaTarea({ cuenta, yo, personas, esAdmin, cerrar, alCrear }: {
  cuenta: string; yo: string | null; personas: canal.Persona[]; esAdmin: boolean; cerrar: () => void
  /** Ya creada: la frase para el aviso y, si viene de una plantilla, su id para abrirla. */
  alCrear: (texto: string, abrir?: string) => void
}) {
  const [titulo, setTitulo] = useState('')
  const [busca, setBusca] = useState('')
  const [ficha, setFicha] = useState<canal.FichaCorta | null>(null)
  const [para, setPara] = useState(yo ?? '')
  const [vence, setVence] = useState<string | null>(null)
  const [repetir, setRepetir] = useState<Repetir | null>(null)
  const [recordar, setRecordar] = useState<string | null>(null)
  const [soloSumied, setSoloSumied] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const plantillasQ = useQuery({ queryKey: ['crm', 'tareas', 'plantillas', cuenta], queryFn: () => api.leerPlantillas(cuenta), staleTime: 300_000 })
  const plantillas = plantillasQ.data ?? []
  // BTAR · Si no se puede mirar, no sale la casilla: la tarea se crea igual, y en su ficha se puede marcar.
  const dosSitios = useQuery({ queryKey: ['crm', 'tareas', 'los-dos-sitios', cuenta], queryFn: () => nacenEnLosDos(cuenta), staleTime: 300_000 }).data === true
  const marca = dosSitios && soloSumied ? { solo_sumied: true } : {}
  const fichasQ = useQuery({ queryKey: ['crm', cuenta, 'nueva-tarea-ficha', busca.trim()], queryFn: () => canal.buscarFichas(cuenta, busca), enabled: !ficha && busca.trim().length >= 2 })
  const fechas = opcionesDeFecha()
  const elegida = vence ? diaCorto(vence) : null
  const esDeLista = fechas.some((f) => (f.dia ? elegida === diaCorto(venceElDia(null, f.dia)) : !vence))

  const hacer = async (f: () => Promise<void>) => {
    setOcupado(true); setError(null)
    try { await f() } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  const crear = () => {
    const t = titulo.trim()
    if (!t || ocupado) return
    void hacer(async () => {
      await api.crearTarea(cuenta, { titulo: t, responsable_id: para || undefined, vence_at: vence ?? undefined, registro_id: ficha?.id, repetir: repetir ?? undefined, recordatorio_at: recordar ?? undefined, ...marca })
      const quien = !para ? 'sin responsable' : para === yo ? 'para ti' : `para ${personas.find((p) => p.user_id === para)?.nombre ?? 'esa persona'} (avisada)`
      alCrear(`Tarea creada ${quien}: «${t}»${vence ? `, ${fechaDeFila(vence).toLowerCase()}` : ''}${repetir ? `, ${textoRepetir(repetir).toLowerCase()}` : ''}.`)
    })
  }

  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !titulo.trim()) cerrar() }}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn" role="dialog" aria-modal="true" aria-label="Crear una tarea" onSubmit={(e) => { e.preventDefault(); crear() }}>
        <header><h2>Nueva tarea</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin crear" onClick={cerrar}><X size={16} /></button></header>
        <input autoFocus className="tn-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="¿Qué hay que hacer?" aria-label="Nueva tarea" autoComplete="off" />

        <div className="tn-campo">
          <span>Cliente</span>
          {ficha ? (
            <span className="tn-ficha">{ficha.titulo}<button type="button" className="tar-icono" aria-label="Quitar el cliente" onClick={() => { setFicha(null); setBusca('') }}><X size={13} /></button></span>
          ) : (
            <div>
              <input className="tar-input" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nombre (opcional)" aria-label="Cliente" autoComplete="off"
                onKeyDown={(e) => { if (e.key === 'Enter' && busca.trim()) { e.preventDefault(); if (fichasQ.data?.length) setFicha(fichasQ.data[0]) } }} />
              {busca.trim().length >= 2 && (
                <div className="tar-resultados">
                  {(fichasQ.data ?? []).map((f) => <button key={f.id} type="button" onClick={() => setFicha(f)}>{f.titulo}</button>)}
                  {fichasQ.isSuccess && !fichasQ.data.length && <span className="tar-gris">Ningún cliente con ese nombre.</span>}
                  {fichasQ.isError && <span className="tar-error">{(fichasQ.error as Error).message}</span>}
                </div>
              )}
            </div>
          )}
        </div>

        <label className="tn-campo"><span>¿Quién la lleva?</span>
          <select className="tar-select" value={para} onChange={(e) => setPara(e.target.value)} aria-label="Para quién">
            {yo && <option value={yo}>Yo</option>}
            {personas.filter((p) => p.user_id !== yo).map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
            <option value="">Nadie todavía</option>
          </select>
        </label>

        <div className="tn-campo"><span>¿Para cuándo?</span>
          <div className="tn-fechas" role="group" aria-label="Para cuándo">
            {fechas.map((f) => (
              <button key={f.nombre} type="button" className="tl-filtro" aria-pressed={f.dia ? elegida === diaCorto(venceElDia(null, f.dia)) : !vence}
                onClick={() => setVence(f.dia ? venceElDia(null, f.dia) : null)}>{f.nombre}</button>
            ))}
            <label className="tl-filtro tn-otro" data-puesto={!esDeLista}>{esDeLista ? 'Otro día' : elegida}
              <input type="date" aria-label="Otro día" onChange={(e) => { if (/^20\d\d-/.test(e.target.value)) setVence(venceElDia(null, e.target.value)) }} />
            </label>
          </div>
        </div>

        <div className="tn-dos">
          <label className="tn-campo"><span>Se repite</span><ElegirRepetir valor={repetir} alElegir={setRepetir} /></label>
          <label className="tn-campo"><span>Recordármelo a mí</span><ElegirRecordatorio valor={recordar} vence={vence} alElegir={setRecordar} /></label>
        </div>

        {dosSitios && (
          <label className="tar-gris" style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
            <input type="checkbox" checked={soloSumied} onChange={(e) => setSoloSumied(e.target.checked)} data-prueba="tarea-solo-sumied" />
            {soloSumied ? 'Solo en Sumied: no se crea en Bitrix24' : 'Solo en Sumied (si no, nace también en Bitrix24)'}
          </label>
        )}

        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer>
          <div className="tn-plantillas">
            {plantillas.length > 0 && (
              <select className="tar-select" value="" aria-label="Desde una plantilla" disabled={ocupado}
                onChange={(e) => {
                  const pl = plantillas.find((x) => x.id === e.target.value)
                  if (!pl) return
                  void hacer(async () => {
                    const id = await conMotivoSiSuspendido({ cuenta, que: 'tarea', registro: ficha?.id, detalle: `«${pl.nombre}»` }, () => api.crearDesdePlantilla(pl.id, {
                      responsable_id: para || undefined, ...(titulo.trim() ? { titulo: titulo.trim() } : {}), ...(ficha ? { registro_id: ficha.id } : {}), ...(vence ? { vence_at: vence } : {}),
                      ...(repetir ? { repetir } : {}), ...(recordar ? { recordatorio_at: recordar } : {}), ...marca,
                    }))
                    alCrear(`Creada desde «${pl.nombre}», con su lista y sus subtareas.`, id)
                  })
                }}>
                <option value="">Desde una plantilla…</option>
                {/* CRMP1 · Con las de serie pueden ser más de cien: por áreas (su primera etiqueta), y las que no la tienen, delante. */}
                {['', ...new Set(plantillas.map((p) => p.etiquetas?.[0] ?? '').filter(Boolean))].map((a) => {
                  const suyas = plantillas.filter((p) => (p.etiquetas?.[0] ?? '') === a).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)
                  return a ? <optgroup key={a} label={a}>{suyas}</optgroup> : suyas
                })}
              </select>
            )}
            {(plantillas.length > 0 || esAdmin) && <Link className="tar-enlace" to={rutaConta(plantillas.length ? 'crm/plantillas' : 'crm/plantillas?vista=serie')}>{plantillas.length ? 'Gestionar plantillas' : 'Añadir plantillas de asesoría'}</Link>}
          </div>
          <button type="submit" className="tar-boton principal" disabled={!titulo.trim() || ocupado}>{ocupado ? 'Creando…' : 'Crear tarea'}</button>
        </footer>
      </form>
    </div>
  )
}
