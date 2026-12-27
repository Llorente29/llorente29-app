// src/modules/conta/estimacion/SegunLosLibros.tsx
//
// AUT2 (27/12) · Las tres direcciones de las facturas recibidas (la lista, una factura y «a mano»), según lo que lleve la
// empresa: con plan general, la pantalla de siempre; con libros (estimación), la del libro (unaSolaPantalla.ts).
// Manda la empresa de la FACTURA, no la que esté abierta: un enlace a la de otro cliente abre la suya.
// Si no se puede leer el régimen, la de siempre (como SoloPlanGeneral); apuntarFactura tampoco deja hacerle un asiento.

import { useEffect, type ReactNode } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router-dom'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { TarjetaCargando } from '@/modules/conta/ui/piezas'
import { leerEmpresaDeRecibida, leerRegimen } from '@/modules/conta/services/estimacionService'
import RecibidaAMano from '@/modules/conta/documentos/RecibidaAMano'
import CorregirRecibida from './CorregirRecibida'
import { esEstimacion } from './regimen'
import { ABRIR, destinoDeLaLista, rutaRecibidaDelLibro } from './unaSolaPantalla'

export default function SegunLosLibros({ que, children }: { que: 'lista' | 'factura' | 'a-mano'; children: ReactNode }) {
  const { accountId } = useCuentaConta()
  const { activa, empresas, elegir } = useEmpresas()
  const { invoiceId } = useParams()
  const [q] = useSearchParams()
  const id = que === 'factura' ? invoiceId ?? null : null
  const r = useLeer(accountId && activa ? async () => {
    const f = id ? await leerEmpresaDeRecibida(accountId, id) : null
    const empresa = f?.companyId ?? activa.id
    return { empresa, fecha: f?.fecha ?? null, libros: esEstimacion(await leerRegimen(accountId, empresa)) }
  } : null, `${accountId}:${activa?.id}:${id}:segun-los-libros`)

  const otra = r.datos?.libros && r.datos.empresa !== activa?.id && empresas.some((e) => e.id === r.datos!.empresa) ? r.datos.empresa : null
  useEffect(() => { if (otra) elegir(otra) }, [otra, elegir])

  if (accountId && activa && !r.datos && !r.error) return <TarjetaCargando />
  if (otra) return <TarjetaCargando />
  if (!r.datos?.libros) return <>{children}</>
  if (que === 'a-mano') return <RecibidaAMano enLibros />
  if (id) return q.get('corregir') === '1' ? <CorregirRecibida key={id} id={id} /> : <Navigate to={rutaRecibidaDelLibro(id, r.datos.fecha, hoyEnMadrid())} state={ABRIR} replace />
  const destino = destinoDeLaLista(q)
  return destino ? <Navigate to={destino} state={ABRIR} replace /> : <>{children}</>
}
