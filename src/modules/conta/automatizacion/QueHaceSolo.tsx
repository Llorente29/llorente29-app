// src/modules/conta/automatizacion/QueHaceSolo.tsx
//
// AUT1 · «Qué hace Sumied solo»: dos opciones, y ninguna es «todo». Si su despacho ha dicho lo normal (AUT2), una más delante: «Como el despacho». Es el mismo interruptor de Ajustes › Apuntar solo lo
// seguro (company_purchase_setting.post_safe_invoices): aquí se ve con palabras. Guardar confirma o falla con contenido.
import { useState } from 'react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { MARCA } from '@/modules/conta/cuenta/marca'
import { useLeer } from '@/modules/conta/libros/contexto'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { Resultado } from '@/modules/conta/empresa/campos'
import { LoQueApuntaSolo } from '@/modules/conta/compras/ApuntarSoloAjustes'
import { guardarApuntarSolo, leerAjusteApuntarSolo, leerLoNormal, seguirAlDespacho } from '@/modules/conta/services/apuntaSoloService'
import { leerRegimen } from '@/modules/conta/services/estimacionService'
import { esEstimacion } from '@/modules/conta/estimacion/regimen'
import { comoSeLlama, leToca } from './loNormal'

export function QueHaceSolo({ companyId }: { companyId: string }) {
  const { accountId, userName } = useCuentaConta()
  const [vuelta, setVuelta] = useState(0)
  const ajuste = useLeer(accountId ? () => leerAjusteApuntarSolo(accountId, companyId) : null, `${companyId}:${vuelta}:aut-solo`)
  const regimen = useLeer(accountId ? () => leerRegimen(accountId, companyId) : null, `${companyId}:aut-regimen`)
  const normal = useLeer(accountId ? () => leerLoNormal(accountId) : null, `${companyId}:aut-lo-normal`)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const d = ajuste.datos
  const estimacion = regimen.datos != null && esEstimacion(regimen.datos)

  // Solo con su régimen leído: lo normal es uno para autónomos y otro para sociedades.
  const delDespacho = normal.datos && regimen.datos != null ? leToca(normal.datos, estimacion) : null

  if (ajuste.error) return <p className="cx-error" role="alert">No se ha podido leer qué hace solo: {ajuste.error}</p>
  if (!d) return <p className="aut-nota">Leyendo…</p>

  const elegida = d.sigue ? 'despacho' : d.apuntarSolo ? 'solas' : 'prepara'
  const poner = async (que: typeof elegida) => {
    if (que === elegida || !accountId) return
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      if (que === 'despacho') await seguirAlDespacho(accountId, [companyId], userName ?? null)
      else await guardarApuntarSolo(companyId, d, que === 'solas', userName ?? null)
      const solo = que === 'despacho' ? delDespacho === true : que === 'solas'
      setHecho(`${que === 'despacho' ? 'Guardado, como el despacho' : 'Guardado'}: ${MARCA.nombre} ${solo
        ? 'contabiliza lo seguro. Empieza en la próxima media hora.'
        : 'solo prepara. Lo que ya apuntó sigue en «Apuntadas solas», con «Deshacer».'}`)
      setVuelta((v) => v + 1)
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  const opcion = (que: typeof elegida, nombre: string, texto: string) => (
    <label className="aut-opcion" data-elegida={que === elegida ? '' : undefined}>
      <input type="radio" name="aut-solo" checked={que === elegida} disabled={ocupado} onChange={() => void poner(que)} />
      <span className="aut-que"><strong>{nombre}</strong><span>{texto}</span></span>
    </label>
  )
  return (
    <>
      <fieldset className="aut-opciones" aria-label={`Qué hace ${MARCA.nombre} solo`}>
        {(d.sigue || delDespacho !== null) && opcion('despacho', 'Como el despacho', `Ahora: ${comoSeLlama(delDespacho ?? d.apuntarSolo).toLowerCase()}. Si el despacho lo cambia, cambia aquí también.`)}
        {opcion('prepara', 'Solo prepara', 'Lee cada factura y propone cómo contabilizarla. Una persona la aprueba.')}
        {opcion('solas', 'Contabiliza lo seguro', 'Apunta lo que no ofrece dudas, con su motivo y «Deshacer». Lo demás lo pregunta.')}
      </fieldset>
      <details className="aut-nota">
        <summary>Qué es «lo seguro» en esta empresa</summary>
        <LoQueApuntaSolo estimacion={estimacion} />
      </details>
      {normal.error && <p className="aut-nota">No he podido leer lo normal del despacho: {normal.error}</p>}
      {d.quien && d.cuando && <p className="aut-nota">Lo cambió {d.quien} el {fechaLarga(d.cuando.slice(0, 10))}.</p>}
      <Resultado hecho={hecho} fallo={fallo} />
    </>
  )
}
