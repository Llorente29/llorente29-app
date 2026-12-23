// src/modules/conta/crm/embudos/clientes/MandarFirma.tsx
//
// EMB7 · Mandar a firmar un PDF de la ficha, en dos pasos: qué es y quién lo manda; y el mensaje entero, tal y como le va a llegar.
// No sale nada hasta el último botón, y lo pulsa siempre una persona (regla 8).
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, X } from 'lucide-react'
import type { ArchivoAdjunto } from '@/modules/conta/crm/tareas/modelo'
import type { Hacer } from '../PanelEmbudo'
import type { PasoEmbudo } from '../modelo'
import * as api from './api'
import { mensajeFirma, pasoAlFirmar, tituloDe, urlFirma } from './firma'
import type { TarjetaCliente } from './modelo'
import { PorDonde } from './PorDonde'
import { usePorDonde } from './usePorDonde'
import { porDonde } from './presupuesto'

export default function MandarFirma({ cuenta, t, archivo, pasos, conversaciones, hayOtro, ocupado, hacer, cerrar }: {
  cuenta: string; t: TarjetaCliente; archivo: ArchivoAdjunto; pasos: readonly PasoEmbudo[]; conversaciones: api.ConversacionDeFicha[] | undefined
  /** Ese documento ya está mandado y sin firmar: el enlace de antes deja de valer, y se avisa antes. */
  hayOtro: boolean; ocupado: boolean; hacer: Hacer; cerrar: () => void
}) {
  const empresasQ = useQuery({ queryKey: ['crm', cuenta, 'presupuesto-formas'], queryFn: () => api.leerFormas(cuenta), staleTime: 60_000 })
  const [titulo, setTitulo] = useState(() => tituloDe(archivo.nombre))
  const [empresaId, setEmpresaId] = useState<string | null>(null)
  const [mensaje, setMensaje] = useState<{ id: string; asunto: string; texto: string } | null>(null)
  const [paso, setPaso] = useState(() => pasoAlFirmar(pasos, t.paso))
  const [error, setError] = useState<string | null>(null)
  const [preparando, setPreparando] = useState(false)
  const via = usePorDonde(t.id, conversaciones), { elegidos, listos } = via
  const empresas = empresasQ.data ?? [], empresa = empresas.find((e) => e.id === empresaId) ?? empresas[0]

  const preparar = async () => {
    if (!titulo.trim()) return setError('Escribe qué documento es.')
    if (!empresa) return
    setError(null); setPreparando(true)
    try {
      const p = await api.prepararFirma(archivo, empresa.id, titulo.trim())
      setMensaje({ id: p.id, ...mensajeFirma({ titulo: titulo.trim(), empresa: empresa.nombre, url: urlFirma(window.location.origin, p.token), caduca: p.caduca_at }) })
    } catch (e) { setError((e as Error).message) } finally { setPreparando(false) }
  }
  const mandar = async () => {
    if (!mensaje) return
    if (!elegidos.length) return setError('Elige por dónde se manda.')
    setError(null)
    // Si no sale, el porqué se dice en la propia ventana y lo escrito se queda.
    let fallo: string | null = null
    const ok = await hacer(async () => {
      try {
        await api.mandarFirma(mensaje.id, elegidos, mensaje.asunto, mensaje.texto, paso || null)
        return `«${titulo.trim()}» en camino a ${t.nombre}, por ${porDonde(elegidos)}. Te avisamos cuando lo firme.`
      } catch (e) { fallo = (e as Error).message; throw e }
    })
    if (ok) cerrar(); else setError(fallo ?? 'No se ha mandado. Vuelve a intentarlo.')
  }

  const nombre = mensaje ? `Esto le llega a ${t.nombre}` : `Mandar a firmar a ${t.nombre}`
  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !mensaje) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn pre" role="dialog" aria-modal="true" aria-label={nombre} onSubmit={(e) => { e.preventDefault(); if (!ocupado && !preparando) void (mensaje ? mandar() : preparar()) }}>
        <header><h2>{nombre}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin mandar nada" onClick={cerrar}><X size={16} /></button></header>
        {!mensaje ? <>
          <label className="tn-campo"><span>Qué documento es</span><input autoFocus className="tar-input" maxLength={200} value={titulo} onChange={(e) => { setTitulo(e.target.value); setError(null) }} /></label>
          {empresas.length > 1 && <label className="tn-campo"><span>Lo manda</span><select className="tar-select" value={empresa?.id ?? ''} onChange={(e) => setEmpresaId(e.target.value)}>
            {empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></label>}
          <p className="tar-gris">Se firma el archivo «{archivo.nombre}» tal y como está. Si también lo firma tu despacho, súbelo ya firmado por vosotros.</p>
          {empresasQ.isError && <div className="tar-aviso" data-tono="falta" role="alert">No se ha podido mirar qué empresa lo manda. <button type="button" className="tar-enlace" onClick={() => void empresasQ.refetch()}>Volver a intentarlo</button></div>}
          {empresasQ.isSuccess && !empresa && <div className="tar-aviso" data-tono="falta">Tu despacho no tiene ninguna empresa en Sumied que lo pueda mandar.</div>}
          {hayOtro && <div className="tar-aviso" data-tono="accion">Ya se lo mandaste y está sin firmar. Al mandar este, el enlace de antes deja de valer.</div>}
        </> : <>
          <PorDonde via={via} alCambiar={() => setError(null)} />
          {elegidos.includes('correo') && <label className="tn-campo"><span>Asunto del correo</span><input className="tar-input" maxLength={200} value={mensaje.asunto} onChange={(e) => setMensaje({ ...mensaje, asunto: e.target.value })} /></label>}
          <label className="tn-campo"><span>Mensaje</span><textarea className="tar-input pre-texto" rows={15} maxLength={4000} value={mensaje.texto} onChange={(e) => { setMensaje({ ...mensaje, texto: e.target.value }); setError(null) }} /></label>
          <label className="tn-campo"><span>Cuando lo firme, pasar a</span><select className="tar-select" value={paso} onChange={(e) => setPaso(e.target.value)}>
            <option value="">Se queda donde esté</option>{pasos.filter((p) => !p.cierre && p.orden > t.paso.orden && p.id !== 'sin-paso').map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
        </>}
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer>
          {mensaje && <button type="button" className="tar-boton" disabled={ocupado} onClick={() => { setMensaje(null); setError(null) }}><ArrowLeft size={14} aria-hidden />Volver</button>}
          {mensaje ? <button type="submit" className="tar-boton principal" disabled={ocupado || !listos}>{ocupado ? 'Mandando…' : 'Mandar a firmar'}</button>
            : <button type="submit" className="tar-boton principal" disabled={preparando || !empresa}>{preparando ? 'Un momento…' : 'Ver el mensaje'}</button>}
        </footer>
      </form>
    </div>
  )
}
