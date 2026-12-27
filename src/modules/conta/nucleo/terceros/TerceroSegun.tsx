// src/modules/conta/nucleo/terceros/TerceroSegun.tsx
//
// X27 · Qué ficha de proveedor o de cliente se pinta: con `conta_nucleo` encendido y en el ordenador, la del núcleo
// (FichaTercero, como ERP10); si no, la de hoy, tal cual (reglas comunes: «Apagado, la pantalla de hoy byte a byte.
// Encendido en el móvil, también la de hoy»). La misma regla que el asiento (AsientoSegun). La de Cocina (Folvy) no
// pasa por aquí: se queda con la suya.
// La de un tercero: solo la de un cliente (o «nuevo»). Una plataforma o una marca asociada que no es cliente sigue
// en la ficha de hoy, que es la que sabe de sus liquidaciones.
// 27/12 · Con el menú nuevo, una dirección con apartado (…/contactos, …/resumen) abre la ficha completa: contactos, documentos,
// historial, archivar y fusionar solo están en ella. Se llega con «Ficha completa», y arriba se vuelve a la de contabilidad.

import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CONTA, rutaConta, rutaFichaTercero } from '@/config/navegacion'
import { useIsMobile } from '@/shell/useIsMobile'
import { cualMarco, useNucleoEncendido } from '@/modules/conta/nucleo/interruptor'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { FichaTercero } from './FichaTercero'
import { NucleoEnCinta } from '@/modules/conta/cinta360/NucleoEnCinta'
import { useNucleoEnCinta } from '@/modules/conta/cinta360/interruptor'
import { esCliente } from './servicio'

function Completa({ a, children }: { a: string; children: ReactNode }) {
  return <><Link className="ft-volver" to={a}>← Ficha de contabilidad</Link>{children}</>
}

export function ProveedorSegun({ hoy }: { hoy: ReactNode }) {
  const movil = useIsMobile()
  const encendido = useNucleoEncendido()
  const { supplierId = '', apartado } = useParams()
  const enCinta = useNucleoEnCinta()
  // Paso 3 de Sumied (21/12) · Con la cinta, la del núcleo dentro de NucleoEnCinta (no la de antes).
  if (enCinta && apartado) return <Completa a={rutaConta(CONTA.rutas.fichaProveedor, { supplierId })}>{hoy}</Completa>
  if (enCinta) return <NucleoEnCinta><FichaTercero key={supplierId} tipo="proveedor" id={supplierId} /></NucleoEnCinta>
  if (cualMarco({ encendido, movil }) !== 'nucleo') return <>{hoy}</>
  return <FichaTercero key={supplierId} tipo="proveedor" id={supplierId} />
}

export function ClienteSegun({ hoy }: { hoy: ReactNode }) {
  const movil = useIsMobile()
  const encendido = useNucleoEncendido()
  const { partyId = '', apartado } = useParams()
  const { accountId } = useCuentaConta()
  const enCinta = useNucleoEnCinta()
  // Paso 3 de Sumied (21/12) · Con la cinta, la del núcleo dentro de NucleoEnCinta (no la de antes).
  const nucleo = enCinta || cualMarco({ encendido, movil }) === 'nucleo'
  const envolver = (x: ReactNode) => (enCinta ? <NucleoEnCinta>{x}</NucleoEnCinta> : x)
  const [es, setEs] = useState<{ id: string; cliente: boolean } | null>(null)
  useEffect(() => {
    if (!nucleo || !accountId || partyId === 'nuevo') return
    let vivo = true
    esCliente(accountId, partyId).then((c) => { if (vivo) setEs({ id: partyId, cliente: c }) }, () => { if (vivo) setEs({ id: partyId, cliente: false }) })
    return () => { vivo = false }
  }, [nucleo, accountId, partyId])
  if (!nucleo) return <>{hoy}</>
  if (partyId === 'nuevo') return envolver(<FichaTercero key="nuevo" tipo="cliente" id="nuevo" />)
  if (es?.id !== partyId) return envolver(<div className="kp-ventana" aria-busy="true" aria-label="Cargando la ficha"><p className="ft-cargando">Abriendo la ficha…</p></div>)
  if (es.cliente && enCinta && apartado) return <Completa a={rutaFichaTercero(partyId)}>{hoy}</Completa>
  return es.cliente ? envolver(<FichaTercero key={partyId} tipo="cliente" id={partyId} />) : <>{hoy}</>
}
