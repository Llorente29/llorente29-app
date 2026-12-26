// src/modules/conta/renta/mesa/PapelesEnPanel.tsx
//
// REN14 · En el panel de una renta: el enlace para que el cliente conteste y suba sus papeles, lo que ha mandado y lo que se pasa a la renta.
// Sumied no le manda nada: el mensaje se copia y lo envía una persona. Nada de lo contestado entra en la renta hasta que alguien lo da por bueno.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, FileText, Link2, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { TITULO_PAPEL } from '../../../../../supabase/functions/_shared/renta/papeles.ts'
import type { Hacer } from '@/modules/conta/crm/embudos/PanelEmbudo'
import * as api from './api'
import { nombreDe, type PersonaRenta, type RentaMesa } from './modelo'
import { loContestado, mensajeParaCliente, pasarALaRenta, urlPapeles, type EnlaceRenta, type PapelSubido } from './papeles'
import { claveRenta } from './useMesa'

const dia = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' }).format(new Date(iso))
const copiar = async (texto: string) => { try { await navigator.clipboard.writeText(texto) } catch { throw new Error('El navegador no ha dejado copiarlo. Selecciona el texto del mensaje y cópialo a mano.') } }

export function PapelesEnPanel({ cuenta, r, ejercicio, ocupado, hacer, alPasar }: {
  cuenta: string; r: RentaMesa; ejercicio: number; ocupado: boolean; hacer: Hacer; alPasar: (ps: PersonaRenta[], e: EnlaceRenta) => void
}) {
  const q = useQuery({ queryKey: [...claveRenta(cuenta), 'enlace', r.id], queryFn: () => api.leerEnlace(r.id), refetchInterval: 60_000 })
  const [otro, setOtro] = useState(false)
  const cerrada = r.estado === 'presentada' || r.estado === 'rectificada', e = q.data?.enlace ?? null, x = q.data?.respuesta ?? null, papeles = q.data?.papeles ?? [], vale = !!e && !e.caducado && !e.bloqueado_at
  const url = e && urlPapeles(window.location.origin, e.token)
  if (cerrada && !x?.enviado_at && !papeles.length) return null

  const crear = (nuevo: boolean) => void hacer(async () => {
    const n = await api.crearEnlace(r.id, nuevo)
    setOtro(false)
    return `Enlace de ${nombreDe(r)} listo. Vale hasta el ${dia(n.caduca_at)}. Cópialo y mándaselo tú: Sumied no se lo envía.`
  })
  const abrir = (p: PapelSubido) => {
    // La pestaña se abre al pulsar y se rellena después: si se abre más tarde, el navegador la bloquea.
    const w = window.open('', '_blank')
    if (w) w.opener = null
    void hacer(async () => {
      try {
        const { data, error } = await supabase!.storage.from('conta-renta').createSignedUrl(p.ruta, 300)
        if (error || !data) throw new Error(`No se ha podido abrir ${p.nombre}. Prueba otra vez.`)
        if (w) w.location.replace(data.signedUrl)
        else throw new Error('El navegador ha bloqueado la pestaña. Permite las ventanas de Sumied y prueba otra vez.')
        await api.papelVisto(p.id)
        return `Abierto: ${p.nombre}.`
      } catch (y) { w?.close(); throw y }
    })
  }
  return (
    <section className="mesa-familia mesa-papeles" id="mesa-papeles" tabIndex={-1} aria-label="Lo que manda el cliente">
      <h3>Lo que manda el cliente{x?.enviado_at && <span className="tar-num" data-tono={x.revisado_at ? undefined : 'duda'}>{x.revisado_at ? 'Revisado' : 'Sin revisar'}</span>}</h3>
      {q.isPending && <p className="tar-gris">Leyendo…</p>}
      {q.isError && <p className="tar-error" role="alert">{(q.error as Error).message}</p>}
      {q.isSuccess && !cerrada && !e && <>
        <p>Un enlace para que conteste unas preguntas y suba su documentación desde el móvil, sin contraseña.</p>
        <button type="button" className="tar-boton" disabled={ocupado} onClick={() => crear(false)}><Link2 size={14} aria-hidden />Crear su enlace</button>
      </>}
      {q.isSuccess && !cerrada && e && <>
        <p data-tono={vale ? undefined : 'falta'}>{e.bloqueado_at ? 'Su enlace se ha bloqueado: han fallado cinco veces los cuatro caracteres del DNI. Haz otro.' : e.caducado ? `Su enlace caducó el ${dia(e.caduca_at)}.`
          : `${e.abierto_at ? `Lo abrió el ${dia(e.abierto_at)}` : 'Aún no lo ha abierto'}. Vale hasta el ${dia(e.caduca_at)}.`}</p>
        {vale && <details><summary>Ver el mensaje</summary><p className="mesa-mensaje">{mensajeParaCliente(url!, ejercicio, e.caduca_at)}</p></details>}
        <div className="mesa-botones">
          {vale && <>
            <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await copiar(mensajeParaCliente(url!, ejercicio, e.caduca_at)); return `Copiado el mensaje para ${nombreDe(r)}. Pégalo donde le escribas.` })}><Copy size={14} aria-hidden />Copiar el mensaje</button>
            <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await copiar(url!); return `Copiado el enlace de ${nombreDe(r)}.` })}>Solo el enlace</button>
          </>}
          {!vale && <button type="button" className="tar-boton" disabled={ocupado} onClick={() => crear(true)}>Hacer otro enlace</button>}
        </div>
        {vale && (otro ? <div className="mesa-botones"><span>El de ahora dejará de abrir. Lo contestado se queda.</span>
          <button type="button" className="tar-boton" disabled={ocupado} onClick={() => crear(true)}>Hacer otro</button>
          <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await api.anularEnlace(r.id); setOtro(false); return `El enlace de ${nombreDe(r)} ya no abre.` })}>Solo anularlo</button>
          <button type="button" className="tar-boton" onClick={() => setOtro(false)}>No</button></div>
          : <button type="button" className="tar-enlace" onClick={() => setOtro(true)}>Cambiar o anular el enlace</button>)}
      </>}

      {x && !x.enviado_at && <p className="tar-gris">Ha empezado a contestar y aún no lo ha enviado.</p>}
      {x?.enviado_at && <>
        <p><b>Contestado el {dia(x.enviado_at)}</b></p>
        <dl>{loContestado(x.respuestas).map((l) => <div key={l.que}><dt>{l.que}</dt><dd>{l.dice}</dd></div>)}</dl>
      </>}
      {papeles.length > 0 && <>
        <p><b>{papeles.length === 1 ? '1 documento' : `${papeles.length} documentos`}</b></p>
        <ul>{papeles.map((p) => <li key={p.id} data-nuevo={!p.visto_at}><button type="button" disabled={ocupado} onClick={() => abrir(p)} aria-label={`Abrir ${p.nombre}`}><FileText size={15} aria-hidden /><span>{p.nombre}<small>{TITULO_PAPEL[p.pregunta] ?? 'Otros documentos'} · {p.visto_at ? 'ya abierto' : 'sin abrir'}</small></span></button></li>)}</ul>
      </>}
      {x?.enviado_at && !cerrada && (x.revisado_at
        ? <button type="button" className="tar-enlace" disabled={ocupado} onClick={() => void hacer(async () => { await api.revisarRespuesta(r.id, x.enviado_at!, false); return `Lo de ${nombreDe(r)} vuelve a estar sin revisar.` })}>Volver a revisarlo</button>
        : <button type="button" className="tar-boton principal" disabled={ocupado} onClick={() => void hacer(async () => { alPasar(await api.leerFamilia(cuenta, r.id), q.data!) })}>Revisar y pasar a la renta</button>)}
    </section>
  )
}

export function PasarALaRenta({ nombre, ejercicio, personas, e, alGuardar, cerrar }: { nombre: string; ejercicio: number; personas: PersonaRenta[]; e: EnlaceRenta; alGuardar: (ps: PersonaRenta[] | null) => Promise<string | null>; cerrar: () => void }) {
  const [p] = useState(() => pasarALaRenta(personas, e.respuesta?.respuestas, ejercicio))
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const enviar = async () => {
    if (ocupado) return
    setError(null); setOcupado(true)
    const fallo = await alGuardar(p.cambios.length ? p.personas : null)
    if (fallo) { setError(fallo); setOcupado(false) }
  }
  return (
    <div className="tn-velo" onMouseDown={(x) => { if (x.target === x.currentTarget) cerrar() }} onKeyDown={(x) => { x.stopPropagation(); if (x.key === 'Escape') cerrar() }}>
      <form className="tn mesa-abrir mesa-pasar" role="dialog" tabIndex={-1} aria-modal="true" aria-label={`Lo que ha mandado ${nombre}`} onSubmit={(x) => { x.preventDefault(); void enviar() }}>
        <header><h2>Lo que ha mandado {nombre}</h2><button type="button" autoFocus className="tar-icono tf-cuadro" aria-label="Cerrar sin guardar" onClick={cerrar}><X size={16} /></button></header>
        <h3>Se apunta en la renta</h3>
        {p.cambios.length ? <ul>{p.cambios.map((c) => <li key={c}>{c}</li>)}</ul> : <p className="tar-gris">Nada nuevo: lo que dice ya está apuntado o lleva documentos.</p>}
        {p.aMano.length > 0 && <><h3>Queda para ti</h3><ul>{p.aMano.map((c) => <li key={c}>{c}</li>)}</ul></>}
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer><button type="submit" className="tar-boton principal" disabled={ocupado}>{ocupado ? 'Guardando…' : p.cambios.length ? 'Apuntarlo y dar por revisado' : 'Dar por revisado'}</button></footer>
      </form>
    </div>
  )
}
