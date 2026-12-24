// src/modules/conta/crm/embudos/clientes/MandarPresupuesto.tsx
//
// EMB5 · Mandar un presupuesto desde la ficha, en dos pasos: qué se presupuesta y cómo se paga; y el mensaje entero, tal y como
// le va a llegar, que se puede retocar. EMB9 · Con uno o varios servicios, de la tarifa o escritos a mano (LineasPresupuesto). No sale nada hasta el último botón, y lo pulsa siempre una persona (regla 8).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, X } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { urlPago } from '@/modules/conta/crm/suspension/modelo'
import type { Hacer } from '../PanelEmbudo'
import type { PasoEmbudo } from '../modelo'
import * as api from './api'
import LineasPresupuesto from './LineasPresupuesto'
import { conceptoDe, filaNueva, fraseDespues, leerFilas, type FilaLinea, type LineaPresupuesto } from './lineas'
import { eur, leerImporte, type Campo, type TarjetaCliente } from './modelo'
import { PorDonde } from './PorDonde'
import { usePorDonde } from './usePorDonde'
import { conQue, formaDe, ibanSeparado, mensajeDe, pasoPropuesto, porDonde, propuesta, puedeCobrar, type Forma } from './presupuesto'

export default function MandarPresupuesto({ cuenta, t, pasos, campos, conversaciones, hayOtro, ocupado, hacer, cerrar }: {
  cuenta: string; t: TarjetaCliente; pasos: readonly PasoEmbudo[]; campos: readonly Campo[]; conversaciones: api.ConversacionDeFicha[] | undefined
  /** Ya hay uno enviado sin pagar: el nuevo lo sustituye, y se avisa antes. */
  hayOtro: boolean; ocupado: boolean; hacer: Hacer; cerrar: () => void
}) {
  const formasQ = useQuery({ queryKey: ['crm', cuenta, 'presupuesto-formas'], queryFn: () => api.leerFormas(cuenta), staleTime: 60_000 })
  const [inicio] = useState(() => propuesta(t, campos))
  const tarifaQ = useQuery({ queryKey: ['crm', cuenta, 'presupuesto-tarifa'], queryFn: () => api.leerTarifa(cuenta), staleTime: 60_000 })
  // El importe de la ficha ya lleva el IVA: así se propone.
  const [filas, setFilas] = useState<FilaLinea[]>(() => [filaNueva(1, { nombre: inicio.concepto, precio: inicio.importe })])
  const [titulo, setTitulo] = useState<string | null>(null)
  const [empresaId, setEmpresaId] = useState<string | null>(null)
  const [formaElegida, setForma] = useState<Forma | null>(null)
  const [mensaje, setMensaje] = useState<{ id: string; asunto: string; texto: string; cent: number; lineas: LineaPresupuesto[] } | null>(null)
  const [paso, setPaso] = useState(() => pasoPropuesto(pasos, t.paso))
  const [error, setError] = useState<string | null>(null)
  const [preparando, setPreparando] = useState(false)

  const empresas = formasQ.data ?? []
  // Se propone solo la primera, la del despacho: si no puede cobrar, se elige; nunca otra por su cuenta.
  const empresa = empresas.find((e) => e.id === empresaId) ?? empresas.slice(0, 1).find(puedeCobrar) ?? null
  const forma = empresa ? (formaElegida === 'enlace' && empresa.enlace ? 'enlace' : formaElegida === 'transferencia' && empresa.iban ? 'transferencia' : formaDe(empresa)) : null
  const via = usePorDonde(t.id, conversaciones), { elegidos, listos } = via

  const concepto = (filas.length > 1 && titulo?.trim()) || conceptoDe(filas.map((f) => f.nombre))
  const leidas = leerFilas(filas, leerImporte), despues = 'lineas' in leidas ? fraseDespues(leidas.lineas, eur) : null

  const preparar = async () => {
    const l = leerFilas(filas, leerImporte)
    if ('mal' in l) return setError(l.mal)
    if (!empresa || !forma) return
    setError(null); setPreparando(true)
    try {
      const p = await api.prepararPresupuesto(t.id, empresa.id, concepto, l.lineas, forma)
      setMensaje({ id: p.id, cent: p.importe_cent, lineas: l.lineas, ...mensajeDe({ empresa, concepto, cent: p.importe_cent, lineas: l.lineas, preparado: p, url: urlPago(window.location.origin, p.enlace) }) })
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

  const cabecera = mensaje ? `Esto le llega a ${t.nombre}` : `Presupuesto para ${t.nombre}`
  const ajustes = <Link className="tar-enlace" to={rutaConta('ajustes/pagos')}>Ajustes, en Formas de pago y TPV</Link>
  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !mensaje) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn pre" data-ancho={!mensaje} role="dialog" aria-modal="true" aria-label={cabecera} onSubmit={(e) => { e.preventDefault(); if (!ocupado && !preparando) void (mensaje ? mandar() : preparar()) }}>
        <header><h2>{cabecera}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin mandar nada" onClick={cerrar}><X size={16} /></button></header>
        {!mensaje ? <>
          <LineasPresupuesto filas={filas} poner={(f) => { setFilas(f); setError(null) }} tarifa={tarifaQ.data?.find((x) => x.empresa_id === empresa?.id) ?? null}
            leyendo={tarifaQ.isPending || formasQ.isPending} fallo={tarifaQ.isError} reintentar={() => void tarifaQ.refetch()} />
          <div className="pre-lin-total"><span>Total, IVA incluido{despues && <small>{despues}</small>}</span><b>{'cent' in leidas ? eur(leidas.cent) : '—'}</b></div>
          {(filas.length > 1 || empresas.length > 1) && <div className="tn-dos">
            {filas.length > 1 && <label className="tn-campo"><span>Cómo se llama</span><input className="tar-input" maxLength={200} value={titulo ?? conceptoDe(filas.map((f) => f.nombre))} onChange={(e) => setTitulo(e.target.value)} /></label>}
            {empresas.length > 1 && <label className="tn-campo"><span>Lo cobra</span><select className="tar-select" value={empresa?.id ?? ''} onChange={(e) => { setEmpresaId(e.target.value); setForma(null) }}>
              {!empresa && <option value="">Elegir</option>}{empresas.map((e) => <option key={e.id} value={e.id} disabled={!puedeCobrar(e)}>{e.nombre}{puedeCobrar(e) ? '' : ' (sin forma de cobro)'}</option>)}</select></label>}
          </div>}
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
          <PorDonde via={via} alCambiar={() => setError(null)} />
          {elegidos.includes('correo') && <label className="tn-campo"><span>Asunto del correo</span><input className="tar-input" maxLength={200} value={mensaje.asunto} onChange={(e) => setMensaje({ ...mensaje, asunto: e.target.value })} /></label>}
          <label className="tn-campo"><span>Mensaje</span><textarea className="tar-input pre-texto" rows={17} maxLength={4000} value={mensaje.texto} onChange={(e) => { setMensaje({ ...mensaje, texto: e.target.value }); setError(null) }} /></label>
          <label className="tn-campo"><span>Después, pasar a</span><select className="tar-select" value={paso} onChange={(e) => setPaso(e.target.value)}>
            <option value="">Se queda en «{t.paso.nombre}»</option>{pasos.filter((p) => !p.cierre && p.id !== t.paso.id && p.id !== 'sin-paso').map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
        </>}
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer>
          {mensaje && <button type="button" className="tar-boton" disabled={ocupado} onClick={() => { setMensaje(null); setError(null) }}><ArrowLeft size={14} aria-hidden />Cambiar el presupuesto</button>}
          {mensaje ? <button type="submit" className="tar-boton principal" disabled={ocupado || !listos}>{ocupado ? 'Mandando…' : `Mandar presupuesto de ${eur(mensaje.cent)}`}</button>
            : <button type="submit" className="tar-boton principal" disabled={preparando || !empresa}>{preparando ? 'Un momento…' : 'Ver el mensaje'}</button>}
        </footer>
      </form>
    </div>
  )
}
