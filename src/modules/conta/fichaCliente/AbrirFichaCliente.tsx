// src/modules/conta/fichaCliente/AbrirFichaCliente.tsx
//
// Sumied (21/12) · De una empresa de contabilidad a la ficha del cliente, que es la del CRM: `despacho/cliente/<empresa>`
// (o la de la empresa activa) lleva a `crm/clientes/<cliente>` en «Contabilidad». La abren la cinta (Clientes › Ficha 360)
// y los clientes de Hoy. No es una pantalla: solo se queda si no hay ficha, y dice por qué.
//
// Una empresa que no está en ningún despacho (una cuenta que lleva solo lo suyo) no tiene ficha de cliente: desde Hoy se
// abre su trabajo, como hasta ahora (`siNo`, el trabajo que tenía más cosas).

import { useEffect } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Users } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { clienteDeLaEmpresa } from '@/modules/conta/services/fichaClienteService'
import { DE_SIEMPRE } from '@/modules/conta/hoy/rutasHoy'
import type { ClaveTrabajo } from '@/modules/conta/hoy/hoyDespacho'
import { MarcoCrm, Vacio } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto } from '@/modules/conta/crm/clientes/ficha/piezas'

export default function AbrirFichaCliente() {
  const { accountId } = useCuentaConta()
  const { empresa: pedida } = useParams()
  const { activa, elegir, cargando } = useEmpresas()
  const navegar = useNavigate()
  const siNo = (useLocation().state as { siNo?: ClaveTrabajo } | null)?.siNo
  const id = pedida ?? activa?.id ?? null
  const r = useLeer(accountId && id ? () => clienteDeLaEmpresa(accountId, id).then((fila) => ({ fila })) : null, `${accountId}|${id}|cliente`)
  const partyId = r.datos?.fila?.party_id ?? null
  const deSiempre = r.datos && !r.datos.fila && siNo && siNo in DE_SIEMPRE ? DE_SIEMPRE[siNo]() : null

  useEffect(() => {
    if (!deSiempre || !id) return
    elegir(id)
    navegar(deSiempre, { replace: true })
  }, [deSiempre, id, elegir, navegar])

  if (partyId) return <Navigate to={rutaConta(`crm/clientes/${encodeURIComponent(partyId)}?p=contabilidad`)} replace />
  if (!cargando && !id) return <Navigate to={rutaConta('crm/clientes')} replace />

  return (
    <MarcoCrm actual="clientes">
      <div className="crm-cuerpo">
        {r.error
          ? <p className="eq-error" role="alert">{r.error} <button type="button" className="eq-boton eq-boton-chico" onClick={r.recargar}>Volver a intentarlo</button></p>
          : !r.datos || deSiempre
            ? <Esqueleto filas={6} etiqueta="Abriendo la ficha del cliente…" />
            : (
              <Vacio icono={Users} titulo="Esta empresa no tiene ficha de cliente">
                {r.datos.fila
                  ? 'Está en la lista del despacho sin unir a un cliente: su NIF falta o está repetido, y en ese caso no la uno por mi cuenta.'
                  : 'No está en la lista de clientes de tu despacho.'}{' '}
                <button type="button" className="eq-boton eq-boton-chico" onClick={() => { if (id) elegir(id); navegar(DE_SIEMPRE.libros()) }}>Abrir su contabilidad</button>
              </Vacio>
            )}
      </div>
    </MarcoCrm>
  )
}
