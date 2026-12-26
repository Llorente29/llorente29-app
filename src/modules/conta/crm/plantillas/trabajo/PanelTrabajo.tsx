// src/modules/conta/crm/plantillas/trabajo/PanelTrabajo.tsx
//
// TRR1 · Un trabajo que se repite: cómo se crea, los clientes a los que les toca (se quita la marca a quien no) y a quién y cuándo. Lo mismo sirve para
// añadir uno. Los que ya tienen una tarea parecida salen sin marcar y dicen cuál.
import { useId, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarClock, Trash2, X } from 'lucide-react'
import * as api from '@/modules/conta/crm/plantillas/trabajo/api'
import {
  AREAS, CADAS, CADENCIAS, MODOS, cuantas, diaLargo, faltaEnRegla, fraseCreadas, paraQuienes, porPeriodo, reglaDe, resumenDe,
  type Datos, type Fila, type Modo, type Regla, type Trabajo,
} from '@/modules/conta/crm/plantillas/trabajo/modelo'

const NUEVA: Regla = { plantilla_id: '', toca: 'modelo', modelo: null, cadencia: null, servicios: [], cada: 'mes', dia: 31, mes_despues: 0, dias_antes: 3, nace_dias: 25, area: 'fiscal' }
const claveDe = (f: Fila) => `${f.party_id} ${f.clave}`

export default function PanelTrabajo({ cuenta, d, t, cerrar, refrescar, hecho, creado }: {
  cuenta: string; d: Datos; t: Trabajo | null; cerrar: () => void; refrescar: () => Promise<unknown>
  hecho: (a: { tono: 'ok' | 'mal'; texto: string; lote?: string }) => void; creado: (id: string) => void
}) {
  const r = t && resumenDe(t, d.filas, d.hoy)
  const [regla, setRegla] = useState<Regla>(t ? { ...reglaDe(t), cada: t.cada ?? 'mes', dia: t.dia ?? 31 } : NUEVA)
  const [editando, setEditando] = useState(!t)
  // Se guarda lo que se cambia, no la lista: si al releer llega un cliente nuevo, entra marcado como los demás.
  const [cambiadas, setCambiadas] = useState<ReadonlySet<string>>(new Set())
  const [texto, setTexto] = useState('')
  const [pregunta, setPregunta] = useState<'sola' | 'quitar' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const elegidas = [...(r?.tocan.filter((f) => !cambiadas.has(claveDe(f))) ?? []), ...(t?.modo !== 'parada' ? r?.yaTienen.filter((f) => cambiadas.has(claveDe(f))) ?? [] : [])]
  const hacer = useMutation({ mutationFn: (f: () => Promise<void>) => f(), onMutate: () => setError(null), onError: (e: Error) => setError(e.message) })
  const alternar = (fs: readonly Fila[]) => setCambiadas((s) => { const x = new Set(s); for (const f of fs) { const k = claveDe(f); if (x.has(k)) x.delete(k); else x.add(k) } return x })
  const cambiarModo = (modo: Modo) => hacer.mutate(async () => { await api.ponerModo(cuenta, t!.id, modo); setPregunta(null); await refrescar() })
  const apartar = (party: string, fuera: boolean) => hacer.mutate(async () => { await api.apartarCliente(cuenta, t!.id, party, fuera); await refrescar() })
  const crear = () => hacer.mutate(async () => {
    const c = await api.crearTareas(cuenta, t!.id, elegidas.map((f) => ({ party_id: f.party_id, clave: f.clave })))
    await refrescar()
    hecho({ tono: c.fallos.length || !c.creadas ? 'mal' : 'ok', texto: fraseCreadas(c), lote: c.creadas ? c.lote : undefined })
  })
  const guardar = () => {
    const falta = faltaEnRegla(regla)
    if (falta) return setError(falta)
    hacer.mutate(async () => { const id = await api.guardarTrabajo(cuenta, t?.id ?? null, regla); await refrescar(); setEditando(false); setCambiadas(new Set()); if (!t) creado(id) })
  }
  const ocupado = hacer.isPending, busca = texto.trim().toLowerCase()
  const ve = (fs: readonly Fila[]) => fs.filter((f) => !busca || `${f.cliente} ${f.para_nombre ?? ''}`.toLowerCase().includes(busca))
  return (
    <div className="pt-fondo" onMouseDown={(e) => { if (e.target === e.currentTarget && !ocupado) cerrar() }}>
      <aside className="pt-panel trr-panel" role="dialog" aria-modal="true" aria-label={t ? t.nombre : 'Añadir un trabajo que se repite'} onKeyDown={(e) => { if (e.key === 'Escape' && !ocupado) cerrar() }}>
        <header className="pt-panel-cab"><div><h2>{t ? t.nombre : 'Añadir un trabajo que se repite'}</h2>
          <p className="pt-nota">{t ? [t.abiertas && cuantas(t.abiertas, 'abierta', 'abiertas'), t.hechas && cuantas(t.hechas, 'hecha', 'hechas')].filter(Boolean).join(' · ') || 'Aún no ha creado ninguna tarea' : 'Se crea una tarea por cliente y periodo, con los pasos de la plantilla.'}</p></div>
          <button type="button" className="pt-cerrar" aria-label="Cerrar" autoFocus onClick={cerrar}><X size={16} aria-hidden /></button></header>
        <div className="pt-panel-cuerpo">
          {t && r && !editando && <>
            <div className="pt-campo"><span>Cómo se crea</span>
              <div className="pt-segmentos" role="group" aria-label="Cómo se crea">{MODOS.map((m) => (
                <button key={m.v} type="button" className="pt-seg" aria-pressed={t.modo === m.v} disabled={ocupado} onClick={() => { if (m.v === t.modo) setPregunta(null); else if (m.v === 'sola') setPregunta('sola'); else cambiarModo(m.v) }}>{m.et}</button>))}</div>
              <p className="pt-xs trr-p">{MODOS.find((m) => m.v === t.modo)!.que}{t.modo === 'sola' && t.modo_por ? ` La puso así ${t.modo_por}.` : ''}</p>
              {pregunta === 'sola' && (
                <div className="trr-pregunta" role="alertdialog" aria-label="¿Que se cree sola?">
                  <p><b>¿Que se cree sola?</b> {r.tocan.length ? `Mañana por la mañana se crearán las ${r.tocan.length.toLocaleString('es-ES')} que ya tocan y, después, cada una en su día.` : r.proxima ? `La primera tanda, el ${diaLargo(r.proxima.nace, d.hoy)}: ${cuantas(r.proxima.n, 'tarea', 'tareas')}.` : 'Cada una se creará en su día.'}
                    {' '}No se crea a quien ya tenga una parecida, a los suspendidos ni a los que apartes.</p>
                  <div><button type="button" className="pt-btn" onClick={() => setPregunta(null)}>Ahora no</button><button type="button" className="pt-btn pt-btn-prim" disabled={ocupado} onClick={() => cambiarModo('sola')}>Sí, que se cree sola</button></div>
                </div>)}
            </div>
            <div className="trr-cuando"><CalendarClock size={14} aria-hidden /><span>{r.proxima && t.modo !== 'parada' ? <>Próxima tanda: <b>{cuantas(r.proxima.n, 'tarea', 'tareas')} el {diaLargo(r.proxima.nace, d.hoy)}</b></> : 'Sin más tandas en los próximos 45 días'}</span>
              <button type="button" className="pt-btn" onClick={() => setEditando(true)}>Cambiar a quién y cuándo</button></div>
            {r.tocan.length + r.yaTienen.length > 12 && <label className="pt-buscar"><input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar un cliente o quien lo lleva" aria-label="Buscar un cliente o quien lo lleva" /></label>}
            {t.modo !== 'parada' && porPeriodo(ve(r.tocan)).map((p) => (
              <Grupo key={p.periodo} titulo={`${p.periodo} · vence el ${diaLargo(p.vence, d.hoy)}`} nota={p.plazo ? `Plazo de Hacienda: ${diaLargo(p.plazo, d.hoy)}` : ''} filas={p.filas}
                marcada={(f) => !cambiadas.has(claveDe(f))} alternar={alternar} apartar={(f) => apartar(f.party_id, true)} ocupado={ocupado} />))}
            {!r.tocan.length && t.modo !== 'parada' && <p className="pt-xs trr-p">Hoy no hay ninguna por crear.</p>}
            {r.yaTienen.length > 0 && t.modo !== 'parada' && <Grupo titulo="Ya tienen una parecida" nota="No se crean, salvo que las marques" filas={ve(r.yaTienen)} marcada={(f) => cambiadas.has(claveDe(f))} alternar={alternar} apartar={(f) => apartar(f.party_id, true)} ocupado={ocupado} />}
            {r.suspendidos.length > 0 && <p className="pt-xs trr-p">Suspendidos, no se les crea: {r.suspendidos.map((f) => f.cliente).join(', ')}.</p>}
            {t.fuera.length > 0 && (
              <div className="pt-campo"><span>Apartados: a estos no se les crea</span><ul className="trr-fuera">{t.fuera.map((f) => (
                <li key={f.party_id}>{f.cliente}<button type="button" className="pt-btn" disabled={ocupado} onClick={() => apartar(f.party_id, false)}>Volver a crearla</button></li>))}</ul></div>)}
          </>}
          {editando && <Editor cuenta={cuenta} d={d} t={t} regla={regla} cambiar={(c) => { setError(null); setRegla((x) => ({ ...x, ...c })) }} ocupado={ocupado} />}
          {error && <p className="pt-nota pt-mal" role="alert">{error}</p>}
        </div>
        <footer className="pt-panel-pie">
          {editando ? <>
            {t && (pregunta === 'quitar'
              ? <><span className="pt-nota">¿Dejar de repetirlo?</span><button type="button" className="pt-btn pt-peligro" disabled={ocupado} onClick={() => hacer.mutate(async () => { await api.ponerModo(cuenta, t.id, 'quitar'); await refrescar(); hecho({ tono: 'ok', texto: `«${t.nombre}» ya no se repite. ${t.abiertas ? `Sus ${cuantas(t.abiertas, 'tarea abierta sigue', 'tareas abiertas siguen')}.` : 'La plantilla sigue en su sitio.'}` }) })}>Sí, quitarlo</button></>
              : <button type="button" className="pt-btn" disabled={ocupado} onClick={() => setPregunta('quitar')}><Trash2 size={13} aria-hidden /> Quitar</button>)}
            <span className="pt-pie-hueco" /><button type="button" className="pt-btn" disabled={ocupado} onClick={() => { if (!t) return cerrar(); setEditando(false); setPregunta(null); setError(null); setRegla({ ...reglaDe(t), cada: t.cada ?? 'mes', dia: t.dia ?? 31 }) }}>Cancelar</button>
            <button type="button" className="pt-btn pt-btn-prim" disabled={ocupado} onClick={guardar}>{ocupado ? 'Guardando…' : t ? 'Guardar cambios' : 'Añadir'}</button>
          </> : <>
            <span className="pt-nota trr-resumen">{elegidas.length ? paraQuienes(elegidas) : 'Nada marcado'}</span><span className="pt-pie-hueco" />
            <button type="button" className="pt-btn pt-btn-prim" disabled={ocupado || !elegidas.length} onClick={crear}>{ocupado ? 'Un momento…' : elegidas.length === 1 ? 'Crear 1 tarea' : elegidas.length ? `Crear ${elegidas.length.toLocaleString('es-ES')} tareas` : 'Crear'}</button>
          </>}
        </footer>
      </aside>
    </div>
  )
}

function Grupo({ titulo, nota, filas, marcada, alternar, apartar, ocupado }: {
  titulo: string; nota: string; filas: readonly Fila[]; marcada: (f: Fila) => boolean; alternar: (fs: readonly Fila[]) => void; apartar: (f: Fila) => void; ocupado: boolean
}) {
  const si = filas.filter(marcada).length, id = useId()
  if (!filas.length) return null
  return (
    <section className="trr-grupo" aria-labelledby={id}>
      <header><label><input type="checkbox" checked={si === filas.length} ref={(e) => { if (e) e.indeterminate = si > 0 && si < filas.length }} disabled={ocupado} aria-label={`Marcar todas: ${titulo}`}
        onChange={() => alternar(si === filas.length ? filas : filas.filter((f) => !marcada(f)))} /><b id={id}>{titulo}</b></label><span>{nota}</span></header>
      <ul>{filas.map((f) => (
        <li key={claveDe(f)}><label><input type="checkbox" checked={marcada(f)} disabled={ocupado} onChange={() => alternar([f])} />
          <span className="trr-cliente"><b>{f.cliente}</b><span data-falta={!f.para || undefined}>{f.para ? f.para_nombre : 'Nadie lo lleva: saldrá sin responsable'}</span>
            {f.parecida && <span>Tiene «{f.parecida}»</span>}</span></label>
          <button type="button" className="trr-apartar" disabled={ocupado} aria-label={`Apartar a ${f.cliente}`} title="No se le vuelve a crear ni a proponer" onClick={() => apartar(f)}>Apartar</button></li>))}</ul>
    </section>
  )
}

function Editor({ cuenta, d, t, regla: r, cambiar, ocupado }: { cuenta: string; d: Datos; t: Trabajo | null; regla: Regla; cambiar: (c: Partial<Regla>) => void; ocupado: boolean }) {
  const q = useQuery({ queryKey: ['crm', cuenta, 'trabajo-plantillas'], queryFn: () => api.leerPlantillas(cuenta) })
  const usadas = new Set(d.reglas.filter((x) => x.id !== t?.id).map((x) => x.plantilla_id))
  const num = (v: string) => (v.trim() === '' ? NaN : Number(v)), val = (n: number | null) => (n == null || Number.isNaN(n) ? '' : n)
  const opciones = r.modelo && !d.modelos.some((m) => m.modelo === r.modelo && (!r.cadencia || m.cadencia === r.cadencia)) ? [{ modelo: r.modelo, cadencia: r.cadencia, clientes: 0 }, ...d.modelos] : d.modelos
  return (
    <fieldset className="pt-campos" disabled={ocupado}>
      <label className="pt-campo"><span>Qué tarea se crea</span>
        <select value={r.plantilla_id} aria-label="Plantilla de la tarea" onChange={(e) => cambiar({ plantilla_id: e.target.value })}><option value="">{q.isError ? (q.error as Error).message : q.data ? 'Elige una plantilla' : 'Cargando…'}</option>
          {(q.data ?? []).map((p) => <option key={p.id} value={p.id} disabled={usadas.has(p.id)}>{p.nombre}{usadas.has(p.id) ? ' (ya se repite)' : ''}</option>)}</select></label>
      <div className="pt-campo"><span>A quién le toca</span>
        <div className="pt-segmentos" role="group" aria-label="A quién le toca">
          <button type="button" className="pt-seg" aria-pressed={r.toca === 'modelo'} onClick={() => cambiar({ toca: 'modelo', area: 'fiscal' })}>A quien presenta un modelo</button>
          <button type="button" className="pt-seg" aria-pressed={r.toca === 'servicio'} onClick={() => cambiar({ toca: 'servicio', area: 'laboral' })}>A quien tiene un servicio</button></div></div>
      {r.toca === 'modelo' ? <>
        <label className="pt-campo"><span>Modelo</span>
          <select value={r.modelo ? `${r.modelo} ${r.cadencia ?? ''}` : ''} aria-label="Modelo" onChange={(e) => { const [m, c] = e.target.value.split(' '); cambiar({ modelo: m || null, cadencia: c || null }) }}><option value="">Elige un modelo</option>
            {[...new Set(opciones.map((m) => m.modelo))].flatMap((m) => {
              const suyas = opciones.filter((x) => x.modelo === m), total = suyas.reduce((s, x) => s + x.clientes, 0)
              return [<option key={m} value={`${m} `}>{m} · {cuantas(total, 'cliente', 'clientes')}</option>, ...(suyas.length > 1 || r.cadencia ? suyas : []).filter((x) => x.cadencia).map((x) => <option key={`${m}${x.cadencia}`} value={`${m} ${x.cadencia}`}>{m} {CADENCIAS[x.cadencia!]} · {cuantas(x.clientes, 'cliente', 'clientes')}</option>)]
            })}</select></label>
        {!d.modelos.length && <p className="pt-xs trr-p">Ningún cliente tiene modelos apuntados todavía.</p>}
        <label className="pt-campo"><span>Días hábiles de margen antes del plazo</span><input inputMode="numeric" type="number" min={0} max={30} value={val(r.dias_antes)} aria-label="Días hábiles de margen" onChange={(e) => cambiar({ dias_antes: num(e.target.value) })} /></label>
      </> : <>
        <div className="pt-campo"><span>Servicio contratado</span>{!d.servicios.length && <p className="pt-xs trr-p">Tu despacho no tiene servicios en su tarifa.</p>}
          <div className="trr-servicios">{d.servicios.map((s) => (
            <label key={s.id} className="pt-check"><input type="checkbox" checked={r.servicios.includes(s.id)} onChange={(e) => cambiar({ servicios: e.target.checked ? [...r.servicios, s.id] : r.servicios.filter((x) => x !== s.id) })} />
              <span>{s.nombre} <small>{[s.empresa, cuantas(s.clientes, 'cliente', 'clientes')].filter(Boolean).join(' · ')}</small></span></label>))}</div></div>
        <div className="pt-rejilla">
          <label className="pt-campo"><span>Cada cuánto</span><select value={r.cada ?? 'mes'} aria-label="Cada cuánto" onChange={(e) => cambiar({ cada: e.target.value as Regla['cada'] })}>{CADAS.map((c) => <option key={c.v} value={c.v}>{c.et}</option>)}</select></label>
          <label className="pt-campo"><span>Vence el día</span><input inputMode="numeric" type="number" min={1} max={31} value={val(r.dia)} aria-label="Vence el día" onChange={(e) => cambiar({ dia: num(e.target.value) })} /></label>
          <label className="pt-campo"><span>De qué mes</span><select value={r.mes_despues} aria-label="De qué mes" onChange={(e) => cambiar({ mes_despues: Number(e.target.value) })}>{[0, 1, 2, 3, 4, 5, 6].map((m) => <option key={m} value={m}>{m === 0 ? 'El mismo' : m === 1 ? 'El siguiente' : `${m} meses después`}</option>)}</select></label></div>
        <p className="pt-xs trr-p">Con el 31, el último día del mes. Si cae en fin de semana o festivo, el día hábil anterior.</p>
      </>}
      <div className="pt-rejilla pt-rejilla-2">
        <label className="pt-campo"><span>Se crea con cuántos días de antelación</span><input inputMode="numeric" type="number" min={1} max={120} value={val(r.nace_dias)} aria-label="Días de antelación" onChange={(e) => cambiar({ nace_dias: num(e.target.value) })} /></label>
        <label className="pt-campo"><span>La lleva</span><select value={r.area} aria-label="Quién la lleva" onChange={(e) => cambiar({ area: e.target.value })}>{AREAS.map((a) => <option key={a.v} value={a.v}>{a.v === 'general' ? a.et : `Quien lleva lo ${a.et.toLowerCase()} del cliente`}</option>)}</select></label></div>
    </fieldset>
  )
}
