// TE2 · Bandeja «Por aprobar» de los trabajos extra: para quien tiene el permiso «Aprobar cuotas» (conta_cobro_aprobador, CUO2).
// Aprobar o rechazar (con motivo) por conta_trabajo_extra_aprobar; el servidor niega a quien no es aprobador (42501) y su frase se enseña.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Esqueleto } from '@/modules/conta/crm/clientes/ficha/piezas'
import { decidirTrabajoExtra, usePorAprobar } from '@/modules/conta/crm/clientes/ficha/datosTrabajoExtra'
import { agruparTrabajos } from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { mesLargo } from '@/modules/conta/crm/clientes/ficha/modeloNotas'

export default function PorAprobarExtra({ cuenta, empresa, alDecidir }: { cuenta: string; empresa: string | null; alDecidir?: (frase: string) => void }) {
  const q = usePorAprobar(cuenta, empresa)
  const qc = useQueryClient()
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [mensaje, setMensaje] = useState<{ texto: string; mal: boolean } | null>(null)
  if (q.isLoading) return <Esqueleto filas={2} etiqueta="Cargando los trabajos por aprobar…" />
  if (q.isError) return <p className="eq-error" role="alert">{(q.error as Error).message}</p>
  const trabajos = agruparTrabajos(q.data?.filas ?? [])
  const decidir = async (trabajoId: string, si: boolean) => {
    let motivo: string | null = null
    if (!si) { motivo = window.prompt('¿Por qué se rechaza?')?.trim() ?? ''; if (!motivo) return }
    setOcupado(trabajoId); setMensaje(null)
    try {
      const r = await decidirTrabajoExtra(trabajoId, si, motivo)
      setMensaje({ texto: r.frase, mal: false }); alDecidir?.(r.frase)
      await Promise.all([qc.invalidateQueries({ queryKey: ['trabajos-extra-por-aprobar'] }), qc.invalidateQueries({ queryKey: ['ficha-trabajos-extra'] }), qc.invalidateQueries({ queryKey: ['ficha-notas-cargo'] }), qc.invalidateQueries({ queryKey: ['ficha-cargos-extra'] }), qc.invalidateQueries({ queryKey: ['ficha-calendario-cobro'] }), qc.invalidateQueries({ queryKey: ['ficha-conversacion-cobro'] })])
    } catch (e) { setMensaje({ texto: (e as Error).message, mal: true }) } finally { setOcupado(null) }
  }
  return (
    <section aria-label="Trabajos extra por aprobar" className="crm-tarjeta">
      <h3>Trabajos extra por aprobar{trabajos.length > 0 ? ` (${trabajos.length})` : ''}</h3>
      {mensaje && <p className={mensaje.mal ? 'eq-error' : 'fc-tenue'} role={mensaje.mal ? 'alert' : 'status'}>{mensaje.texto}</p>}
      {trabajos.length === 0 ? <p className="fc-tenue">Ningún trabajo extra espera tu visto bueno.</p> : (
        <>
        {q.data?.filas.some((f) => f.forma !== 'aparte' && f.medio !== 'enlace') && <p className="fc-tenue">Si va domiciliado y en su mes ya no puede entrar, al aprobarlo pasa al siguiente mes sin cobrar, y te lo dice aquí.</p>}
        <ul>
          {trabajos.map((t) => (
            <li key={t.clave}>
              <b>{q.data?.clientes[t.partyId ?? ''] ?? 'Cliente'}</b> · {t.concepto} · {eur2(t.totalCent)}{t.plazos.length > 1 ? ` en ${t.plazos.length} plazos (desde ${mesLargo(t.plazos[0].mes)})` : ` (${mesLargo(t.plazos[0].mes)})`}
              {t.pedidoPor ? ` · lo pidió ${t.pedidoPor}` : ''}{' '}
              {t.trabajoId && <>
                <button type="button" className="eq-boton eq-boton-chico" disabled={ocupado === t.trabajoId} onClick={() => void decidir(t.trabajoId!, true)}>Aprobar</button>{' '}
                <button type="button" className="eq-boton eq-boton-chico" disabled={ocupado === t.trabajoId} onClick={() => void decidir(t.trabajoId!, false)}>Rechazar</button>
              </>}
            </li>
          ))}
        </ul>
        </>
      )}
    </section>
  )
}
