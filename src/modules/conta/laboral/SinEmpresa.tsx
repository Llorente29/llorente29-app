// src/modules/conta/laboral/SinEmpresa.tsx
//
// LSE1b · En una cuenta con varias empresas, quien no tiene ninguna no sale en
// ninguna lista: aquí se avisa y se le pone. Solo lo ve quien lleva todas (a
// los demás la base no les da esas fichas).

import { useState } from 'react'
import { useApp } from '@/context/AppContext'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { Boton, Tarjeta } from '@/modules/conta/diseno'
import { ponerEmpresaAEmpleado } from '@/services/supabaseSync'

export default function SinEmpresa() {
  const { staff, refreshStaff } = useApp()
  const { empresas } = useEmpresas()
  const [abierto, setAbierto] = useState(false)
  const [elegida, setElegida] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState<string | null>(null)
  const [hecho, setHecho] = useState('')
  const [error, setError] = useState('')
  const sueltos = empresas.length > 1 ? staff.filter((e) => !e.companyId) : []
  if (sueltos.length === 0 && !hecho) return null

  async function guardar(id: string, nombre: string) {
    const empresa = empresas.find((e) => e.id === elegida[id])
    if (!empresa) return
    setGuardando(id); setError(''); setHecho('')
    const fallo = await ponerEmpresaAEmpleado(id, empresa.id)
    if (fallo) setError(`No se ha guardado la empresa de ${nombre}: ${fallo}`)
    else {
      await refreshStaff().catch(() => undefined)
      setHecho(`${nombre} ya está en ${empresa.nombre}.`)
    }
    setGuardando(null)
  }

  const titulo = sueltos.length === 1 ? '1 trabajador sin empresa' : `${sueltos.length} trabajadores sin empresa`
  return (
    <div data-prueba="laboral-sin-empresa">
      {sueltos.length > 0 && (
        <Tarjeta compacta tono="duda" titulo={titulo} apoyo="No salen en la lista de ninguna empresa hasta que les pongas la suya."
          accion={<Boton onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>{abierto ? 'Cerrar' : 'Ponerles empresa'}</Boton>}>
          {abierto && (
            <div className="l-revisar">
              {sueltos.map((e) => (
                <div key={e.id} className="l-revisar-fila" data-prueba="sin-empresa-fila">
                  <div className="l-revisar-texto"><b>{e.name}</b>{!e.active && <span>De baja</span>}</div>
                  <span className="s-laboral-acciones">
                    <select className="s-control" aria-label={`Empresa de ${e.name}`} value={elegida[e.id] ?? ''}
                      onChange={(ev) => setElegida((x) => ({ ...x, [e.id]: ev.target.value }))}>
                      <option value="">Elige la empresa…</option>
                      {empresas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                    </select>
                    <Boton variante="principal" disabled={!elegida[e.id] || guardando === e.id} onClick={() => void guardar(e.id, e.name)}>Guardar</Boton>
                  </span>
                </div>
              ))}
            </div>
          )}
        </Tarjeta>
      )}
      {error && <p className="s-aviso-lista" data-tono="falta" role="alert">{error}</p>}
      {hecho && <p className="s-aviso-lista" data-tono="seguro" role="status" data-prueba="sin-empresa-hecho">{hecho}</p>}
    </div>
  )
}
