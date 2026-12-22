// IAN2 · «Entregas a cuenta» en Cobros y facturas de la ficha: apuntar lo que el cliente ha adelantado y cerrarlo cuando ya está en una
// factura (o si fue un error). No mueve facturas ni recibos: lo resta el correo de cobro pendiente que prepara la IA. Lo que pasa al
// pulsar se dice con contenido (regla 8) y cada intento lleva su clave: un doble clic no apunta dos veces.
import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Esqueleto, Tarjeta, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { apuntarEntrega, cerrarEntrega, useEntregas, VIAS_ENTREGA, type EntregaCuenta, type ViaEntrega } from '@/modules/conta/crm/clientes/ficha/datosEntregaCuenta'
import { centimosDe } from '@/modules/conta/crm/clientes/ficha/modeloCargoExtra'
import { claveNueva } from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'
import { eur2, fechaCorta } from '@/modules/conta/crm/clientes/ficha/modeloContratado'

export default function EntregasACuenta({ cuenta, partyId, empresa, hoy }: { cuenta: string; partyId: string; empresa: string | null; hoy: string }) {
  const qc = useQueryClient()
  const avisar = useAviso()
  const lista = useEntregas(cuenta, partyId)
  const clave = useRef(claveNueva())
  const [abierto, setAbierto] = useState(false)
  const [concepto, setConcepto] = useState('')
  const [importe, setImporte] = useState('')
  const [fecha, setFecha] = useState(hoy)
  const [via, setVia] = useState<ViaEntrega>('transferencia')
  const [elegida, setElegida] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  const empresas = lista.data?.empresas ?? []
  const abiertas = lista.data?.abiertas ?? []
  // La que ya le cobra; si no tiene, la única del despacho; si hay varias, se pregunta.
  const suya = elegida || empresa || (empresas.length === 1 ? empresas[0].id : '')
  const cent = centimosDe(importe)
  const puede = !!suya && concepto.trim() !== '' && cent != null && fecha !== '' && fecha <= hoy && !ocupado
  const nombreDe = (id: string) => empresas.find((x) => x.id === id)?.nombre
  const refrescar = () => qc.invalidateQueries({ queryKey: ['ficha-entregas-cuenta', cuenta, partyId] })

  const guardar = async () => {
    if (!puede || cent == null) return
    setOcupado(true); setFallo(null)
    try {
      const r = await apuntarEntrega({ empresa: suya, partyId, concepto: concepto.trim(), fecha, cent, via, clave: clave.current })
      avisar(r.frase)
      clave.current = claveNueva()
      setConcepto(''); setImporte(''); setFecha(hoy); setAbierto(false)
      await refrescar()
    } catch (e) {
      setFallo(`No se ha apuntado la entrega: ${(e as Error).message}`)
    } finally { setOcupado(false) }
  }
  const cerrar = async (e: EntregaCuenta, como: 'descontada' | 'error') => {
    const pregunta = como === 'descontada'
      ? `¿Los ${eur2(e.cent)} de «${e.concepto}» ya están descontados en una factura o en un recibo? Dejarán de restarse en el correo de cobro.`
      : `¿Quitar la entrega de ${eur2(e.cent)} de «${e.concepto}» porque fue un error?`
    if (ocupado || !window.confirm(pregunta)) return
    setOcupado(true)
    try { avisar((await cerrarEntrega(e, como)).frase); await refrescar() } catch (x) { avisar(`No se ha podido cambiar: ${(x as Error).message}`, { mal: true }) } finally { setOcupado(false) }
  }

  return (
    <Tarjeta titulo="Entregas a cuenta" sub={abiertas.length > 0 ? eur2(abiertas.reduce((t, e) => t + e.cent, 0)) : undefined}>
      <p className="fc-tenue">Lo que ha adelantado y aún no está en una factura ni en un recibo. El correo de cobro pendiente lo resta.</p>
      {lista.isLoading && <Esqueleto filas={2} etiqueta="Cargando las entregas a cuenta…" />}
      {lista.isError && <p className="eq-error" role="alert">{(lista.error as Error).message}</p>}
      {abiertas.length > 0 && (
        <ul className="fc-entregas" aria-label="Entregas a cuenta">
          {abiertas.map((e) => (
            <li key={e.id}>
              <span><b>{eur2(e.cent)}</b> · {e.concepto} · {fechaCorta(e.fecha)}, {VIAS_ENTREGA.find((v) => v.id === e.via)?.texto}{empresas.length > 1 && nombreDe(e.empresaId) ? ` · a ${nombreDe(e.empresaId)}` : ''}{e.por ? <span className="fc-serv-detalle"> · lo apuntó {e.por}</span> : null}</span>
              <span className="fc-entregas-botones">
                <button type="button" className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => void cerrar(e, 'descontada')}>Ya está descontada</button>
                <button type="button" className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => void cerrar(e, 'error')}>Quitar</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!abierto && <button type="button" className="eq-boton eq-boton-chico" disabled={!lista.data} onClick={() => setAbierto(true)}><Plus size={13} aria-hidden /> Apuntar entrega</button>}
      {abierto && (
        <form className="fc-entregas-form" aria-label="Apuntar una entrega a cuenta" onSubmit={(e) => { e.preventDefault(); void guardar() }}>
          <label className="fc-entregas-ancho">A cuenta de<input className="fc-esc-campo" value={concepto} maxLength={200} onChange={(e) => setConcepto(e.target.value)} placeholder="Constitución de la sociedad" autoFocus /></label>
          <label>Importe (€)<input className="fc-esc-campo" inputMode="decimal" value={importe} onChange={(e) => setImporte(e.target.value)} placeholder="300,00" /></label>
          <label>Día<input className="fc-esc-campo" type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} /></label>
          <label>Cómo lo pagó<select className="fc-esc-campo" value={via} onChange={(e) => setVia(e.target.value as ViaEntrega)}>{VIAS_ENTREGA.map((v) => <option key={v.id} value={v.id}>{v.texto}</option>)}</select></label>
          {empresas.length > 1 && (
            <label>A qué empresa<select className="fc-esc-campo" value={suya} onChange={(e) => setElegida(e.target.value)}><option value="">Elige…</option>{empresas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>
          )}
          {importe.trim() !== '' && cent == null && <p className="eq-error fc-entregas-ancho" role="alert">El importe no se entiende. Escríbelo como 300 o 300,50.</p>}
          {fallo && <p className="eq-error fc-entregas-ancho" role="alert">{fallo}</p>}
          <div className="fc-entregas-ancho fc-entregas-botones">
            <button type="submit" className="eq-boton" disabled={!puede}>{ocupado ? 'Apuntando…' : cent != null ? `Apuntar ${eur2(cent)}` : 'Apuntar entrega'}</button>
            <button type="button" className="eq-boton" disabled={ocupado} onClick={() => { setAbierto(false); setFallo(null) }}>Cancelar</button>
          </div>
        </form>
      )}
    </Tarjeta>
  )
}
