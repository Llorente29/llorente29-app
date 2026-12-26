// src/modules/conta/crm/plantillas/PlantillasPage.tsx
//
// T1 · «CRM › Ajustes › Plantillas» (/conta/crm/plantillas), pestaña Tareas. Diseño aprobado: docs/conta/crm/plantillas_diseno.md
// §6.2 y maqueta plantillas_maqueta.html. Lista, crea, edita y archiva las plantillas de `conta_crm_tarea_plantilla` como están
// hoy (sin base nueva). Regla 7: se ven todas, de más a menos usadas (las archivadas, en su bloque). Regla 8: guardar y archivar
// dicen en pantalla lo que han hecho. Regla 9: todo con la cuenta.
// T1b · Píldoras, columnas Se lanza / Versión / En curso / Tocada y el editor en un panel.
// CRMP1 (Julio, 26/12) · Cuatro pestañas con lo que hay de verdad: De tareas, De serie (el catálogo), Respuestas (las de «/») y Documentos,
// que se escriben en Embudos. Fuera el menú propio y lo que decía «llegará con…».
// TRR1 · Y «Se repite»: el trabajo de cada mes y de cada trimestre, cliente a cliente (trabajo/).
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, CalendarDays, Check, ClipboardList, ExternalLink, Info, Lock, Plus, RotateCcw, Search, Send, Star, Trash2, Wallet, X } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Cabecera, Chip, MarcoCrm, Vacio } from '@/modules/conta/crm/piel/Piel'
import * as api from '@/modules/conta/crm/plantillas/api'
import { CATALOGO, type DeSerie as Una } from '@/modules/conta/crm/plantillas/catalogo'
import DeSerie from '@/modules/conta/crm/plantillas/DeSerie'
import PublicarDialogo from '@/modules/conta/crm/plantillas/PublicarDialogo'
import Respuestas from '@/modules/conta/crm/plantillas/Respuestas'
import SeRepite from '@/modules/conta/crm/plantillas/trabajo/SeRepite'
import {
  ATAJOS_PLAZO, PRIORIDADES, VISTAS, areasDe, borradorDe, borradorVacio, fraseAnadidas, fraseArchivada, fraseDePlazo, fraseDeUso, fraseGuardada,
  fraseRestaurada, fraseTocada, ordenarPorUso, pasosDe, seLanza, validar, vistaDe,
  type BorradorPlantilla, type CampoError, type PlantillaConUso, type VistaId,
} from '@/modules/conta/crm/plantillas/modelo'
import './plantillas.css'

type Abierta = { id: string | null; borrador: BorradorPlantilla }
type Aviso = { tono: 'ok' | 'mal'; texto: string }
class CampoMal extends Error {
  campo: CampoError
  constructor(campo: CampoError, texto: string) { super(texto); this.campo = campo }
}

const rutaVista = (id: VistaId) => rutaConta(id === 'biblioteca' ? 'crm/plantillas' : `crm/plantillas?vista=${id}`)

export default function PlantillasPage() {
  const { accountId: cuenta, esAdmin, userName } = useCuentaConta()
  const qc = useQueryClient()
  const [params] = useSearchParams()
  const vista = vistaDe(params.get('vista'))
  const q = useQuery({ queryKey: ['crm', cuenta, 'plantillas-tarea'], enabled: !!cuenta, queryFn: () => api.leerBiblioteca(cuenta!) })
  const [texto, setTexto] = useState('')
  const [area, setArea] = useState('')
  const [abierta, setAbierta] = useState<Abierta | null>(null)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [error, setError] = useState<{ campo: CampoError; texto: string } | null>(null)
  const [publicando, setPublicando] = useState(false)

  const todas = useMemo(() => q.data?.plantillas ?? [], [q.data])
  const vivas = useMemo(() => ordenarPorUso(todas.filter((p) => !p.archivado_at)), [todas])
  const archivadas = useMemo(() => todas.filter((p) => p.archivado_at), [todas])
  const filtra = (ps: PlantillaConUso[]) => {
    const t = texto.trim().toLowerCase()
    return ps.filter((p) => (!area || p.etiquetas?.[0] === area) && (!t || `${p.nombre} ${p.titulo} ${p.etiquetas.join(' ')}`.toLowerCase().includes(t)))
  }
  const verVivas = filtra(vivas); const verArchivadas = filtra(archivadas)
  const areas = areasDe(vivas)
  const enCurso = vivas.reduce((n, p) => n + p.enCurso, 0), vencidas = vivas.reduce((n, p) => n + p.vencidas, 0), plazos = q.data?.plazos

  const refrescar = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['crm', cuenta, 'plantillas-tarea'] }), qc.invalidateQueries({ queryKey: ['crm', 'tareas', 'plantillas'] }),
  ])
  const guardar = useMutation({
    mutationFn: async (a: Abierta) => {
      const v = validar(a.borrador)
      if (!v.ok) throw new CampoMal(v.campo, v.falta)
      if (a.id) await api.guardarPlantilla(cuenta!, a.id, v.fila); else await api.crearPlantilla(cuenta!, v.fila)
      return fraseGuardada(!a.id, v.fila.nombre, pasosDe(v.fila))
    },
    onSuccess: async (frase) => { await refrescar(); setAbierta(null); setError(null); setAviso({ tono: 'ok', texto: frase }) },
    onError: (e: Error) => setError(e instanceof CampoMal ? { campo: e.campo, texto: e.message } : { campo: /nombre/.test(e.message) ? 'nombre' : 'general', texto: e.message }),
  })
  const archivar = useMutation({
    mutationFn: async ({ p, archivar }: { p: PlantillaConUso; archivar: boolean }) => {
      await api.archivarPlantilla(cuenta!, p.id, archivar)
      return archivar ? fraseArchivada(p.nombre, p.uso) : fraseRestaurada(p.nombre)
    },
    onSuccess: async (frase) => { await refrescar(); setAbierta(null); setError(null); setAviso({ tono: 'ok', texto: frase }) },
    onError: (e: Error) => { setAviso({ tono: 'mal', texto: e.message }); setError({ campo: 'general', texto: e.message }) },
  })
  const nueva = () => { setError(null); setAbierta({ id: null, borrador: borradorVacio() }) }
  const abrir = (p: PlantillaConUso) => { setError(null); setAbierta({ id: p.id, borrador: borradorDe(p) }) }
  const abiertaP = abierta?.id ? todas.find((p) => p.id === abierta.id) ?? null : null
  const anadir = useMutation({
    mutationFn: async ({ cuales, de }: { cuales: readonly Una[]; de?: string }) => {
      const n = await api.anadirDeSerie(cuenta!, cuales)
      return n === 1 ? `Añadida «${cuales[0].nombre}». Sale en Tareas, al crear una «Desde una plantilla».` : fraseAnadidas(n, de)
    },
    onSuccess: async (frase) => { await refrescar(); setAviso({ tono: 'ok', texto: frase }) },
    onError: (e: Error) => setAviso({ tono: 'mal', texto: e.message }),
  })

  const cifra: Partial<Record<VistaId, number>> = { ...(q.data && { biblioteca: vivas.length }), serie: CATALOGO.length }
  return (
    <MarcoCrm actual="plantillas">
      <Cabecera titulo="Plantillas" sub={vista.sub}
        derecha={vista.id === 'biblioteca' && esAdmin && <button type="button" className="pt-btn pt-btn-prim" onClick={nueva}><Plus size={14} aria-hidden /> Nueva plantilla</button>} />
      <div className="crm-cuerpo">
        <nav className="pt-pestanas pt-vistas" aria-label="Qué plantillas">
          {VISTAS.map((v) => <Link key={v.id} className="pt-pestana" aria-current={v.id === vista.id ? 'page' : undefined} onClick={() => setAviso(null)} to={rutaVista(v.id)}>{v.et}{cifra[v.id] != null && <> <span className="pt-n">{cifra[v.id]}</span></>}</Link>)}
          <Link className="pt-pestana" to={rutaConta('crm/embudos?plantillas=lista')}>Documentos <ExternalLink size={12} aria-hidden /></Link>
        </nav>
        {aviso && (
          <div className="pt-aviso" data-tono={aviso.tono} role={aviso.tono === 'mal' ? 'alert' : 'status'}><span>{aviso.texto}</span>
            <button type="button" aria-label="Cerrar el aviso" onClick={() => setAviso(null)}><X size={14} aria-hidden /></button>
          </div>
        )}
        {vista.id === 'respuestas' ? cuenta && <Respuestas cuenta={cuenta} puede={esAdmin} yo={userName} avisar={setAviso} />
          : vista.id === 'repite' ? cuenta && <SeRepite cuenta={cuenta} puede={esAdmin} />
          : vista.id === 'serie' ? (q.isError ? <p className="pt-nota pt-mal" role="alert">{(q.error as Error).message}</p> : !q.data ? <p className="pt-nota" role="status">Cargando las plantillas…</p>
            : <DeSerie tiene={todas} puede={esAdmin} ocupado={anadir.isPending} anadir={(cuales, de) => anadir.mutate({ cuales, de })} />)
          : <>
        <section className="pt-bloque" aria-label="Biblioteca de plantillas">
          <div className="pt-bloque-cab">
            <span className="pt-nota">{!q.data ? 'Cargando…' : [enCurso === 1 ? '1 tarea en curso' : `${enCurso.toLocaleString('es-ES')} tareas en curso`, vencidas > 0 && `${vencidas.toLocaleString('es-ES')} pasadas de fecha`,
              !!plazos?.hechas && `${plazos.bien.toLocaleString('es-ES')} de ${plazos.hechas.toLocaleString('es-ES')} hechas a tiempo en 90 días`].filter(Boolean).join(' · ')}</span>
            <div className="pt-cab-der">
              {areas.length > 1 && <select className="pt-area" aria-label="Área" value={area} onChange={(e) => setArea(e.target.value)}><option value="">Todas las áreas</option>{areas.map((a) => <option key={a.area} value={a.area}>{a.area} ({a.n})</option>)}</select>}
              <label className="pt-buscar"><Search size={14} aria-hidden /><input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar una plantilla" aria-label="Buscar una plantilla" /></label>
            </div>
          </div>
          {q.isLoading ? <p className="pt-nota" role="status">Cargando las plantillas…</p>
            : q.isError ? <p className="pt-nota pt-mal" role="alert">{(q.error as Error).message}</p>
            : !vivas.length ? (
              <Vacio icono={ClipboardList} titulo="Aún no hay plantillas de tareas">
                {esAdmin ? <>Añade las habituales de una asesoría o crea la tuya. <Link className="pt-btn" to={rutaVista('serie')}><Star size={13} aria-hidden /> Ver las de serie</Link></> : 'Pide a un administrador o encargado que cree la primera.'}
              </Vacio>
            ) : !verVivas.length ? <Vacio icono={Search} titulo="Ninguna plantilla coincide">Prueba con otra palabra.</Vacio> : (
              <div className="pt-desplazar"><table className="pt-lista">
                <thead><tr><th>Plantilla</th><th>Se lanza</th><th>Versión</th><th className="pt-num">En curso</th><th>Tocada</th></tr></thead>
                <tbody>{verVivas.map((p) => <Fila key={p.id} p={p} abrir={abrir} />)}</tbody>
              </table></div>
            )}
        </section>
        {verArchivadas.length > 0 && (
          <section className="pt-bloque" aria-label="Plantillas archivadas">
            <div className="pt-bloque-cab"><h2>Archivadas <span className="pt-n">{verArchivadas.length}</span></h2><span className="pt-nota">No salen en «Desde una plantilla»</span></div>
            <ul className="pt-arch">{verArchivadas.map((p) => (
              <li key={p.id}><span>{p.nombre}</span><span className="pt-nota">{fraseDeUso(p.uso)}</span>
                {esAdmin && <button type="button" className="pt-btn" disabled={archivar.isPending} onClick={() => archivar.mutate({ p, archivar: false })}><RotateCcw size={13} aria-hidden /> Restaurar</button>}
              </li>))}</ul>
          </section>
        )}
        {!esAdmin && <p className="pt-nota"><Lock size={12} aria-hidden /> Solo administradores y encargados cambian las plantillas; tú puedes verlas.</p>}
        </>}
      </div>
      {abierta && (
        <Editor abierta={abierta} p={abiertaP} puede={esAdmin} error={error} ocupado={guardar.isPending || archivar.isPending}
          cambiar={(borrador) => {
            setAbierta({ ...abierta, borrador })
            // Un error desaparece en cuanto su campo se corrige (el de la base, al tocar cualquier cosa).
            if (error) { const v = validar(borrador); if (error.campo === 'general' || v.ok || v.campo !== error.campo) setError(null) }
          }} cerrar={() => { setAbierta(null); setError(null) }}
          guardar={() => guardar.mutate(abierta)} archivar={() => abiertaP && archivar.mutate({ p: abiertaP, archivar: true })}
          publicar={() => setPublicando(true)} />
      )}
      {abierta && abiertaP && publicando && (
        <PublicarDialogo cuenta={cuenta!} p={abiertaP} sucio={JSON.stringify(abierta.borrador) !== JSON.stringify(borradorDe(abiertaP))}
          cerrar={() => setPublicando(false)} alCambiar={refrescar} />
      )}
    </MarcoCrm>
  )
}

function Fila({ p, abrir }: { p: PlantillaConUso; abrir: (p: PlantillaConUso) => void }) {
  const pasos = pasosDe(p)
  const lleva = [pasos === 0 ? 'Solo la tarea' : pasos === 1 ? '1 paso' : `${pasos} pasos`, fraseDePlazo(p.dias_vence), fraseDeUso(p.uso)]
  return (
    <tr className="pt-fila" onClick={() => abrir(p)}>
      <td>
        <button type="button" className="pt-nombre" onClick={(e) => { e.stopPropagation(); abrir(p) }} aria-label={`Abrir la plantilla ${p.nombre}`}>
          <span className="crm-ico crm-c-gris" aria-hidden><Check size={12} strokeWidth={2.6} /></span>{p.nombre}
        </button>
        {p.pide_aprobacion && <> <Chip tono="ambar">Pide aprobación</Chip></>}
        <div className="pt-lleva">{lleva.join(' · ')}</div>
      </td>
      <td className="pt-chips">{seLanza(p).map((c) => <Chip key={c.texto} tono={c.tono} titulo={c.titulo} icono={c.texto === 'La usa Cobranza' ? Wallet : undefined}>{c.texto}</Chip>)}</td>
      <td className="pt-apoyo">{p.version_actual ? `v${p.version_actual}` : '—'}</td>
      <td className="pt-num">{p.enCurso.toLocaleString('es-ES')}</td>
      <td className="pt-apoyo">{fraseTocada(p.creado_at)}</td>
    </tr>
  )
}

/** El editor de una tarea, con la piel del panel derecho del «Editor de proceso» de la maqueta: Título, Quién, Cuándo vence, Lista de verificación y Si se pasa de fecha. */
function Editor({ abierta, p, puede, error, ocupado, cambiar, cerrar, guardar, archivar, publicar }: {
  abierta: Abierta; p: PlantillaConUso | null; puede: boolean; error: { campo: CampoError; texto: string } | null; ocupado: boolean
  cambiar: (b: BorradorPlantilla) => void; cerrar: () => void; guardar: () => void; archivar: () => void; publicar: () => void
}) {
  const b = abierta.borrador
  const set = <K extends keyof BorradorPlantilla>(k: K, v: BorradorPlantilla[K]) => cambiar({ ...b, [k]: v })
  const mal = (c: CampoError) => error?.campo === c ? <p className="pt-nota pt-mal pt-campo-error" role="alert">{error.texto}</p> : null
  const [confirma, setConfirma] = useState(false)
  const nuevaFrase = !abierta.id
  const dias = b.diasVence.trim()
  return (
    <div className="pt-fondo" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar() }}>
      <aside className="pt-panel" role="dialog" aria-modal="true" aria-label="Plantilla">
        <header className="pt-panel-cab">
          <div><h2>{nuevaFrase ? 'Nueva plantilla' : b.nombre || 'Plantilla'} <Chip tono="gris">Tarea</Chip></h2>
            <p className="pt-nota">{nuevaFrase ? 'Se podrá elegir en «Desde una plantilla» al crear una tarea.' : `${fraseDeUso(p?.uso ?? 0)}${p?.laUsaCobranza ? ' · La usa Cobranza' : ''} · ${p?.version_actual ? `v${p.version_actual} publicada` : 'Sin publicar'}`}</p></div>
          <button type="button" className="pt-cerrar" aria-label="Cerrar" onClick={cerrar}><X size={16} aria-hidden /></button>
        </header>
        <div className="pt-panel-cuerpo">
          {!puede && <p className="pt-nota"><Lock size={12} aria-hidden /> Solo la puedes ver: la cambian administradores y encargados.</p>}
          <fieldset disabled={!puede || ocupado} className="pt-campos">
            <label className="pt-campo"><span>Nombre de la plantilla</span><input value={b.nombre} maxLength={120} onChange={(e) => set('nombre', e.target.value)} aria-label="Nombre de la plantilla" placeholder="Alta de autónomo" /></label>
            {mal('nombre')}
            <label className="pt-campo"><span>Título de la tarea</span><input value={b.titulo} maxLength={200} onChange={(e) => set('titulo', e.target.value)} aria-label="Título de la tarea" placeholder="Dar de alta al cliente" /></label>
            {mal('titulo')}
            <label className="pt-campo"><span>Detalle</span><textarea rows={3} value={b.detalle} onChange={(e) => set('detalle', e.target.value)} aria-label="Detalle" /></label>

            <div className="pt-campo"><span>Quién</span>
              <div className="pt-regla"><Info size={14} aria-hidden /><span>La plantilla no fija responsable: lo elige quien crea la tarea en «Nueva tarea».</span></div></div>

            <div className="pt-campo"><span>Cuándo vence</span>
              <div className="pt-segmentos" role="group" aria-label="Atajos de plazo">
                {ATAJOS_PLAZO.map((a) => <button key={a.v} type="button" className="pt-seg" aria-pressed={dias === a.v} onClick={() => set('diasVence', a.v)}>{a.et}</button>)}
              </div>
              <div className="pt-regla"><CalendarDays size={14} aria-hidden />
                <span>Vence a los</span>
                <input className="pt-corto" inputMode="numeric" value={b.diasVence} onChange={(e) => set('diasVence', e.target.value)} aria-label="Días para vencer" placeholder="Sin plazo" />
                <span>días de crearse la tarea · <b>{fraseDePlazo(/^\d+$/.test(dias) ? Number(dias) : null)}</b></span></div>
            </div>
            {mal('dias')}

            <div className="pt-rejilla pt-rejilla-2">
              <label className="pt-campo"><span>Prioridad</span>
                <select value={b.prioridad} onChange={(e) => set('prioridad', Number(e.target.value))} aria-label="Prioridad">{PRIORIDADES.map((x) => <option key={x.v} value={x.v}>{x.et}</option>)}</select></label>
              <label className="pt-campo"><span>Tiempo estimado (min)</span><input inputMode="numeric" value={b.estimadoMin} onChange={(e) => set('estimadoMin', e.target.value)} aria-label="Tiempo estimado en minutos" placeholder="—" /></label>
            </div>
            {mal('estimado')}
            <label className="pt-campo"><span>Etiquetas (separadas por comas)</span><input value={b.etiquetas} onChange={(e) => set('etiquetas', e.target.value)} aria-label="Etiquetas" /></label>
            <label className="pt-check"><input type="checkbox" checked={b.pideAprobacion} onChange={(e) => set('pideAprobacion', e.target.checked)} /> Pide aprobación al cerrarla</label>

            <div className="pt-campo"><div className="pt-sub"><span>Lista de verificación</span>
              <button type="button" className="pt-btn" onClick={() => set('listas', [...b.listas, { nombre: '', puntos: [''] }])}><Plus size={13} aria-hidden /> Añadir lista</button></div></div>
            {mal('listas')}
            {b.listas.map((l, i) => (
              <div className="pt-caja" key={i}>
                <div className="pt-fila-h"><input value={l.nombre} aria-label={`Nombre de la lista ${i + 1}`} placeholder="Nombre de la lista" onChange={(e) => set('listas', b.listas.map((x, j) => j === i ? { ...x, nombre: e.target.value } : x))} />
                  <button type="button" className="pt-quitar" aria-label={`Quitar la lista ${i + 1}`} onClick={() => set('listas', b.listas.filter((_, j) => j !== i))}><Trash2 size={14} aria-hidden /></button></div>
                {l.puntos.map((pt, k) => (
                  <div className="pt-fila-h" key={k}><input value={pt} aria-label={`Punto ${k + 1} de la lista ${i + 1}`} placeholder="Qué hay que comprobar"
                    onChange={(e) => set('listas', b.listas.map((x, j) => j === i ? { ...x, puntos: x.puntos.map((y, m) => m === k ? e.target.value : y) } : x))} />
                    <button type="button" className="pt-quitar" aria-label={`Quitar el punto ${k + 1} de la lista ${i + 1}`} onClick={() => set('listas', b.listas.map((x, j) => j === i ? { ...x, puntos: x.puntos.filter((_, m) => m !== k) } : x))}><X size={14} aria-hidden /></button></div>
                ))}
                <button type="button" className="pt-btn" onClick={() => set('listas', b.listas.map((x, j) => j === i ? { ...x, puntos: [...x.puntos, ''] } : x))}><Plus size={13} aria-hidden /> Añadir punto</button>
              </div>
            ))}

            <div className="pt-campo"><div className="pt-sub"><span>Subtareas</span>
              <button type="button" className="pt-btn" onClick={() => set('subtareas', [...b.subtareas, { titulo: '', diasVence: '' }])}><Plus size={13} aria-hidden /> Añadir subtarea</button></div></div>
            {mal('subtareas')}
            {b.subtareas.map((s, i) => (
              <div className="pt-fila-h" key={i}>
                <input value={s.titulo} aria-label={`Título de la subtarea ${i + 1}`} placeholder="Título de la subtarea" onChange={(e) => set('subtareas', b.subtareas.map((x, j) => j === i ? { ...x, titulo: e.target.value } : x))} />
                <input className="pt-corto" inputMode="numeric" value={s.diasVence} aria-label={`Días de la subtarea ${i + 1}`} placeholder="Días" onChange={(e) => set('subtareas', b.subtareas.map((x, j) => j === i ? { ...x, diasVence: e.target.value } : x))} />
                <button type="button" className="pt-quitar" aria-label={`Quitar la subtarea ${i + 1}`} onClick={() => set('subtareas', b.subtareas.filter((_, j) => j !== i))}><Trash2 size={14} aria-hidden /></button>
              </div>
            ))}

            <div className="pt-campo"><span>Si se pasa de fecha</span>
              <div className="pt-regla"><Info size={14} aria-hidden /><span>Al pasarse la fecha, la tarea sale en «Vencidas» de Tareas.</span></div></div>
          </fieldset>
          {error?.campo === 'general' && <p className="pt-nota pt-mal" role="alert">{error.texto}</p>}
        </div>
        {puede && (
          <footer className="pt-panel-pie">
            {abierta.id && p && (p.laUsaCobranza
              ? <span className="pt-nota" title="Cámbiala por otra en los ajustes de la cobranza antes de archivarla"><Lock size={12} aria-hidden /> No se puede archivar: la usa Cobranza</span>
              : confirma
                ? <><span className="pt-nota">¿Archivar «{p.nombre}»?</span>
                    <button type="button" className="pt-btn pt-peligro" disabled={ocupado} onClick={archivar}>Sí, archivar</button>
                    <button type="button" className="pt-btn" onClick={() => setConfirma(false)}>No</button></>
                : <button type="button" className="pt-btn" disabled={ocupado} onClick={() => setConfirma(true)}><Archive size={13} aria-hidden /> Archivar</button>)}
            <span className="pt-pie-hueco" />
            {abierta.id && p && <button type="button" className="pt-btn" disabled={ocupado} onClick={publicar}><Send size={13} aria-hidden /> Publicar…</button>}
            <button type="button" className="pt-btn" onClick={cerrar}>Cancelar</button>
            <button type="button" className="pt-btn pt-btn-prim" disabled={ocupado} onClick={guardar}>{ocupado ? 'Guardando…' : nuevaFrase ? 'Crear plantilla' : 'Guardar cambios'}</button>
          </footer>
        )}
      </aside>
    </div>
  )
}
