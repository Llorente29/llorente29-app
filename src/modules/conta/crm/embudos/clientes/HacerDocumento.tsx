// src/modules/conta/crm/embudos/clientes/HacerDocumento.tsx
//
// EMB9 · Un documento desde la ficha: se elige la plantilla, sale rellena con lo que ya se sabe, se retoca si hace falta y se guarda en PDF en
// sus Documentos. De ahí se puede mandar a firmar. Aquí no se manda nada a nadie.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PenLine, X } from 'lucide-react'
import * as tareas from '@/modules/conta/crm/tareas/api'
import type { ArchivoAdjunto } from '@/modules/conta/crm/tareas/modelo'
import type { Hacer } from '../PanelEmbudo'
import * as api from './api'
import { nombreArchivo, rellenar, valoresDe, type HojaDoc } from './documento'
import type { Campo, TarjetaCliente } from './modelo'
import VistaDocumento from './VistaDocumento'

export default function HacerDocumento({ cuenta, t, campos, responsable, ocupado, hacer, cerrar, alFirmar, aPlantillas }: {
  cuenta: string; t: TarjetaCliente; campos: readonly Campo[]; responsable: string; ocupado: boolean; hacer: Hacer; cerrar: () => void
  /** Guardado y a firmar: abre el paso de mandarlo. */
  alFirmar: (a: ArchivoAdjunto) => void; aPlantillas: () => void
}) {
  const plantillasQ = useQuery({ queryKey: ['crm', cuenta, 'documento-plantillas'], queryFn: () => api.leerPlantillasDoc(cuenta) })
  const empresasQ = useQuery({ queryKey: ['crm', cuenta, 'documento-empresas'], queryFn: () => api.leerEmpresasDoc(cuenta), staleTime: 60_000 })
  const presupuestoQ = useQuery({ queryKey: ['crm', 'ficha', t.id, 'presupuesto-doc'], queryFn: () => api.leerPresupuestoDoc(t.id) })
  const [cual, setCual] = useState<string | null>(null)
  const [empresaId, setEmpresaId] = useState<string | null>(null)
  /** Retocado a mano: ya no cambia al elegir otra empresa. */
  const [retocado, setRetocado] = useState<string | null>(null)
  const [retocando, setRetocando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const plantillas = plantillasQ.data ?? [], empresas = empresasQ.data ?? []
  const plantilla = plantillas.find((x) => x.id === cual) ?? plantillas[0] ?? null
  // La que le ha mandado el presupuesto, si hay uno; si no, la primera.
  const empresa = empresas.find((x) => x.id === empresaId) ?? empresas.find((x) => x.id === presupuestoQ.data?.company_id) ?? empresas[0] ?? null
  const presupuesto = presupuestoQ.data ?? null, listo = plantillasQ.isSuccess && empresasQ.isSuccess && presupuestoQ.isSuccess
  const relleno = plantilla ? rellenar(plantilla.cuerpo, valoresDe({ t, campos, empresa, responsable, presupuesto, hoy: new Date() }), campos) : null
  const membreteQ = useQuery({ queryKey: ['crm', cuenta, 'documento-membrete', empresa?.id], queryFn: () => api.leerMembrete(cuenta, empresa!), enabled: !!empresa })
  const clienteQ = useQuery({ queryKey: ['crm', 'ficha', t.id, 'cliente-doc', t.ficha.actualizado_at], queryFn: () => api.leerClienteDoc(t.ficha) })
  const hoja: HojaDoc | null = membreteQ.data && clienteQ.data && plantilla ? { membrete: membreteQ.data, cliente: clienteQ.data, presupuesto, fecha: new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }), pie: `${plantilla.nombre} de ${clienteQ.data.nombre}` } : null
  // El recuadro del cliente lleva siempre su NIF, lo use o no el texto.
  const faltan = [...new Set([...(hoja && !hoja.cliente.nif ? ['NIF'] : []), ...(relleno?.faltan ?? [])])]
  const texto = retocado ?? relleno?.texto ?? ''
  const fallo = plantillasQ.error ?? empresasQ.error ?? presupuestoQ.error ?? membreteQ.error ?? clienteQ.error

  const guardar = async (firmar: boolean) => {
    if (!plantilla || !hoja) return
    if (!texto.trim()) return setError('El documento está vacío.')
    setError(null)
    let dicho: string | null = null, archivo: ArchivoAdjunto | null = null
    const nombre = nombreArchivo(plantilla.nombre, t.nombre)
    const ok = await hacer(async () => {
      try {
        const { hacerPdf } = await import('./documentoPdf')
        const id = await tareas.subirArchivo(cuenta, 'registro', t.id, new File([hacerPdf(texto, hoja)], nombre, { type: 'application/pdf' }))
        if (firmar) archivo = (await tareas.leerArchivos('registro', t.id)).find((a) => a.id === id) ?? null
        return `«${nombre}» está en los documentos de ${t.nombre}.`
      } catch (e) { dicho = (e as Error).message; throw e }
    })
    if (!ok) return setError(dicho ?? 'No se ha guardado. Vuelve a intentarlo.')
    if (firmar && archivo) alFirmar(archivo); else cerrar()
  }

  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && retocado === null) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' && retocado === null) cerrar() }}>
      <div className="tn pre doc" role="dialog" aria-modal="true" aria-label={`Documento para ${t.nombre}`}>
        <header><h2>Documento para {t.nombre}</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin guardar" onClick={cerrar}><X size={16} /></button></header>
        {fallo ? <div className="tar-aviso" data-tono="falta" role="alert">{fallo.message}</div> : !listo || (plantilla && !hoja && empresa) ? <p className="tar-gris">Rellenando…</p> : !empresa ? <div className="tar-aviso" data-tono="falta">Tu despacho no tiene ninguna empresa en Sumied con la que hacer el documento.</div> : !plantilla ? <>
          <p>Aún no hay ninguna plantilla. Escribe una vez tu hoja de encargo y se rellenará sola con los datos de cada cliente.</p>
          <footer><button type="button" className="tar-boton principal" autoFocus onClick={aPlantillas}>Ir a Plantillas</button></footer>
        </> : <>
          <div className="tn-dos">
            <label className="tn-campo"><span>Plantilla</span><select autoFocus className="tar-select" value={plantilla.id} disabled={retocado !== null} onChange={(e) => { setCual(e.target.value); setError(null) }}>{plantillas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>
            {empresas.length > 1 && <label className="tn-campo"><span>Empresa</span><select className="tar-select" value={empresa?.id ?? ''} disabled={retocado !== null} onChange={(e) => setEmpresaId(e.target.value)}>{empresas.map((e) => <option key={e.id} value={e.id}>{e.trade_name || e.legal_name}</option>)}</select></label>}
          </div>
          {retocado === null && faltan.length > 0 && <div className="tar-aviso" data-tono="duda" role="status">Falta en la ficha: {faltan.join(', ')}. Complétalo antes de mandarla: lo que falta sale en blanco o con una raya.</div>}
          {/^\s*\{firmas\}\s*$/im.test(texto) && !hoja!.membrete.firma?.imagen && <div className="tar-aviso" data-tono="duda" role="status">Falta la firma de {hoja!.membrete.nombre}: su hueco sale en blanco. <button type="button" className="tar-enlace" onClick={aPlantillas}>Ponerla en Plantillas</button></div>}
          {retocando ? <label className="tn-campo"><span>Texto. El cambio es solo para este documento</span><textarea autoFocus className="tar-input pre-texto" rows={18} maxLength={60000} value={texto} onChange={(e) => { setRetocado(e.target.value); setError(null) }} /></label>
            : <VistaDocumento texto={texto} hoja={hoja!} />}
          {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
          <footer>
            <span className="doc-botones">
              <button type="button" className="tar-boton" onClick={() => setRetocando(!retocando)}>{retocando ? 'Ver cómo queda' : 'Retocar el texto'}</button>
              {retocado !== null && <button type="button" className="tar-enlace" onClick={() => { setRetocado(null); setRetocando(false) }}>Volver a lo de la plantilla</button>}
            </span>
            <span className="doc-botones">
              <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void guardar(false)}>{ocupado ? 'Guardando…' : 'Guardar el PDF'}</button>
              <button type="button" className="tar-boton principal" disabled={ocupado} onClick={() => void guardar(true)}><PenLine size={14} aria-hidden />Guardar y mandar a firmar</button>
            </span>
          </footer>
        </>}
      </div>
    </div>
  )
}
