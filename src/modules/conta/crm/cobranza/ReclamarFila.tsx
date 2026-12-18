// src/modules/conta/crm/cobranza/ReclamarFila.tsx
//
// CBV3 · Cobranza viva · «Reclamar» desde la fila: el diálogo previo y el envío. La carta sale con el sistema de avisos de
// Facturación › Recibos y cobros (conta-recobro-enviar, la de «Reclamar ahora»), con la sesión de quien pulsa y un recibo
// cada vez; la base decide qué aviso, el calendario, «nunca dos el mismo día», el Gmail y la plantilla. Aquí solo se dice
// antes qué saldría (a quién, por cuánto, qué aviso) y después lo que contestó el envío, tal cual (regla 8).
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CheckCircle2, ExternalLink, Info, Loader2, Mail, X, XCircle } from 'lucide-react'
import { rutaRecibosCobros } from '@/config/navegacion'
import { leerParaReclamar, reclamar } from '@/modules/conta/crm/cobranza/api'
import { avisoQueSale, fraseDelReclamo, numeroEnFrase, pedidoDe, textoIrARecibos } from '@/modules/conta/crm/cobranza/reclamar'
import { euros, type FilaCobranza } from '@/modules/conta/crm/cobranza/modelo'
import { nombreDelMes } from '@/modules/conta/facturacion/recibos/modelo'

interface Props {
  fila: FilaCobranza
  tareaId: string
  hoy: string
  alCerrar: () => void
  /** Salió: la frase que lo confirma, con el texto del envío. */
  alHecho: (frase: string) => void
}

export function DialogoReclamar({ fila, tareaId, hoy, alCerrar, alHecho }: Props) {
  const [ocupado, setOcupado] = useState(false)
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null)
  const leerQ = useQuery({
    queryKey: ['crm', 'cobranza', 'reclamar', fila.empresaId, fila.partyId],
    queryFn: () => leerParaReclamar(fila.empresaId!, fila.partyId, hoy, fila.dias),
    enabled: !!fila.empresaId,
    staleTime: 0,
    gcTime: 0,
  })

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !ocupado) alCerrar() }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [alCerrar, ocupado])

  const d = leerQ.data
  const f = d?.eleccion.fila ?? null
  const pedido = f ? pedidoDe(f) : null
  const agotados = !!fila.aviso && fila.aviso.n >= fila.aviso.de
  const porque = !fila.empresaId ? 'No se sabe qué empresa le cobra: reclámalo en Recibos y cobros.'
    : d && !f ? d.eleccion.porque
    : d && !d.reclamarSolo ? 'El envío de avisos de la empresa («Reclamar solo») está apagado: no saldría nada. Lo enciende Julio en Ajustes › Cobros.'
    : agotados ? `Ya salieron los ${fila.aviso!.de} avisos: lo siguiente es la suspensión, que se decide en Recibos y cobros.`
    : null

  const enviar = async () => {
    if (!pedido || porque) return
    setOcupado(true)
    setResultado(null)
    const r = await reclamar(tareaId, fila.partyId, pedido)
    setOcupado(false)
    if (!r.enviado) { setResultado({ ok: false, texto: r.texto }); return }
    const extra = r.apuntada ? ' Apuntada como carta en el historial.' : ` Ojo: no se ha podido apuntar como carta en el historial (${r.fallo ?? 'sin motivo'}).`
    setResultado({ ok: true, texto: `${r.texto}${extra}` })
    alHecho(`${r.texto}${extra}`)
  }

  return (
    <div className="cbz-velo" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !ocupado) alCerrar() }}>
      <div className="cbz-dialogo" role="dialog" aria-modal="true" aria-label="Reclamar" data-testid="cobranza-dialogo-reclamar">
        <header>
          <h4>Reclamar a {fila.nombre}</h4>
          <button className="cbz-cerrar" aria-label="Cerrar" onClick={alCerrar} disabled={ocupado}><X size={16} /></button>
        </header>
        <p className="cbz-dialogo-sub">Debe {euros(fila.debeCent)} · {fila.carta}</p>

        {leerQ.isLoading && (
          <div className="cbz-cargando" aria-busy="true"><span className="cbz-hueso cbz-hueso-ancho" /><span className="cbz-hueso" /></div>
        )}
        {leerQ.isError && <p className="cbz-error" role="alert">No se ha podido leer su recibo en Recibos y cobros: {(leerQ.error as Error).message}</p>}

        {pedido && (
          <dl className="cbz-reclamo" data-testid="cobranza-reclamo">
            <div><dt>Qué sale</dt><dd>{avisoQueSale(fila.aviso).replace(/^el /, 'El ')}</dd></div>
            <div><dt>A quién</dt><dd>{pedido.nombre}{f?.correo ? ` · ${f.correo}` : ''}</dd></div>
            <div><dt>Por cuánto</dt><dd><b>{euros(pedido.importeCent)}</b> · recibo {numeroEnFrase(pedido.numero)}</dd></div>
            <div><dt>Leído de</dt><dd data-testid="cobranza-reclamo-mes">Recibos y cobros de {nombreDelMes(d!.mes)} de {d!.mes.slice(0, 4)}</dd></div>
          </dl>
        )}
        {pedido && !porque && !resultado && <p className="cbz-dialogo-texto" data-testid="cobranza-reclamo-frase">{fraseDelReclamo(pedido, fila.aviso)}</p>}
        {(d || !fila.empresaId) && porque && <p className="cbz-marca cbz-porque" data-tono="falta" data-testid="cobranza-reclamo-porque">{porque}</p>}
        {!resultado && (
          <p className="cbz-origen"><Info size={13} />Lo manda el sistema de avisos de Recibos y cobros, por el Gmail de la empresa. La base decide al enviar: si hoy ya salió uno, no sale otro.</p>
        )}

        {resultado && (
          <p className={resultado.ok ? 'cbz-resultado' : 'cbz-error'} role={resultado.ok ? 'status' : 'alert'} data-testid="cobranza-reclamo-resultado" data-ok={resultado.ok}>
            {resultado.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}{resultado.texto}
          </p>
        )}

        <footer>
          {(porque || (resultado && !resultado.ok)) && (
            <Link className="cbz-boton" to={rutaRecibosCobros()}><ExternalLink size={14} />{textoIrARecibos(fila.nombre)}</Link>
          )}
          <button className="cbz-boton" onClick={alCerrar} disabled={ocupado}>{resultado?.ok ? 'Cerrar' : 'Cancelar'}</button>
          {!resultado?.ok && (
            <button className="cbz-boton cbz-primario" onClick={() => void enviar()} disabled={ocupado || !pedido || !!porque} data-testid="cobranza-reclamar-enviar">
              {ocupado ? <Loader2 size={14} className="cbz-gira" /> : <Mail size={14} />}
              {pedido ? `Enviar ${avisoQueSale(fila.aviso).replace(/^el /, 'el ')}` : 'Enviar'}
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}
