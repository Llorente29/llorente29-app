// src/modules/conta/libros/RecibidasPorSalir.tsx
//
// SYN2b (18/12) · En «Salida a ERP10» de un autónomo: las recibidas del mes que están en los libros de Sumied y no en ERP10, y el
// botón que las manda por la API (cada una con su PDF; no se repite ninguna; la primera vez en una empresa sale una sola). Antes de
// mandar, se confirma con la lista. El resultado, con contenido (regla 8): «2 escritas en ERP10» o cuál ha fallado y por qué.
// Solo mira ERP10 al pulsar: la lista sale de la función sin escribir nada (contar).

import { useState } from 'react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { mesEnPalabras } from '@/modules/conta/erp10/salida'
import { importeTxt } from '@/modules/conta/erp10/libroIngresos'
import { fraseEnvioApi, leerRecibidasPorSalir, mandarRecibidasPorApi } from '@/modules/conta/services/libroIngresosService'

const TIPO: Record<1 | 5 | 7, string> = { 1: '', 5: ' · intracomunitaria', 7: ' · inversión del sujeto pasivo' }
const recibidasTxt = (n: number) => `${n} recibida${n === 1 ? '' : 's'}`

export function RecibidasPorSalir({ companyId, mes, ocupado }: { companyId: string; mes: string; ocupado: boolean }) {
  const [vuelta, setVuelta] = useState(0)
  const r = useLeer(() => leerRecibidasPorSalir(companyId, mes), `${companyId}:recibidas-por-salir:${mes}:${vuelta}`)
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
      setHaciendo('Mandando las recibidas a ERP10…')
      const e = await mandarRecibidasPorApi(companyId, { mes, ids: lista.map((x) => x.id), avance: (h) => setHaciendo(`Mandando las recibidas a ERP10… ${h} de ${lista.length}`) })
      const frase = fraseEnvioApi(e)
      if (e.resultados.some((x) => x.estado === 'no_pudo' || x.estado === 'no_cuadra')) setFallo(`Se ha parado: ${frase}`)
      else if (e.primeraSola && e.quedan) setHecho(`${frase} Compruébala en ERP10 y vuelve a pulsar «Mandar las recibidas» para las demás.`)
      else setHecho(`Hecho. ${frase}`)
    } catch (err) {
      setFallo(`Se ha parado: ${err instanceof Error ? err.message : 'ERP10 no ha contestado'}. Lo que ya entró no se repite: vuelve a pulsar «Mandar las recibidas».`)
    } finally {
      setHaciendo(null)
      setVuelta((v) => v + 1)
    }
  }

  if (r.error) return <p className="cxe-aviso-linea" role="status" data-prueba="recibidas-por-salir-error">No se han podido mirar las recibidas de {mesTxt}: {r.error}</p>
  if (!r.datos) return null
  return (
    <div data-prueba="recibidas-por-salir">
      <p className={`cxe-nuevo${lista.length ? '' : ' cxe-nuevo-bien'}`} role="status" style={{ margin: 0 }}>
        <span className="cxe-nuevo-texto">
          <strong>Recibidas de {mesTxt}:</strong>{' '}
          {lista.length ? `${recibidasTxt(lista.length)} de los libros de Sumied ${lista.length === 1 ? 'falta' : 'faltan'} en ERP10 (${importeTxt(total)} €).` : 'todas las de los libros de Sumied están en ERP10.'}
          {noSalen.length > 0 && ` ${noSalen.length} no pueden ir por la API: ${noSalen.slice(0, 3).map((x) => `${x.numero} (${x.porque})`).join(' · ')}.`}
        </span>
        {lista.length > 0 && !confirmar && (
          <button type="button" className="cxe-sec" disabled={ocupado || !!haciendo} data-prueba="mandar-recibidas" onClick={() => setConfirmar(true)}>
            Mandar las recibidas ({lista.length})
          </button>
        )}
      </p>
      {confirmar && (
        <div className="cxe-nuevo cxe-nuevo-mal" role="group" aria-label="Confirmar el envío de las recibidas" data-prueba="confirmar-recibidas" style={{ margin: 0 }}>
          <div className="cxe-nuevo-texto">
            <strong>Se van a mandar {recibidasTxt(lista.length)} ({importeTxt(total)} €) a ERP10, cada una con su PDF y con su número del libro.</strong>{' '}
            Lo que entra en ERP10 no se puede borrar ni cambiar desde Sumied. Si una ya está allí, no se repite.
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              {lista.map((x) => <li key={x.id}>{x.fecha.split('-').reverse().join('/')} · {x.proveedor} · {x.numero} · {importeTxt(x.total)} €{TIPO[x.tipo]}</li>)}
            </ul>
          </div>
          <button type="button" className="cxe-sec" onClick={() => setConfirmar(false)}>Cancelar</button>
          <button type="button" className="cxe-grande" disabled={!!haciendo} onClick={() => { void mandar() }}>Mandar las recibidas</button>
        </div>
      )}
      {haciendo && <p className="cxe-aviso-linea" role="status" aria-busy="true">{haciendo}</p>}
      {hecho && <p className="cxe-aviso-linea cxe-linea-bien" role="status" data-prueba="recibidas-hecho">{hecho}</p>}
      {fallo && <p className="cxe-estado cxe-mal" role="alert" data-prueba="recibidas-fallo">{fallo}</p>}
    </div>
  )
}
