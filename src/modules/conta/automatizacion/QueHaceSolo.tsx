// src/modules/conta/automatizacion/QueHaceSolo.tsx
//
// AUT1 · «Qué hace Sumied solo»: dos opciones, y ninguna es «todo». Es el mismo interruptor de Ajustes › Apuntar solo lo
// seguro (company_purchase_setting.post_safe_invoices): aquí se ve con palabras. Guardar confirma o falla con contenido.
import { useState } from 'react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { MARCA } from '@/modules/conta/cuenta/marca'
import { useLeer } from '@/modules/conta/libros/contexto'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { Resultado } from '@/modules/conta/empresa/campos'
import { LoQueApuntaSolo } from '@/modules/conta/compras/ApuntarSoloAjustes'
import { guardarApuntarSolo, leerAjusteApuntarSolo } from '@/modules/conta/services/apuntaSoloService'
import { leerRegimen } from '@/modules/conta/services/estimacionService'
import { esEstimacion } from '@/modules/conta/estimacion/regimen'

export function QueHaceSolo({ companyId }: { companyId: string }) {
  const { accountId, userName } = useCuentaConta()
  const [vuelta, setVuelta] = useState(0)
  const ajuste = useLeer(accountId ? () => leerAjusteApuntarSolo(accountId, companyId) : null, `${companyId}:${vuelta}:aut-solo`)
  const regimen = useLeer(accountId ? () => leerRegimen(accountId, companyId) : null, `${companyId}:aut-regimen`)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const d = ajuste.datos
  const estimacion = regimen.datos != null && esEstimacion(regimen.datos)

  if (ajuste.error) return <p className="cx-error" role="alert">No se ha podido leer qué hace solo: {ajuste.error}</p>
  if (!d) return <p className="aut-nota">Leyendo…</p>

  const poner = async (solo: boolean) => {
    if (solo === d.apuntarSolo) return
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      await guardarApuntarSolo(companyId, d, solo, userName ?? null)
      setHecho(solo
        ? `Guardado: ${MARCA.nombre} contabiliza lo seguro. Empieza en la próxima media hora.`
        : `Guardado: ${MARCA.nombre} solo prepara. Lo que ya apuntó sigue en «Apuntadas solas», con «Deshacer».`)
      setVuelta((v) => v + 1)
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  const opcion = (solo: boolean, nombre: string, texto: string) => (
    <label className="aut-opcion" data-elegida={d.apuntarSolo === solo ? '' : undefined}>
      <input type="radio" name="aut-solo" checked={d.apuntarSolo === solo} disabled={ocupado} onChange={() => void poner(solo)} />
      <span className="aut-que"><strong>{nombre}</strong><span>{texto}</span></span>
    </label>
  )
  return (
    <>
      <fieldset className="aut-opciones" aria-label={`Qué hace ${MARCA.nombre} solo`}>
        {opcion(false, 'Solo prepara', 'Lee cada factura y propone cómo contabilizarla. Una persona la aprueba.')}
        {opcion(true, 'Contabiliza lo seguro', 'Apunta lo que no ofrece dudas, con su motivo y «Deshacer». Lo demás lo pregunta.')}
      </fieldset>
      <details className="aut-nota">
        <summary>Qué es «lo seguro» en esta empresa</summary>
        <LoQueApuntaSolo estimacion={estimacion} />
      </details>
      {d.quien && d.cuando && <p className="aut-nota">Lo cambió {d.quien} el {fechaLarga(d.cuando.slice(0, 10))}.</p>}
      <Resultado hecho={hecho} fallo={fallo} />
    </>
  )
}
