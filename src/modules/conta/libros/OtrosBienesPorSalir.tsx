// src/modules/conta/libros/OtrosBienesPorSalir.tsx
//
// API3 (19/12) · En «Salida a ERP10» de un autónomo: los OTROS ingresos y gastos del mes y los BIENES de inversión que están en Sumied y no
// en ERP10, y el botón que los manda por la API (no se repite ninguno; la primera vez en una empresa sale uno solo). Como las recibidas
// (SYN2b): se confirma con la lista y el resultado sale con contenido (regla 8). Mirar no escribe nada en ERP10.

import { useState } from 'react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { mesEnPalabras } from '@/modules/conta/erp10/salida'
import { importeTxt } from '@/modules/conta/erp10/libroIngresos'
import { fraseEnvioApi, leerOtrosPorSalir, mandarOtrosPorApi, type SalidaQue } from '@/modules/conta/services/libroIngresosService'

const TEXTOS: Record<SalidaQue, { titulo: (mes: string) => string; uno: string; varios: string; boton: string; sin: string; cuerpo: string }> = {
  otros: { titulo: (mes) => `Otros ingresos y gastos de ${mes}`, uno: 'otro movimiento', varios: 'otros movimientos', boton: 'Mandar los otros', sin: 'todos los otros movimientos de los libros de Sumied están en ERP10 (o no pueden ir por la API, abajo).', cuerpo: 'con su número de Sumied' },
  bienes: { titulo: () => 'Bienes de inversión', uno: 'bien', varios: 'bienes', boton: 'Mandar los bienes', sin: 'todos los bienes de Sumied están en ERP10.', cuerpo: 'con su código de Sumied y sin proveedor' },
}
const plural = (n: number, t: { uno: string; varios: string }) => `${n} ${n === 1 ? t.uno : t.varios}`

export function OtrosBienesPorSalir({ que, companyId, mes, ocupado }: { que: SalidaQue; companyId: string; mes: string; ocupado: boolean }) {
  const t = TEXTOS[que]
  const [vuelta, setVuelta] = useState(0)
  const r = useLeer(() => leerOtrosPorSalir(que, companyId, mes), `${companyId}:${que}-por-salir:${que === 'otros' ? mes : ''}:${vuelta}`)
  const [confirmar, setConfirmar] = useState(false)
  const [haciendo, setHaciendo] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const lista = r.datos?.porSalir ?? []
  const noSalen = r.datos?.noSalen ?? []
  const total = lista.reduce((s, x) => s + x.total, 0)
  const mesTxt = mesEnPalabras(mes)

  async function mandar() {
    setConfirmar(false); setHecho(null); setFallo(null)
    try {
      setHaciendo(`Mandando ${t.varios} a ERP10…`)
      const e = await mandarOtrosPorApi(que, companyId, { mes, ids: lista.map((x) => x.id), avance: (h) => setHaciendo(`Mandando ${t.varios} a ERP10… ${h} de ${lista.length}`) })
      const frase = fraseEnvioApi(e)
      if (e.resultados.some((x) => x.estado === 'no_pudo' || x.estado === 'no_cuadra')) setFallo(`Se ha parado: ${frase}`)
      else if (e.primeraSola && e.quedan) setHecho(`${frase} Compruébalo en ERP10 y vuelve a pulsar «${t.boton}» para los demás.`)
      else setHecho(`Hecho. ${frase}`)
    } catch (err) {
      setFallo(`Se ha parado: ${err instanceof Error ? err.message : 'ERP10 no ha contestado'}. Lo que ya entró no se repite: vuelve a pulsar «${t.boton}».`)
    } finally {
      setHaciendo(null)
      setVuelta((v) => v + 1)
    }
  }

  if (r.error) return <p className="cxe-aviso-linea" role="status" data-prueba={`${que}-por-salir-error`}>No se han podido mirar {t.varios}: {r.error}</p>
  if (!r.datos) return null
  return (
    <div data-prueba={`${que}-por-salir`}>
      <p className={`cxe-nuevo${lista.length ? '' : ' cxe-nuevo-bien'}`} role="status" style={{ margin: 0 }}>
        <span className="cxe-nuevo-texto">
          <strong>{t.titulo(mesTxt)}:</strong>{' '}
          {lista.length ? `${plural(lista.length, t)} de Sumied ${lista.length === 1 ? 'falta' : 'faltan'} en ERP10 (${importeTxt(total)} €).` : noSalen.length && que === 'bienes' ? 'no hay ninguno para mandar.' : t.sin}
          {noSalen.length > 0 && ` ${noSalen.length} no pueden ir por la API: ${noSalen.map((x) => `${x.numero} (${x.porque})`).join(' · ')}.`}
        </span>
        {lista.length > 0 && !confirmar && (
          <button type="button" className="cxe-sec" disabled={ocupado || !!haciendo} data-prueba={`mandar-${que}`} onClick={() => setConfirmar(true)}>
            {t.boton} ({lista.length})
          </button>
        )}
      </p>
      {confirmar && (
        <div className="cxe-nuevo cxe-nuevo-mal" role="group" aria-label={`Confirmar el envío: ${t.varios}`} data-prueba={`confirmar-${que}`} style={{ margin: 0 }}>
          <div className="cxe-nuevo-texto">
            <strong>Se van a mandar {plural(lista.length, t)} ({importeTxt(total)} €) a ERP10, {t.cuerpo}.</strong>{' '}
            Lo que entra en ERP10 no se puede borrar ni cambiar desde Sumied: si luego lo cambias aquí, ERP10 se queda con lo de ahora. Si ya está allí, no se repite.
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              {lista.map((x) => <li key={x.id}>{x.fecha.split('-').reverse().join('/')} · {x.numero} · {x.concepto} · {importeTxt(x.total)} €</li>)}
            </ul>
          </div>
          <button type="button" className="cxe-sec" onClick={() => setConfirmar(false)}>Cancelar</button>
          <button type="button" className="cxe-grande" disabled={!!haciendo} onClick={() => { void mandar() }}>{t.boton}</button>
        </div>
      )}
      {haciendo && <p className="cxe-aviso-linea" role="status" aria-busy="true">{haciendo}</p>}
      {hecho && <p className="cxe-aviso-linea cxe-linea-bien" role="status" data-prueba={`${que}-hecho`}>{hecho}</p>}
      {fallo && <p className="cxe-estado cxe-mal" role="alert" data-prueba={`${que}-fallo`}>{fallo}</p>}
    </div>
  )
}
