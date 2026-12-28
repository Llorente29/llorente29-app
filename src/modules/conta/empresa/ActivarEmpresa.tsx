// src/modules/conta/empresa/ActivarEmpresa.tsx
//
// A01b · Una empresa inactiva (la traída de ERP10 con «Importación empresa») se abre para mirarla: arriba de cada
// pantalla, la franja «Empresa inactiva · importada de ERP10 el 05/12 · Activar», y lo de debajo solo se lee (no se
// puede cambiar nada hasta activarla). «Activar» pide confirmación; la base deja quién y cuándo.

import { useState, type ReactNode } from 'react'
import { Boton, Dialogo } from '@/modules/conta/diseno'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { activarEmpresa, fraseInactiva } from '@/modules/conta/services/empresasInactivasService'

/** La confirmación de «Activar». */
export function DialogoActivar({ empresa, alCerrar, alActivada }: {
  empresa: { id: string; nombre: string }
  alCerrar: () => void
  alActivada: (nombre: string) => void
}) {
  const [haciendo, setHaciendo] = useState(false)
  const [error, setError] = useState('')
  const activar = async () => {
    setHaciendo(true); setError('')
    try {
      const r = await activarEmpresa(empresa.id)
      alActivada(r.nombre || empresa.nombre)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setHaciendo(false)
    }
  }
  return (
    <Dialogo titulo={`¿Activar ${empresa.nombre}?`} alCerrar={() => { if (!haciendo) alCerrar() }}
      explicacion="Pasa a ser una empresa más del despacho: se puede trabajar en ella y entra en todo lo que se lleva y se factura. Queda apuntado quién la ha activado y cuándo."
      acciones={(
        <>
          <Boton variante="secundario" onClick={alCerrar} disabled={haciendo} data-autofocus>Cancelar</Boton>
          <Boton variante="principal" onClick={() => void activar()} disabled={haciendo} data-prueba="activar-confirmar">
            {haciendo ? 'Activando…' : 'Activar'}
          </Boton>
        </>
      )}>
      {error && <p className="s-fallo" role="alert">{error}</p>}
    </Dialogo>
  )
}

/**
 * La franja y, debajo, la pantalla solo para leer, si la empresa abierta está inactiva y la pantalla es suya (`aplica`). Va
 * siempre puesta: si se pusiera al saber de quién es la pantalla, la pantalla se montaría otra vez y perdería lo elegido.
 */
export function SiEstaInactiva({ aplica, children }: { aplica: boolean; children: ReactNode }) {
  const { activa, recargar } = useEmpresas()
  const [preguntando, setPreguntando] = useState(false)
  const [hecho, setHecho] = useState('')
  if (!aplica || !activa?.inactiva) return <>{children}</>
  return (
    <>
      <p className="cx-franja-inactiva" role="note" data-prueba="franja-inactiva">
        <span>{fraseInactiva(activa.importadaEl)}</span>
        <span aria-hidden="true" className="cx-franja-demo-punto"> · </span>
        <button type="button" className="cx-franja-inactiva-activar" onClick={() => setPreguntando(true)} data-prueba="franja-activar">Activar</button>
        {hecho && <span role="status"> {hecho}</span>}
      </p>
      {/* Solo se mira: los botones y casillas de dentro no se pueden usar; los enlaces, sí (para ir de una a otra). */}
      <fieldset disabled className="cx-solo-leer" aria-label={`${activa.razonSocial ?? activa.nombre}, inactiva: solo se puede mirar`}>
        {children}
      </fieldset>
      {preguntando && (
        <DialogoActivar empresa={{ id: activa.id, nombre: activa.razonSocial ?? activa.nombre }} alCerrar={() => setPreguntando(false)}
          alActivada={(n) => { setPreguntando(false); setHecho(`${n} ya está activa.`); recargar() }} />
      )}
    </>
  )
}
