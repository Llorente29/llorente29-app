// src/modules/conta/renta/mesa/SoloQuienLlevaRenta.tsx
//
// REN3 · La puerta del inicio y de la mesa: lo decide la base (conta_renta_puedo).
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { Vacio } from '@/modules/conta/crm/piel/Piel'
import { usePuedoRenta } from './useMesa'
import '@/modules/conta/crm/tareas/tareas.css'
import './mesa.css'

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Quien no lleva Renta no entra, ni en el inicio ni en la mesa, y se le dice cómo pedirlo. */
export default function SoloQuienLlevaRenta({ cuenta, children }: { cuenta: string; children: ReactNode }) {
  const q = usePuedoRenta(cuenta)
  if (q.isPending) return <p className="mesa-aparte">Cargando Renta…</p>
  if (q.isError) return <div className="tar mesa-aparte"><div className="tar-aviso" data-tono="falta" role="alert">No se ha podido abrir Renta: {mensaje(q.error)}</div></div>
  if (!q.data) return (
    <div className="mesa-aparte">
      <Vacio icono={Lock} titulo="No llevas Renta en este despacho">Te lo puede dar un administrador en Nexo, Equipo: el área «Renta» de tu ficha. <Link to={rutaConta('renta/ejemplos')}>Ver los ejemplos inventados</Link></Vacio>
    </div>
  )
  return <>{children}</>
}
