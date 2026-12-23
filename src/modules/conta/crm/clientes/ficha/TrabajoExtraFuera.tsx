// TE3e · El mismo botón «Trabajo extra» de la ficha (no una copia) fuera de ella: «Cobros del cliente» y la tarea del CRM. Pone la
// piel del CRM y el aviso flotante que el componente espera, y averigua qué empresa le cobra si no se sabe.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import TrabajoExtra from '@/modules/conta/crm/clientes/ficha/TrabajoExtra'
import { ProveedorAvisos } from '@/modules/conta/crm/clientes/ficha/piezas'
import { leerClienteDeRegistro, leerEmpresasDeCobro } from '@/modules/conta/crm/clientes/ficha/datosTrabajoExtra'
import '@/modules/conta/crm/piel/piel.css'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/clientes/ficha/ficha.css'
import '@/modules/conta/crm/clientes/ficha/cobrosFicha.css'

function Boton({ cuenta, partyId, empresa }: { cuenta: string; partyId: string; empresa: string | null }) {
  const [elegida, setElegida] = useState<string | null>(null)
  const empresas = useQuery({ queryKey: ['te-empresas-de-cobro', cuenta, partyId], queryFn: () => leerEmpresasDeCobro(cuenta, partyId), enabled: !empresa, staleTime: 60_000 })
  const lista = empresas.data ?? []
  if (empresas.isError) return <p className="eq-error" role="alert">{(empresas.error as Error).message}</p>
  if (!empresa && empresas.isLoading) return null
  const usar = empresa ?? elegida ?? lista[0]?.id ?? null
  return (
    <>
      {!empresa && lista.length > 1 && (
        <label className="fc-tenue">Cobra{' '}
          <select value={usar ?? ''} onChange={(e) => setElegida(e.target.value)} aria-label="Empresa que cobra el trabajo">
            {lista.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </select>
        </label>
      )}
      <TrabajoExtra key={usar ?? 'sin'} cuenta={cuenta} partyId={partyId} empresa={usar} ahora={new Date()} />
    </>
  )
}

export default function TrabajoExtraFuera(p: { cuenta: string; partyId: string; empresa?: string | null }) {
  return (
    <div className="crm-piel crm-flotante">
      <ProveedorAvisos><Boton cuenta={p.cuenta} partyId={p.partyId} empresa={p.empresa ?? null} /></ProveedorAvisos>
    </div>
  )
}

/** En una tarea: solo si su registro tiene cliente. */
export function TrabajoExtraDeTarea({ cuenta, registro }: { cuenta: string; registro: string }) {
  const q = useQuery({ queryKey: ['te-cliente-de-registro', cuenta, registro], queryFn: () => leerClienteDeRegistro(cuenta, registro), staleTime: 300_000 })
  if (q.isError) return <p className="eq-error" role="alert">{(q.error as Error).message}</p>
  return q.data ? <TrabajoExtraFuera cuenta={cuenta} partyId={q.data} /> : null
}
