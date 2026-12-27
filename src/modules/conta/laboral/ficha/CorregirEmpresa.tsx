// src/modules/conta/laboral/ficha/CorregirEmpresa.tsx
//
// LSE1c · «Estaba mal puesta»: la persona quedó en una empresa que no es la
// suya. Arrastra contratos y nóminas y queda apuntado con su motivo. Un
// traslado de verdad NO va por aquí: es baja en una y alta en la otra.

import { useState } from 'react'
import { useApp } from '@/context/AppContext'
import { contarHistorialDeEmpleado, corregirEmpresaDeEmpleado } from '@/services/supabaseSync'
import { Boton, Dialogo } from '@/modules/conta/diseno'
import { avisoDeCorreccion, hechoDeCorreccion } from './correccion'

export default function CorregirEmpresa({ id, nombre, otras, alHacer }: {
  id: string
  nombre: string
  otras: { id: string; nombre: string }[]
  alHacer: (texto: string) => void
}) {
  const { refreshStaff } = useApp()
  const [abierto, setAbierto] = useState(false)
  const [destino, setDestino] = useState('')
  const [motivo, setMotivo] = useState('')
  const [historial, setHistorial] = useState<{ contratos: number; nominas: number } | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  function abrir() {
    setAbierto(true); setDestino(''); setMotivo(''); setError(''); setHistorial(null)
    contarHistorialDeEmpleado(id).then(setHistorial)
      .catch((e: unknown) => setError(`No se ha podido contar lo que se movería: ${e instanceof Error ? e.message : 'error'}`))
  }

  async function corregir() {
    if (!destino) { setError('Elige la empresa.'); return }
    if (!motivo.trim()) { setError('Escribe el motivo.'); return }
    setOcupado(true); setError('')
    try {
      const r = await corregirEmpresaDeEmpleado(id, destino, motivo)
      await refreshStaff().catch(() => undefined)
      setAbierto(false)
      alHacer(hechoDeCorreccion(nombre, otras.find((e) => e.id === destino)?.nombre ?? 'la otra empresa', r))
    } catch (e) {
      setError(`No se ha cambiado: ${e instanceof Error ? e.message : 'error'}`)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <Boton variante="fantasma" onClick={abrir} data-prueba="empresa-corregir">Estaba mal puesta</Boton>
      {abierto && (
        <Dialogo titulo="Corregir la empresa"
          explicacion="Solo para un error. Si de verdad cambia de empresa, dale de baja en una y de alta en la otra."
          alCerrar={() => setAbierto(false)}
          acciones={<>
            <Boton variante="secundario" onClick={() => setAbierto(false)}>Cancelar</Boton>
            <Boton variante="principal" onClick={() => void corregir()} disabled={ocupado || !historial} data-prueba="empresa-corregir-si">{ocupado ? 'Cambiando…' : 'Cambiar de empresa'}</Boton>
          </>}>
          {error && <p className="s-aviso-lista" data-tono="falta" role="alert">{error}</p>}
          <label className="s-campo"><span className="s-campo-etiqueta">Empresa correcta</span>
            <select className="s-control" value={destino} onChange={(e) => setDestino(e.target.value)} data-prueba="empresa-corregir-destino">
              <option value="">Elige…</option>
              {otras.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </select></label>
          <label className="s-campo"><span className="s-campo-etiqueta">Motivo</span>
            <input className="s-control" value={motivo} onChange={(e) => setMotivo(e.target.value)} data-prueba="empresa-corregir-motivo" /></label>
          <p className="s-apoyo" role="status">{historial ? avisoDeCorreccion(historial) : 'Contando lo que se movería…'}</p>
        </Dialogo>
      )}
    </>
  )
}
