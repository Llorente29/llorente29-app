// TE3e · Las notas propias de los trabajos extra de un cliente («ahora, aparte» o por enlace): número, total, estado, factura y el
// botón que las lleva hasta el cargo (emitir → aviso → cargo, parando en el primer fallo). Lo que sale a un cliente lo pulsa una
// persona y lo confirma; los cerrojos del real están en las funciones del servidor, no aquí.
import { useState } from 'react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { operacionesDeCobro, probarAvisoExtra, useNotasExtra } from '@/modules/conta/crm/clientes/ficha/datosTrabajoExtra'
import { cargoCaducado, cobrarNota, devueltoCent, pasosDeCobro, TEXTO_NOTA, textoBotonCobro, type NotaExtra, type Respuesta } from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'

const TONO = { cobrada: 'verde', facturada: 'verde', devuelta: 'rojo', retrocedida: 'rojo', cancelada: 'gris', anulada: 'gris' } as const

export default function NotasExtra({ empresa, partyId, recien, alCambiar }: { empresa: string; partyId: string; recien: string | null; alCambiar: () => Promise<unknown> }) {
  const notas = useNotasExtra(empresa, partyId)
  const [ocupada, setOcupada] = useState<string | null>(null)
  const [dicho, setDicho] = useState<Record<string, Respuesta>>({})

  const decir = async (id: string, hacer: () => Promise<Respuesta>) => {
    setOcupada(id)
    try {
      const r = await hacer()
      setDicho((d) => ({ ...d, [id]: r }))
    } catch (e) {
      setDicho((d) => ({ ...d, [id]: { ok: false, texto: (e as Error).message } }))
    } finally {
      await alCambiar()
      setOcupada(null)
    }
  }
  const cobrar = (n: NotaExtra) => {
    const pregunta = n.medio === 'enlace'
      ? `¿Enviar al cliente el enlace para pagar ${eur2(n.totalCent)} de «${n.concepto}»?`
      : n.estado === 'avisada' ? `¿Crear el cargo de ${eur2(n.totalCent)} de «${n.concepto}» en GoCardless? El cliente ya está avisado.`
      : `¿Avisar al cliente y cargarle ${eur2(n.totalCent)} de «${n.concepto}» en su cuenta?`
    if (window.confirm(pregunta)) void decir(n.id, () => cobrarNota(n, operacionesDeCobro(empresa, n)))
  }

  if (notas.isError) return <p className="eq-error" role="alert">{(notas.error as Error).message}</p>
  const lista = notas.data ?? []
  if (lista.length === 0) return null
  const debe = devueltoCent(lista)
  const hoy = hoyEnMadrid(new Date())
  return (
    <div className="fc-te-notas">
      {debe > 0 && <p className="eq-error" role="status">Trabajos extra sin cobrar: {eur2(debe)} (devueltos).</p>}
      <ul className="fc-serv-detalle" aria-label="Notas de los trabajos extra">
        {lista.map((n) => (
          <li key={n.id} className={n.id === recien ? 'fc-te-recien' : undefined}>
            <b>{n.numero ?? 'Sin número'}</b> · {n.concepto} · {eur2(n.totalCent)} · {n.medio === 'enlace' ? 'enlace de pago' : 'domiciliación'}{' '}
            <Chip tono={TONO[n.estado as keyof typeof TONO] ?? 'ambar'}>{TEXTO_NOTA[n.estado]}</Chip>
            {n.factura && <> · factura {n.factura}</>}
            {pasosDeCobro(n).length > 0 && !cargoCaducado(n, hoy) && !(dicho[n.id]?.salio && !dicho[n.id].ok) && <>{' '}<button type="button" className="eq-boton eq-boton-chico eq-boton-accion" disabled={ocupada !== null} onClick={() => cobrar(n)}>{ocupada === n.id ? 'Trabajando…' : textoBotonCobro(n)}</button></>}
            {n.estado === 'emitida' && <>{' '}<button type="button" className="eq-boton eq-boton-chico" disabled={ocupada !== null} onClick={() => void decir(n.id, () => probarAvisoExtra(empresa, n.id))}>Mandarme una prueba</button></>}
            {cargoCaducado(n, hoy) && <p className="eq-error" role="alert">El día de cargo ya no da margen: quita el trabajo y apúntalo otra vez.</p>}
            {dicho[n.id] ? <p className={dicho[n.id].ok ? 'fc-te-ok' : 'eq-error'} role={dicho[n.id].ok ? 'status' : 'alert'}>{dicho[n.id].texto}</p>
              : n.ultimo && <p className="fc-tenue">{n.ultimo}</p>}
          </li>
        ))}
      </ul>
    </div>
  )
}
