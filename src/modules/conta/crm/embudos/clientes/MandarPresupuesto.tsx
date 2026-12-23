// src/modules/conta/crm/embudos/clientes/MandarPresupuesto.tsx
//
// EMB5 · Mandar un presupuesto desde la ficha, en dos pasos: qué se presupuesta y cómo se paga; y el mensaje entero, tal y como
// le va a llegar, que se puede retocar. No sale nada hasta el último botón, y lo pulsa siempre una persona (regla 8).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, X } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { leerDestinoRespuesta } from '@/modules/conta/crm/tareas/api'
import { urlPago } from '@/modules/conta/crm/suspension/modelo'
import type { Hacer } from '../PanelEmbudo'
import type { PasoEmbudo } from '../modelo'
import * as api from './api'
import { dejaWhatsApp, eur, leerImporte, type Campo, type TarjetaCliente } from './modelo'
import { conQue, formaDe, ibanSeparado, mensajeDe, pasoPropuesto, porDonde, propuesta, puedeCobrar, type Forma } from './presupuesto'

type Canal = 'correo' | 'whatsapp'

export default function MandarPresupuesto({ cuenta, t, pasos, campos, conversaciones, hayOtro, ocupado, hacer, cerrar }: {
  cuenta: string; t: TarjetaCliente; pasos: readonly PasoEmbudo[]; campos: readonly Campo[]; conversaciones: api.ConversacionDeFicha[] | undefined
  /** Ya hay uno enviado sin pagar: el nuevo lo sustituye, y se avisa antes. */
  hayOtro: boolean; ocupado: boolean; hacer: Hacer; cerrar: () => void
}) {
  const formasQ = useQuery({ queryKey: ['crm', cuenta, 'presupuesto-formas'], queryFn: () => api.leerFormas(cuenta), staleTime: 60_000 })
  const destinoQ = useQuery({ queryKey: ['crm', 'ficha', t.id, 'destino-correo'], queryFn: () => leerDestinoRespuesta(t.id) })
  const [inicio] = useState(() => propuesta(t, campos))
  const [concepto, setConcepto] = useState(inicio.concepto)
  const [importe, setImporte] = useState(inicio.importe)
  const [empresaId, setEmpresaId] = useState<string | null>(null)
  const [formaElegida, setForma] = useState<Forma | null>(null)
  const [mensaje, setMensaje] = useState<{ id: string; asunto: string; texto: string; cent: number } | null>(null)
  const [canales, setCanales] = useState<readonly Canal[] | null>(null)
  const [paso, setPaso] = useState(() => pasoPropuesto(pasos, t.paso))
  const [error, setError] = useState<string | null>(null)
  const [preparando, setPreparando] = useState(false)

  const empresas = formasQ.data ?? []
  const empresa = empresas.find((e) => e.id === empresaId) ?? empresas.find(puedeCobrar) ?? null
  const forma = empresa ? (formaElegida === 'enlace' && empresa.enlace ? 'enlace' : formaElegida === 'transferencia' && empresa.iban ? 'transferencia' : formaDe(empresa)) : null
  const destino = destinoQ.data
  const wa = (conversaciones ?? []).filter((c) => c.canal === 'whatsapp').sort((a, b) => (b.ultima_entrada_at ?? '').localeCompare(a.ultima_entrada_at ?? ''))[0]
  const porque: Record<Canal, string | null> = {
    correo: destino?.contacto ? (destino.puedes ? null : 'Esa conversación la lleva otra persona.') : 'Falta su correo en la ficha.',
    whatsapp: dejaWhatsApp(wa?.ultima_entrada_at, new Date()) ? null : wa?.ultima_entrada_at ? 'Han pasado más de 24 horas desde su último mensaje.' : 'Aún no te ha escrito por WhatsApp.',
  }
  const elegidos = (canales ?? (porque.correo ? (porque.whatsapp ? [] : ['whatsapp']) : ['correo'])) as readonly Canal[]
  const listos = destinoQ.isFetched && conversaciones !== undefined

  const preparar = async () => {
    const n = leerImporte(importe)
    if (!concepto.trim()) return setError('Escribe qué se presupuesta.')
    if (n === null || Number.isNaN(n) || n < 0.5) return setError('Escribe el importe, por ejemplo 60 o 48,40.')
    if (n > 100_000) return setError('El importe no puede pasar de 100.000 €.')
    if (!empresa || !forma) return
    setError(null); setPreparando(true)
    try {
      const cent = Math.round(n * 100)
      const p = await api.prepararPresupuesto(t.id, empresa.id, concepto.trim(), cent, forma)
      setMensaje({ id: p.id, cent, ...mensajeDe({ empresa, concepto: concepto.trim(), cent, preparado: p, url: p.token ? urlPago(window.location.origin, p.token) : null }) })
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
        const r = await api.mandarPresupuesto(mensaje.id, elegidos, mensaje.asunto, mensaje.texto, paso || null)
        const nombrePaso = pasos.find((p) => p.id === paso)?.nombre
        return `Presupuesto de ${eur(mensaje.cent)} en camino a ${t.nombre}, por ${porDonde(elegidos)}.${r.no_pasa ? ` No ha pasado a «${nombrePaso}»: ${r.no_pasa}` : nombrePaso ? ` Está ahora en «${nombrePaso}».` : ''}`
      } catch (e) { fallo = (e as Error).message; throw e }
    })
    if (ok) cerrar(); else setError(fallo ?? 'No se ha mandado. Vuelve a intentarlo.')
  }

  const titulo = mensaje ? `Esto le llega a ${t.nombre}` : `Presupuesto para ${t.nombre}`
  const ajustes = <Link className="tar-enlace" to={rutaConta('ajustes/pagos')}>Ajustes, en Formas de pago y TPV</Link>
  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !mensaje) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn pre" role="dialog" aria-modal="true" aria-label={titulo} onSubmit={(e) => { e.preventDefault(); if (!ocupado && !preparando) void (mensaje ? mandar() : preparar()) }}>
        <header><h2>{titulo}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin mandar nada" onClick={cerrar}><X size={16} /></button></header>
        {!mensaje ? <>
          <label className="tn-campo"><span>Qué se presupuesta</span><input autoFocus className="tar-input" maxLength={200} value={concepto} onChange={(e) => { setConcepto(e.target.value); setError(null) }} /></label>
          <div className="tn-dos">
            <label className="tn-campo"><span>Importe en euros, IVA incluido</span><input className="tar-input" inputMode="decimal" maxLength={12} value={importe} onChange={(e) => { setImporte(e.target.value); setError(null) }} /></label>
            {empresas.length > 1 && <label className="tn-campo"><span>Lo cobra</span><select className="tar-select" value={empresa?.id ?? ''} onChange={(e) => { setEmpresaId(e.target.value); setForma(null) }}>
              {!empresa && <option value="">Elegir</option>}{empresas.map((e) => <option key={e.id} value={e.id} disabled={!puedeCobrar(e)}>{e.nombre}{puedeCobrar(e) ? '' : ' (sin forma de cobro)'}</option>)}</select></label>}
          </div>
          {formasQ.isPending && <p className="tar-gris">Mirando cómo se puede cobrar…</p>}
          {formasQ.isError && <div className="tar-aviso" data-tono="falta" role="alert">No se ha podido mirar cómo cobra tu despacho. <button type="button" className="tar-enlace" onClick={() => void formasQ.refetch()}>Volver a intentarlo</button></div>}
          {formasQ.isSuccess && !empresa && <div className="tar-aviso" data-tono="falta">Ninguna empresa puede cobrar todavía: hace falta el cobro con tarjeta por enlace o un banco con su IBAN. Se pone en {ajustes}.</div>}
          {empresa && forma && (
            <fieldset className="ped-motivos"><legend>Cómo lo paga</legend>
              <label data-puesto={forma === 'enlace'} data-apagado={!empresa.enlace}><input type="radio" name="forma" checked={forma === 'enlace'} disabled={!empresa.enlace} onChange={() => setForma('enlace')} />
                <span>{empresa.enlace ? `Enlace de pago, con ${conQue(empresa.metodos)}` : 'Enlace de pago'}<small>{empresa.enlace ? 'Al pagar, Sumied lo apunta solo.' : 'El cobro con tarjeta por enlace está apagado. Se enciende en Ajustes, en Formas de pago y TPV.'}</small></span></label>
              <label data-puesto={forma === 'transferencia'} data-apagado={!empresa.iban}><input type="radio" name="forma" checked={forma === 'transferencia'} disabled={!empresa.iban} onChange={() => setForma('transferencia')} />
                <span>Transferencia<small>{empresa.iban ? `A ${ibanSeparado(empresa.iban)}. Cuando llegue, la marcas como pagada.` : 'Falta un banco con su IBAN.'}</small></span></label>
            </fieldset>
          )}
          {hayOtro && <div className="tar-aviso" data-tono="accion">Ya tiene un presupuesto sin pagar. Al mandar este, el anterior deja de valer.</div>}
        </> : <>
          <fieldset className="pre-canales"><legend>Por dónde</legend>
            {(['correo', 'whatsapp'] as const).map((c) => (
              <label key={c} data-puesto={elegidos.includes(c)} data-apagado={!!porque[c]}><input type="checkbox" checked={elegidos.includes(c)} disabled={!!porque[c]} onChange={(e) => { setCanales(e.target.checked ? [...elegidos, c] : elegidos.filter((x) => x !== c)); setError(null) }} />
                <span>{c === 'correo' ? 'Correo' : 'WhatsApp'}<small>{listos ? porque[c] ?? (c === 'correo' ? destino!.contacto : wa!.contacto) : 'Un momento…'}</small></span></label>
            ))}</fieldset>
          {elegidos.includes('correo') && <label className="tn-campo"><span>Asunto del correo</span><input className="tar-input" maxLength={200} value={mensaje.asunto} onChange={(e) => setMensaje({ ...mensaje, asunto: e.target.value })} /></label>}
          <label className="tn-campo"><span>Mensaje</span><textarea className="tar-input pre-texto" rows={17} maxLength={4000} value={mensaje.texto} onChange={(e) => { setMensaje({ ...mensaje, texto: e.target.value }); setError(null) }} /></label>
          <label className="tn-campo"><span>Después, pasar a</span><select className="tar-select" value={paso} onChange={(e) => setPaso(e.target.value)}>
            <option value="">Se queda en «{t.paso.nombre}»</option>{pasos.filter((p) => !p.cierre && p.id !== t.paso.id && p.id !== 'sin-paso').map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
        </>}
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer>
          {mensaje && <button type="button" className="tar-boton" disabled={ocupado} onClick={() => { setMensaje(null); setError(null) }}><ArrowLeft size={14} aria-hidden />Cambiar el importe</button>}
          {mensaje ? <button type="submit" className="tar-boton principal" disabled={ocupado || !listos}>{ocupado ? 'Mandando…' : `Mandar presupuesto de ${eur(mensaje.cent)}`}</button>
            : <button type="submit" className="tar-boton principal" disabled={preparando || !empresa}>{preparando ? 'Un momento…' : 'Ver el mensaje'}</button>}
        </footer>
      </form>
    </div>
  )
}
