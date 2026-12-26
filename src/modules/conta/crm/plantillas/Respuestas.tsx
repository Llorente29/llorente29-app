// src/modules/conta/crm/plantillas/Respuestas.tsx
//
// CRMP1 · «Respuestas»: lo que el despacho repite al contestar. Aquí se escriben; se usan con «/» en la Bandeja y en la ficha
// (PonerRespuesta.tsx). Las cambian administradores y encargados.
import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, MessageSquareText, Plus, Search, Trash2, X } from 'lucide-react'
import * as api from '@/modules/conta/crm/plantillas/api'
import { Vacio } from '@/modules/conta/crm/piel/Piel'
import {
  HUECOS_RESPUESTA, RESPUESTAS_DE_SERIE, faltaEnRespuesta, filtrarRespuestas, rellenarRespuesta, type BorradorRespuesta, type Respuesta,
} from '@/modules/conta/crm/plantillas/respuestas'

const vacia = (): BorradorRespuesta => ({ id: null, nombre: '', area: '', texto: '' })

export default function Respuestas({ cuenta, puede, yo, avisar }: { cuenta: string; puede: boolean; yo: string | null; avisar: (a: { tono: 'ok' | 'mal'; texto: string }) => void }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', cuenta, 'respuestas'], queryFn: () => api.leerRespuestas(cuenta) })
  const [texto, setTexto] = useState('')
  const [b, setB] = useState<BorradorRespuesta | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [quitando, setQuitando] = useState(false)
  const caja = useRef<HTMLTextAreaElement>(null)
  const hacer = useMutation({
    mutationFn: (f: () => Promise<string>) => f(),
    onSuccess: async (t) => { await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'respuestas'] }); cerrar(); avisar({ tono: 'ok', texto: t }) },
    onError: (e: Error) => { if (b) setError(e.message); else avisar({ tono: 'mal', texto: e.message }) },
  })
  const cerrar = () => { setB(null); setError(null); setQuitando(false) }
  const abrir = (r: Respuesta | null) => { setError(null); setQuitando(false); setB(r ? { id: r.id, nombre: r.nombre, area: r.area ?? '', texto: r.texto } : vacia()) }
  const poner = (c: Partial<BorradorRespuesta>) => { setB((x) => x && { ...x, ...c }); setError(null) }
  const guardar = () => {
    const mal = b && faltaEnRespuesta(b)
    if (!b || mal) return setError(mal)
    hacer.mutate(async () => { await api.guardarRespuesta(cuenta, b); return b.id ? `«${b.nombre.trim()}» guardada.` : `«${b.nombre.trim()}» creada. En una conversación, escribe «/» y elígela.` })
  }
  const meter = (clave: string) => {
    const c = caja.current, a = c?.selectionStart ?? b!.texto.length, z = c?.selectionEnd ?? a, que = `{${clave}}`
    poner({ texto: b!.texto.slice(0, a) + que + b!.texto.slice(z) })
    requestAnimationFrame(() => { c?.focus(); c?.setSelectionRange(a + que.length, a + que.length) })
  }
  const todas = q.data ?? [], ve = filtrarRespuestas(todas, texto)
  const libres = RESPUESTAS_DE_SERIE.filter((s) => !todas.some((r) => r.nombre.trim().toLowerCase() === s.nombre.toLowerCase()))
  const areas = [...new Set(ve.map((r) => r.area ?? 'Sin área'))]
  if (q.isError) return <p className="pt-nota pt-mal" role="alert">{(q.error as Error).message}</p>
  if (!q.data) return <p className="pt-nota" role="status">Cargando las respuestas…</p>
  return (
    <>
      {puede && libres.length > 0 && (
        <section className="pt-empezar" aria-label="Para empezar">
          <div><h2>{todas.length ? `Hay ${libres.length} de serie que no tienes` : `Empieza con ${libres.length} respuestas ya escritas`}</h2>
            <p>Pedir documentación, mandar un borrador, dar la bienvenida, avisar de un recibo devuelto… Cámbialas a tu manera de hablar.</p></div>
          <button type="button" className="pt-btn pt-btn-prim" disabled={hacer.isPending} onClick={() => hacer.mutate(async () => { const n = await api.anadirRespuestas(cuenta, libres); return `Añadidas ${n} respuestas. En una conversación, escribe «/» y elige.` })}>Añadir las {libres.length}</button>
        </section>
      )}
      <div className="pt-filtros">
        <label className="pt-buscar"><Search size={14} aria-hidden /><input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar una respuesta" aria-label="Buscar una respuesta" /></label>
        {puede && <button type="button" className="pt-btn pt-btn-prim" onClick={() => abrir(null)}><Plus size={14} aria-hidden /> Nueva respuesta</button>}
      </div>
      {!ve.length && <Vacio icono={MessageSquareText} titulo={todas.length ? 'Ninguna coincide' : 'Aún no hay respuestas'}>{todas.length ? 'Prueba con otra palabra.' : puede ? 'Añade las ya escritas o crea la tuya.' : 'Las crea un administrador o un encargado.'}</Vacio>}
      {areas.map((a) => (
        <section key={a} className="pt-bloque" aria-label={a}><div className="pt-bloque-cab"><h2>{a}</h2></div>
          <ul className="pt-respuestas">{ve.filter((r) => (r.area ?? 'Sin área') === a).map((r) => (
            <li key={r.id}><button type="button" onClick={() => abrir(r)} aria-label={`Abrir la respuesta ${r.nombre}`}><b>{r.nombre}</b><span>{r.texto.replace(/\s+/g, ' ')}</span></button></li>))}</ul>
        </section>
      ))}
      {!puede && <p className="pt-nota"><Lock size={12} aria-hidden /> Las cambian administradores y encargados; tú puedes usarlas.</p>}
      {b && (
        <div className="pt-fondo" onMouseDown={(e) => { if (e.target === e.currentTarget && !hacer.isPending) cerrar() }}>
          <aside className="pt-panel" role="dialog" aria-modal="true" aria-label="Respuesta" onKeyDown={(e) => { if (e.key === 'Escape') cerrar() }}>
            <header className="pt-panel-cab"><div><h2>{b.id ? b.nombre || 'Respuesta' : 'Nueva respuesta'}</h2><p className="pt-nota">Se retoca antes de mandarla. Ninguna sale sola.</p></div>
              <button type="button" className="pt-cerrar" aria-label="Cerrar" onClick={cerrar}><X size={16} aria-hidden /></button></header>
            <div className="pt-panel-cuerpo">
              <fieldset disabled={!puede || hacer.isPending} className="pt-campos">
                <div className="pt-rejilla pt-rejilla-2">
                  <label className="pt-campo"><span>Nombre</span><input autoFocus={!b.id} value={b.nombre} maxLength={80} onChange={(e) => poner({ nombre: e.target.value })} aria-label="Nombre de la respuesta" placeholder="Faltan documentos" /></label>
                  <label className="pt-campo"><span>Área</span><input value={b.area} maxLength={60} list="pt-areas" onChange={(e) => poner({ area: e.target.value })} aria-label="Área" placeholder="General" />
                    <datalist id="pt-areas">{[...new Set([...todas.map((r) => r.area), ...RESPUESTAS_DE_SERIE.map((r) => r.area)])].filter(Boolean).map((x) => <option key={x} value={x!} />)}</datalist></label>
                </div>
                <div className="pt-campo"><div className="pt-sub"><span>Texto</span><div className="pt-huecos">{HUECOS_RESPUESTA.map((h) => <button key={h.clave} type="button" className="pt-btn" onClick={() => meter(h.clave)}>{h.nombre}</button>)}</div></div>
                  <textarea ref={caja} rows={12} value={b.texto} maxLength={4000} onChange={(e) => poner({ texto: e.target.value })} aria-label="Texto de la respuesta" /></div>
                <p className="pt-xs">Lo que tengas que escribir cada vez, ponlo entre corchetes: [importe]. No deja mandarla sin rellenarlo.</p>
              </fieldset>
              {error && <p className="pt-nota pt-mal" role="alert">{error}</p>}
              {b.texto.trim() && <div className="pt-campo"><span>Cómo queda</span><div className="pt-vista-resp">{rellenarRespuesta(b.texto, { nombre: 'Persona Inventada', despacho: 'tu despacho', yo: yo ?? 'tu nombre' })}</div></div>}
            </div>
            {puede && <footer className="pt-panel-pie">
              {b.id && (quitando
                ? <><span className="pt-nota">¿Quitarla?</span><button type="button" className="pt-btn pt-peligro" disabled={hacer.isPending} onClick={() => hacer.mutate(async () => { await api.quitarRespuesta(cuenta, b.id!); return `«${b.nombre.trim()}» se ha quitado.` })}>Sí, quitarla</button><button type="button" className="pt-btn" onClick={() => setQuitando(false)}>No</button></>
                : <button type="button" className="pt-btn" onClick={() => setQuitando(true)}><Trash2 size={13} aria-hidden /> Quitar</button>)}
              <span className="pt-pie-hueco" /><button type="button" className="pt-btn" onClick={cerrar}>Cancelar</button>
              <button type="button" className="pt-btn pt-btn-prim" disabled={hacer.isPending} onClick={guardar}>{hacer.isPending ? 'Guardando…' : b.id ? 'Guardar cambios' : 'Crear respuesta'}</button>
            </footer>}
          </aside>
        </div>
      )}
    </>
  )
}
