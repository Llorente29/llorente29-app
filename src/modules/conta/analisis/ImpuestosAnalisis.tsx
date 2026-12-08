// src/modules/conta/analisis/ImpuestosAnalisis.tsx
//
// E6ci · «Análisis» › «Impuestos» (maqueta E6, estado 13, aprobada por Julio el 07/12): cuatro cifras (IVA del
// periodo, retenciones, sociedades del año y pagos a cuenta hechos) y la lista de lo último presentado, con su
// justificante, y de lo que toca presentar. Lee lo mismo que las pantallas de Impuestos (services/analisisService.ts);
// las cuentas, en lib/analisisImpuestos.ts.

import { useEffect, useState } from 'react'
import { XCircle } from 'lucide-react'
import type { InformeCliente } from '@/modules/conta/lib/informeCliente'
import { lineaPyg } from '@/modules/conta/lib/informeCliente'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { cifra, nombreMes } from '@/modules/conta/lib/analisis'
import { TEXTO_ESTADO, importeLista, impuestosDelAnalisis, type ImpuestosAnalisis as Datos } from '@/modules/conta/lib/analisisImpuestos'
import { leerImpuestosDelMes, type DatosImpuestos } from '@/modules/conta/services/analisisService'
import { enlaceJustificante } from '@/modules/conta/services/impuestosService'
import './e6ci.css'

/** El resultado antes de impuestos de lo que va de año (línea C del modelo; si no está, el último total). */
function antesDeImpuestos(inf: InformeCliente): number {
  const c = lineaPyg(inf, '=C')
  if (c) return c.anio
  const tot = inf.pyg.lineas.filter((l) => l.total)
  return tot.length ? tot[tot.length - 1].anio : 0
}

/** Lee lo de Impuestos del mes y pinta la pestaña. */
export default function ImpuestosConDatos({ inf }: { inf: InformeCliente }) {
  const clave = `${inf.empresa.id}|${inf.mes}`
  const [r, setR] = useState<{ clave: string; datos: DatosImpuestos | null; error: string | null } | null>(null)
  const [vuelta, setVuelta] = useState(0)
  useEffect(() => {
    let vivo = true
    leerImpuestosDelMes(inf.empresa.id, inf.mes, hoyEnMadrid()).then(
      (datos) => { if (vivo) setR({ clave, datos, error: null }) },
      (e: unknown) => { if (vivo) setR({ clave, datos: null, error: e instanceof Error ? e.message : String(e) }) },
    )
    return () => { vivo = false }
  }, [inf.empresa.id, inf.mes, clave, vuelta])
  if (!r || r.clave !== clave) return <p className="an-vacio" role="status">Leyendo los impuestos de {nombreMes(inf.mes)}…</p>
  if (r.error || !r.datos) {
    return (
      <div className="an-error" role="alert">
        <XCircle aria-hidden="true" />
        <span><b>No se han podido leer los impuestos.</b> {r.error}</span>
        <button type="button" className="an-btn" onClick={() => setVuelta((v) => v + 1)}>Volver a leer</button>
      </div>
    )
  }
  const datos = impuestosDelAnalisis({ mes: inf.mes, ...r.datos, resultadoAntesDeImpuestos: antesDeImpuestos(inf) })
  return <ImpuestosAnalisis datos={datos} />
}

/** Lo que se ve, sin leer nada (se prueba pintado: tests/unit/modules/conta/e6ci/pestanas.test.tsx). */
export function ImpuestosAnalisis({ datos }: { datos: Datos }) {
  const [fallo, setFallo] = useState<string | null>(null)
  const abrir = async (ruta: string) => {
    setFallo(null)
    try { window.open(await enlaceJustificante(ruta), '_blank', 'noopener') } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) }
  }
  return (
    <>
      <div className="an-kpi" role="list" aria-label="Impuestos del periodo">
        {datos.cifras.map((c) => (
          <div key={c.id} role="listitem" title={c.detalle}>
            <span>{c.titulo}</span>
            <b>{c.valor === null ? '—' : cifra(c.valor)}</b>
            <small>{c.nota}</small>
          </div>
        ))}
      </div>

      <section className="an-caja an-caja-pyg" aria-label="Modelos">
        <div className="an-desliza">
          <table className="an-pyg e6ci-imp" aria-label="Modelos presentados y por presentar">
            <thead>
              <tr><th scope="col">Modelo</th><th scope="col">Periodo</th><th scope="col">Estado</th><th scope="col">Importe</th><th scope="col">Presentado</th><th scope="col">Justificante</th></tr>
            </thead>
            <tbody>
              {datos.filas.length === 0 && <tr><td colSpan={6} className="e6ci-nada">No hay nada presentado ni por presentar en estas fechas.</td></tr>}
              {datos.filas.map((f) => (
                <tr key={f.clave} data-estado={f.estado}>
                  <td>{f.modelo} {f.nombre}</td>
                  <td>{f.periodo}</td>
                  <td>{TEXTO_ESTADO[f.estado]}</td>
                  <td>{importeLista(f)}</td>
                  <td>{f.cuando}</td>
                  <td>{f.justificante && <button type="button" className="e6ci-enlace" onClick={() => void abrir(f.justificante!)} aria-label={`Justificante del ${f.modelo} ${f.periodo} en PDF`}>PDF</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {fallo && <p className="an-error" role="alert"><XCircle aria-hidden="true" /><span>No se ha podido abrir el justificante: {fallo}</span></p>}
      {datos.avisos.map((a) => <p key={a} className="an-nota e6ci-pie" role="note">{a}</p>)}
      <p className="an-nota e6ci-pie">Las estimaciones salen de la contabilidad a hoy y cambian hasta que se cierra el periodo. Sociedades, al tipo general del 25 %, sin ajustes ni bases negativas de otros años.</p>
    </>
  )
}
