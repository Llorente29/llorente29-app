// src/modules/conta/cinta360/NexoDelCliente.tsx
//
// Sumied (26/12) · En el Inicio de la empresa, lo que Nexo tiene de ella: sus tareas, quién le ha escrito y espera respuesta,
// y por dónde va en los embudos. Solo para quien tiene Nexo en su menú. La unión entre la empresa y su ficha de Nexo es la del
// despacho (conta_despacho_empresa); aquí solo se lee y se pinta (nexoCliente.ts cuenta).

import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import * as canal from '@/modules/conta/crm/canal'
import { leerFicha360 } from '@/modules/conta/crm/clientes/ficha/api'
import { rutaFichaCliente } from '@/modules/conta/crm/clientes/ficha/cobros'
import { clienteDeLaEmpresa } from '@/modules/conta/services/fichaClienteService'
import { nexoCliente, type LineaNexo } from './nexoCliente'

const RATO = 300_000

export function NexoDelCliente({ cuenta, companyId }: { cuenta: string; companyId: string }) {
  const ficha = useQuery({
    queryKey: ['crm', cuenta, 'inicio-empresa', companyId], staleTime: RATO, retry: 1,
    queryFn: async () => {
      const party = (await clienteDeLaEmpresa(cuenta, companyId))?.party_id ?? null
      return party ? { party, datos: await leerFicha360(cuenta, party) } : null
    },
  })
  // Las mismas claves que Hoy y la bandeja: si ya están leídas, no se vuelven a leer.
  const bandeja = useQuery({ queryKey: ['crm', cuenta, 'canal', 'bandeja2'], queryFn: () => canal.bandeja(cuenta), staleTime: RATO, retry: 1 })
  const externas = useQuery({ queryKey: ['crm', cuenta, 'canal', 'wa-externas'], queryFn: () => canal.externasWa(cuenta), staleTime: RATO, retry: false })
  const suyo = ficha.data
  const n = useMemo(() => (suyo ? nexoCliente(suyo.datos, canal.conExternas(bandeja.data ?? [], externas.data ?? []), rutaFichaCliente(suyo.party), new Date()) : null),
    [suyo, bandeja.data, externas.data])

  return (
    <section className="c360-caja c360-nexo" aria-labelledby="c360-nexo" data-prueba="inicio-nexo">
      <div className="c360-caja-cabeza">
        <h2 id="c360-nexo">En Nexo</h2>
        {suyo && <Link to={rutaFichaCliente(suyo.party)}>Abrir su ficha</Link>}
      </div>
      {ficha.isError ? <p className="c360-caja-vacia c360-fallo">No se ha podido leer su ficha de Nexo.<button type="button" onClick={() => void ficha.refetch()}>Reintentar</button></p>
        : ficha.isPending ? <p className="c360-caja-vacia">Leyendo…</p>
        : !n ? <p className="c360-caja-vacia">Esta empresa aún no está unida a una ficha de Nexo. <Link className="c360-enlace" to={rutaConta('crm/clientes')}>Ver los contactos</Link></p>
        : (
          <>
            <div className="c360-nexo-columnas">
              <Lista titulo="Tareas" nada="Sin tareas pendientes." filas={n.tareas} pie={n.masTareas > 0 ? `y ${n.masTareas.toLocaleString('es-ES')} más en su ficha` : null} />
              <Lista titulo="Esperan respuesta" filas={n.mensajes}
                nada={bandeja.isError ? 'No se han podido leer sus conversaciones.' : bandeja.isPending ? 'Leyendo…' : 'Todo contestado.'} />
              <Lista titulo="En los embudos" nada="No está en ningún embudo abierto." filas={n.embudos} />
            </div>
            {n.ultimoContacto && <p className="c360-caja-vacia">Último contacto: {n.ultimoContacto}.</p>}
          </>
        )}
    </section>
  )
}

function Lista({ titulo, filas, nada, pie = null }: { titulo: string; filas: LineaNexo[]; nada: string; pie?: string | null }) {
  return (
    <div>
      <h3>{titulo}</h3>
      {filas.length === 0 ? <p>{nada}</p> : (
        <ul>
          {filas.map((f) => <li key={f.id}><Link to={f.ruta}><span>{f.texto}</span><small data-urgente={f.urgente || undefined}>{f.apoyo}</small></Link></li>)}
        </ul>
      )}
      {pie && <p>{pie}</p>}
    </div>
  )
}
