// src/modules/conta/crm/plantillas/PlantillasPage.tsx
//
// T1 · «CRM › Ajustes › Plantillas» (/conta/crm/plantillas), pestaña Tareas. Diseño aprobado: docs/conta/crm/plantillas_diseno.md
// §6.2 y maqueta plantillas_maqueta.html. Lista, crea, edita y archiva las plantillas de `conta_crm_tarea_plantilla` como están
// hoy (sin base nueva). Regla 7: se ven todas, de más a menos usadas (las archivadas, en su bloque). Regla 8: guardar y archivar
// dicen en pantalla lo que han hecho. Regla 9: todo con la cuenta.
// T1b · Igualada a la maqueta: submenú propio «Ajustes · Plantillas» (?vista=…), píldoras, columnas Se lanza / Versión / En curso /
// Tocada, las cifras de arriba y el editor con la piel del panel del «Editor de proceso». Lo que aún no existe sale como un estado
// vacío que dice qué llegará y con qué entrega (Vistas.tsx), con «—» donde no hay dato.
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Archive, BarChart3, CalendarDays, Check, CheckCircle2, ClipboardList, Info, Library, Lock, MessageSquareText, Plus, RotateCcw, Search, Send, Star, Store,
  Trash2, Wallet, Workflow, X, type LucideIcon,
} from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Chip, MarcoCrm, Total, Vacio, type EntradaLateral } from '@/modules/conta/crm/piel/Piel'
import * as api from '@/modules/conta/crm/plantillas/api'
import PublicarDialogo from '@/modules/conta/crm/plantillas/PublicarDialogo'
import { Llega } from '@/modules/conta/crm/plantillas/Vistas'
import {
  ATAJOS_PLAZO, PESTANAS, PRIORIDADES, VISTAS, borradorDe, borradorVacio, fraseArchivada, fraseDePlazo, fraseDeUso, fraseGuardada, fraseRestaurada,
  fraseTocada, ordenarPorUso, pasosDe, seLanza, validar, vistaDe,
  type BorradorPlantilla, type CampoError, type PestanaId, type PlantillaConUso, type VistaId,
} from '@/modules/conta/crm/plantillas/modelo'
import './plantillas.css'

const ICONO_VISTA: Record<VistaId, LucideIcon> = {
  biblioteca: Library, editor: Workflow, serie: Star, mercado: Store, respuesta: MessageSquareText, medidas: BarChart3,
}

type Abierta = { id: string | null; borrador: BorradorPlantilla }
type Aviso = { tono: 'ok' | 'mal' | 'info'; texto: string }
class CampoMal extends Error {
  campo: CampoError
  constructor(campo: CampoError, texto: string) { super(texto); this.campo = campo }
}

const rutaVista = (id: VistaId) => rutaConta(id === 'biblioteca' ? 'crm/plantillas' : `crm/plantillas?vista=${id}`)

export default function PlantillasPage() {
  const { accountId: cuenta, esAdmin } = useCuentaConta()
  const qc = useQueryClient()
  const [params] = useSearchParams()
  const vista = vistaDe(params.get('vista'))
  const q = useQuery({ queryKey: ['crm', cuenta, 'plantillas-tarea'], enabled: !!cuenta, queryFn: () => api.leerBiblioteca(cuenta!) })
  const [texto, setTexto] = useState('')
  const [pestana, setPestana] = useState<PestanaId>('tareas')
  const [abierta, setAbierta] = useState<Abierta | null>(null)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [error, setError] = useState<{ campo: CampoError; texto: string } | null>(null)
  const [publicando, setPublicando] = useState(false)

  const todas = useMemo(() => q.data ?? [], [q.data])
  const vivas = useMemo(() => ordenarPorUso(todas.filter((p) => !p.archivado_at)), [todas])
  const archivadas = useMemo(() => todas.filter((p) => p.archivado_at), [todas])
  const filtra = (ps: PlantillaConUso[]) => {
    const t = texto.trim().toLowerCase()
    return t ? ps.filter((p) => `${p.nombre} ${p.titulo} ${p.etiquetas.join(' ')}`.toLowerCase().includes(t)) : ps
  }
  const verVivas = filtra(vivas); const verArchivadas = filtra(archivadas)
  const enCurso = vivas.reduce((n, p) => n + p.enCurso, 0)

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
  const importarDeSerie = () => setAviso({ tono: 'info', texto: 'Las plantillas de serie llegan con P2 (calendario fiscal): 303, 111, 115, 130, 200, 390, 347, cierre, alta, baja y renta. Mientras tanto, «Poner plantillas de asesoría» en Tareas › Nueva tarea trae las de tareas.' })

  const entradas: EntradaLateral[] = VISTAS.map((v) => ({
    id: v.id, et: v.et, color: v.color, icono: ICONO_VISTA[v.id], href: rutaVista(v.id),
    cifra: v.id === 'biblioteca' && q.data ? vivas.length : null,
  }))
  const pestanaActual = PESTANAS.find((x) => x.id === pestana)!

  return (
    <MarcoCrm actual="plantillas" lateral={{ titulo: 'Ajustes · Plantillas', volver: { et: 'Todo el CRM', href: rutaConta('crm/hoy') }, entradas, actual: vista.id }}>
      <header className="crm-cabecera">
        <div>
          <div className="pt-miga">CRM › Ajustes › Plantillas{vista.id === 'biblioteca' ? '' : ` › ${vista.et}`}</div>
          <h1>{vista.id === 'biblioteca' ? 'Plantillas' : vista.et}</h1>
          <p className="crm-cabecera-sub">{vista.sub}</p>
        </div>
        {vista.id === 'biblioteca' && esAdmin && (
          <div className="crm-cabecera-der">
            <button type="button" className="pt-btn" onClick={importarDeSerie}>Importar de serie</button>
            <button type="button" className="pt-btn pt-btn-prim" onClick={nueva}><Plus size={14} aria-hidden /> Nueva plantilla</button>
          </div>
        )}
      </header>
      {vista.llegada ? (
        <div className="crm-cuerpo">
          <Llega titulo={vista.et} llegada={vista.llegada} alBiblioteca={rutaVista('biblioteca')}
            aqui={vista.id === 'editor' ? 'Hoy se editan las plantillas de tareas: ábrelas desde la Biblioteca.' : `${vista.et} aún no tiene nada que enseñar: no hay datos y no se inventan.`} />
        </div>
      ) : (
      <div className="crm-cuerpo">
        {aviso && (
          <div className="pt-aviso" data-tono={aviso.tono} role={aviso.tono === 'mal' ? 'alert' : 'status'}>
            {aviso.tono === 'info' && <Info size={15} aria-hidden />}<span>{aviso.texto}</span>
            <button type="button" aria-label="Cerrar el aviso" onClick={() => setAviso(null)}><X size={14} aria-hidden /></button>
          </div>
        )}
        <div className="crm-totales">
          <Total icono={Workflow} color="azul" etiqueta="Tareas en curso" cifra={q.data ? enCurso : '—'} sub={q.data ? `de ${vivas.length} ${vivas.length === 1 ? 'plantilla' : 'plantillas'}` : 'Cargando…'} />
          <Total icono={CalendarDays} color="ambar" etiqueta="Propuestos para enero" cifra="—" sub="Llegan con P2 (calendario fiscal)" />
          <Total icono={CheckCircle2} color="verde" etiqueta="A tiempo este trimestre" cifra="—" sub="Llega con P3 (medidas)" />
          <Total icono={BarChart3} color="rosa" etiqueta="Paso más atascado" cifra={<span className="pt-cifra-txt">—</span>} sub="Llega con P3 (medidas)" />
        </div>
        <section className="pt-bloque" aria-label="Biblioteca de plantillas">
          <div className="pt-bloque-cab">
            <div className="pt-pestanas" role="tablist" aria-label="Tipos de plantilla">
              {PESTANAS.map((p) => (
                <button key={p.id} type="button" role="tab" aria-selected={p.id === pestana} className="pt-pestana" onClick={() => setPestana(p.id)}
                  title={p.llegada ? `Llega con ${p.llegada.entrega}` : undefined}>
                  {p.et} <span className="pt-n">{p.id === 'tareas' ? (q.data ? vivas.length : '…') : '—'}</span>
                </button>
              ))}
            </div>
            {pestana === 'tareas' && (
              <div className="pt-cab-der">
                <span className="pt-nota">Ordenadas por uso · se ven todas</span>
                <label className="pt-buscar"><Search size={14} aria-hidden /><input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar una plantilla" aria-label="Buscar una plantilla" /></label>
              </div>
            )}
          </div>
          {pestana !== 'tareas' && pestanaActual.llegada ? (
            <Llega titulo={pestanaActual.et} llegada={pestanaActual.llegada} aqui={`No hay plantillas de ${pestanaActual.et.toLowerCase()} todavía: no hay datos y no se inventan.`} />
          ) : q.isLoading ? <p className="pt-nota" role="status">Cargando las plantillas…</p>
            : q.isError ? <p className="pt-nota pt-mal" role="alert">{(q.error as Error).message}</p>
            : !vivas.length ? (
              <Vacio icono={ClipboardList} titulo="Aún no hay plantillas de tareas">
                {esAdmin ? 'Crea la primera con «Nueva plantilla», o pon las de asesoría desde Tareas › Nueva tarea.' : 'Pide a un administrador o encargado que cree la primera.'}
              </Vacio>
            ) : !verVivas.length ? <Vacio icono={Search} titulo="Ninguna plantilla coincide">Prueba con otra palabra.</Vacio> : (
              <div className="pt-desplazar"><table className="pt-lista">
                <thead><tr><th>Plantilla</th><th>Se lanza</th><th>Versión</th><th className="pt-num">En curso</th><th>Tocada</th></tr></thead>
                <tbody>{verVivas.map((p) => <Fila key={p.id} p={p} abrir={abrir} />)}</tbody>
              </table></div>
            )}
        </section>
        {pestana === 'tareas' && verArchivadas.length > 0 && (
          <section className="pt-bloque" aria-label="Plantillas archivadas">
            <div className="pt-bloque-cab"><h2>Archivadas <span className="pt-n">{verArchivadas.length}</span></h2><span className="pt-nota">No salen en «Desde una plantilla»</span></div>
            <ul className="pt-arch">{verArchivadas.map((p) => (
              <li key={p.id}><span>{p.nombre}</span><span className="pt-nota">{fraseDeUso(p.uso)}</span>
                {esAdmin && <button type="button" className="pt-btn" disabled={archivar.isPending} onClick={() => archivar.mutate({ p, archivar: false })}><RotateCcw size={13} aria-hidden /> Restaurar</button>}
              </li>))}</ul>
          </section>
        )}
        {!esAdmin && <p className="pt-nota"><Lock size={12} aria-hidden /> Solo administradores y encargados cambian las plantillas; tú puedes verlas.</p>}
      </div>
      )}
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
      <td className="pt-apoyo" title="Quién la cambió llega con T2: hoy solo se guarda cuándo se creó">{fraseTocada(p.creado_at)}</td>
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
              <div className="pt-regla"><Info size={14} aria-hidden /><span>La plantilla no fija responsable: lo elige quien crea la tarea en «Nueva tarea». Poner aquí «Responsable contable del cliente» o un departamento llega con T2.</span></div></div>

            <div className="pt-campo"><span>Cuándo vence</span>
              <div className="pt-segmentos" role="group" aria-label="Atajos de plazo">
                {ATAJOS_PLAZO.map((a) => <button key={a.v} type="button" className="pt-seg" aria-pressed={dias === a.v} onClick={() => set('diasVence', a.v)}>{a.et}</button>)}
              </div>
              <div className="pt-regla"><CalendarDays size={14} aria-hidden />
                <span>Vence a los</span>
                <input className="pt-corto" inputMode="numeric" value={b.diasVence} onChange={(e) => set('diasVence', e.target.value)} aria-label="Días para vencer" placeholder="Sin plazo" />
                <span>días de crearse la tarea · <b>{fraseDePlazo(/^\d+$/.test(dias) ? Number(dias) : null)}</b></span></div>
              <span className="pt-xs">Plazo AEAT, fin del periodo y fecha de la ficha llegan con T2.</span></div>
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
              <div className="pt-regla"><Info size={14} aria-hidden /><span>Hoy, al pasarse la fecha la tarea sale en «Vencidas» de Tareas. El aviso al responsable el día antes y a la jefa el día después llega con T2.</span></div></div>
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
