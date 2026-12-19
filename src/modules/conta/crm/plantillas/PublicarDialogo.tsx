// src/modules/conta/crm/plantillas/PublicarDialogo.tsx
//
// T2 · El diálogo «Publicar» del editor de plantillas (docs/conta/crm/plantillas_diseno.md §4.1 y §7 fila 2). Antes de
// publicar dice qué versión sale y qué pasa con lo que está en curso (J5: sigue con su versión). Al publicar, el aviso de la
// regla 8 con números («Publicada v4. Lo que está en curso sigue en v3: 9 tareas.») y, si hay tareas sin empezar, el botón
// opcional para pasarlas a la nueva, con su vista previa. Se publica lo GUARDADO: con cambios sin guardar, primero guardar.
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CheckCircle2, Send, X } from 'lucide-react'
import * as api from '@/modules/conta/crm/plantillas/api'
import { fraseBotonPasar, frasePrevia, type Paso, type PlantillaConUso, type Publicacion } from '@/modules/conta/crm/plantillas/modelo'

export default function PublicarDialogo({ cuenta, p, sucio, cerrar, alCambiar }: {
  cuenta: string; p: PlantillaConUso; sucio: boolean; cerrar: () => void; alCambiar: () => Promise<unknown>
}) {
  const estado = useQuery({ queryKey: ['crm', cuenta, 'plantilla-version', p.id], queryFn: () => api.estadoVersion(cuenta, p.id) })
  const [cambios, setCambios] = useState('')
  const [hecha, setHecha] = useState<Publicacion | null>(null)
  const [previa, setPrevia] = useState<Paso | null>(null)
  const [pasada, setPasada] = useState<Paso | null>(null)
  const publicar = useMutation({
    mutationFn: () => api.publicar(cuenta, p.id, cambios),
    onSuccess: async (r) => { setHecha(r); await alCambiar() },
  })
  const pasar = useMutation({
    mutationFn: (confirmar: boolean) => api.pasarALaNueva(cuenta, hecha!.version_id!, confirmar),
    onSuccess: async (r) => { if (r.confirmado) { setPasada(r); await alCambiar() } else setPrevia(r) },
  })
  const error = (publicar.error ?? pasar.error ?? estado.error) as Error | null
  const e = estado.data
  const botonPasar = hecha?.publicada && hecha.numero ? fraseBotonPasar(hecha.no_empezadas, hecha.numero) : null

  return (
    <div className="pt-fondo pt-fondo-alto" onMouseDown={(ev) => { if (ev.target === ev.currentTarget) cerrar() }}>
      <section className="pt-dialogo" role="dialog" aria-modal="true" aria-label="Publicar la plantilla">
        <header className="pt-panel-cab">
          <div><h2>{e ? `Publicar la v${hecha?.numero ?? (e.numero ?? 0) + 1} de «${p.nombre}»` : `Publicar «${p.nombre}»`}</h2>
            <p className="pt-nota">{hecha?.publicada ? `Publicada ahora: v${hecha.numero}` : e?.numero ? `Publicada hasta ahora: v${e.numero}` : 'Todavía no se ha publicado ninguna versión'}</p></div>
          <button type="button" className="pt-cerrar" aria-label="Cerrar" onClick={cerrar}><X size={16} aria-hidden /></button>
        </header>
        <div className="pt-panel-cuerpo">
          {estado.isLoading && <p className="pt-nota">Mirando lo que está en curso…</p>}
          {!hecha && e && (sucio
            ? <p className="pt-nota pt-mal" role="alert">Tienes cambios sin guardar. Se publica lo guardado: guarda primero.</p>
            : <>
                <p className="pt-previa" data-testid="publicar-previa">{frasePrevia(e)}</p>
                {e.sin_publicar && <>
                  <label className="pt-campo"><span>Qué cambia (lo verá quien mire las versiones)</span>
                    <textarea rows={2} maxLength={500} value={cambios} onChange={(ev) => setCambios(ev.target.value)} aria-label="Qué cambia" placeholder="Título más claro y una lista nueva" /></label>
                  <p className="pt-nota">Las tareas que ya existen no cambian al publicar. Las que se lancen desde ahora, sí.</p>
                </>}
              </>)}
          {hecha && (
            <p className={`pt-aviso ${hecha.publicada ? 'pt-ok' : ''}`} role="status" data-testid="publicar-aviso">
              <CheckCircle2 size={15} aria-hidden /> <span>{hecha.mensaje}</span></p>)}
          {previa && !pasada && (
            <div className="pt-caja" data-testid="pasar-previa">
              <p>{previa.mensaje}</p>
              {!!previa.ejemplos?.length && <ul className="pt-ejemplos">{previa.ejemplos.map((t, i) => <li key={i}>{t}</li>)}</ul>}
              <p className="pt-nota">Se cambian el título, el detalle, la prioridad, el tiempo y las etiquetas. La fecha y el responsable, no.</p>
            </div>)}
          {pasada && <p className="pt-aviso pt-ok" role="status" data-testid="pasar-aviso"><CheckCircle2 size={15} aria-hidden /> <span>{pasada.mensaje}</span></p>}
          {error && <p className="pt-nota pt-mal" role="alert">{error.message}</p>}
        </div>
        <footer className="pt-panel-pie">
          <span className="pt-pie-hueco" />
          {!hecha && <>
            <button type="button" className="pt-btn" onClick={cerrar}>Cancelar</button>
            <button type="button" className="pt-btn pt-btn-prim" disabled={!e || sucio || !e.sin_publicar || publicar.isPending} onClick={() => publicar.mutate()}>
              <Send size={13} aria-hidden /> {publicar.isPending ? 'Publicando…' : `Publicar v${(e?.numero ?? 0) + 1}`}</button>
          </>}
          {hecha && !pasada && botonPasar && (previa
            ? <>
                <button type="button" className="pt-btn" onClick={() => setPrevia(null)}>No pasar</button>
                <button type="button" className="pt-btn pt-btn-prim" disabled={pasar.isPending || !previa.pasarian} onClick={() => pasar.mutate(true)}>
                  {pasar.isPending ? 'Pasando…' : 'Sí, pasarlas'}</button>
              </>
            : <button type="button" className="pt-btn" disabled={pasar.isPending} onClick={() => pasar.mutate(false)}>{botonPasar}</button>)}
          {hecha && <button type="button" className="pt-btn pt-btn-prim" onClick={cerrar}>Cerrar</button>}
        </footer>
      </section>
    </div>
  )
}
