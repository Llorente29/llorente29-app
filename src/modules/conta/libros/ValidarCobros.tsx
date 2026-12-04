// src/modules/conta/libros/ValidarCobros.tsx
//
// A21 (04/12) · «Validarlos»: en las tarjetas de los cobros del mes («Asientos de GoCardless» y «Cobros por el banco y
// con tarjeta»), los preparados se validan de una vez, sin abrir uno a uno (eran 369 en noviembre de QBO). La base los
// valida por tandas (conta_x36_cobros_validar); aquí se llama hasta que no queda ninguno y se dice cuántos, y los que no
// se han podido validar con su porqué.

import { useState } from 'react'
import { validarCobrosX36, type QueCobros } from '@/modules/conta/services/erp10Service'

export function ValidarCobros({ companyId, mes, que, quien, alAcabar }: { companyId: string; mes: string; que: QueCobros; quien: string | null; alAcabar: () => void }) {
  const [paso, setPaso] = useState<string | null>(null)
  const [fin, setFin] = useState<{ validados: number; noPudo: { concepto: string | null; porque: string }[] } | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)

  async function validar() {
    setFin(null); setFallo(null); setPaso('Validando…')
    try {
      const r = await validarCobrosX36(companyId, mes, que, quien, (hechos, quedan) => setPaso(`Validando… ${hechos} hechos, quedan ${quedan}`))
      setFin(r)
      alAcabar()
    } catch (e) {
      setFallo(`No se han validado: ${e instanceof Error ? e.message : 'no ha contestado'}`)
    } finally {
      setPaso(null)
    }
  }

  return (
    <>
      <button type="button" className="cxe-grande" disabled={!!paso} onClick={() => { void validar() }} data-prueba={`validar-${que}`}>
        {paso ?? 'Validarlos'}
      </button>
      {fin && (
        <p role="status">
          {fin.validados === 0 && !fin.noPudo.length ? 'No queda ninguno por validar.' : `Validados ${fin.validados}.`}
          {fin.noPudo.length > 0 && <> No se han podido validar {fin.noPudo.length}: {fin.noPudo.slice(0, 5).map((x) => `${x.concepto ?? 'sin concepto'} (${x.porque})`).join('; ')}{fin.noPudo.length > 5 ? ` y ${fin.noPudo.length - 5} más` : ''}.</>}
        </p>
      )}
      {fallo && <p role="alert">{fallo}</p>}
    </>
  )
}
