// src/modules/conta/estimacion/Ajustes130.tsx
//
// M130 (14/12) · En la ficha de la empresa (con estimación directa), lo del modelo 130 que no sale de los libros:
//   · la amortización del año de cada actividad SIN fichas de bienes de inversión, tecleada aquí (el 130 pone una cuarta
//     parte por trimestre, acumulada, y avisa de que no sale de fichas); BIE1: con fichas en Inmovilizado, cuentan las fichas;
//   · el rendimiento neto del año anterior, para la minoración de la casilla 13 (CIE2: sin teclear, sale del 130 del 4T
//     del año anterior presentado, o es 0 si ninguna actividad estaba de alta; aquí se enseña cuál usará el 130);
//   · si al presentar el 130 Sumied propone bloquear los meses del trimestre: lo que diga el despacho (su valor por
//     defecto, que se cambia aquí mismo para todas sus empresas) o sí o no para esta empresa.
// Cada guardado confirma con lo guardado o dice por qué no (regla 8).

import { useState } from 'react'
import { Save } from 'lucide-react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import type { ActividadFicha } from '@/modules/conta/services/estimacionService'
import { guardarAjustes130, guardarAmortizacion, guardarDespacho, leerAjustes130, leerModelos, presentadosDe } from '@/modules/conta/services/modelo130Service'
import { rendimientoAnterior130 } from './modelo130'
import { eur } from './libro'

const aTexto = (c: number | null | undefined) => (c === null || c === undefined ? '' : eur(c))

export function Ajustes130({ accountId, companyId, actividades }: { accountId: string; companyId: string; actividades: ActividadFicha[] }) {
  const anioHoy = Number(hoyEnMadrid().slice(0, 4))
  const [anio, setAnio] = useState(anioHoy)
  const [vuelta, setVuelta] = useState(0)
  const r = useLeer(async () => {
    const [aj, ant] = await Promise.all([leerAjustes130(accountId, companyId, anio), leerModelos(accountId, companyId, anio - 1)])
    const cuarto = presentadosDe(ant.modelos).find((p) => p.trimestre === 4) ?? null
    return { ...aj, sinTeclear: rendimientoAnterior130({ anio, tecleado: null, cuartoAnterior: cuarto, inicios: actividades.map((x) => x.inicio ?? null) }) }
  }, `${companyId}:ajustes130:${anio}:${vuelta}`)
  const [amort, setAmort] = useState<Record<string, string>>({})
  const [rend, setRend] = useState<string | null>(null)
  const [prop, setProp] = useState<'despacho' | 'si' | 'no' | null>(null)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const a = r.datos
  const propActual: 'despacho' | 'si' | 'no' = a?.proponerBloqueo === null || a?.proponerBloqueo === undefined ? 'despacho' : a.proponerBloqueo ? 'si' : 'no'
  const rendValor = rend ?? aTexto(a?.rendimientoAnterior)
  const propValor = prop ?? propActual

  async function hacer(f: () => Promise<string>) {
    setOcupado(true); setAviso(null)
    try { setAviso({ tono: 'ok', texto: await f() }); setAmort({}); setRend(null); setProp(null); setVuelta((v) => v + 1) }
    catch (x) { setAviso({ tono: 'mal', texto: x instanceof Error ? x.message : String(x) }) } finally { setOcupado(false) }
  }

  return (
    <div className="au-bloque" aria-label="Modelo 130" data-prueba="ficha-130">
      <h3>Modelo 130 · {anio}</h3>
      <div className="au-fila">
        <label className="au-campo"><span>Año</span><input className="au-control" type="number" style={{ width: 80 }} aria-label="Año del 130" value={anio} onChange={(x) => { setAnio(Number(x.target.value) || anioHoy); setAmort({}); setRend(null) }} /></label>
      </div>
      {aviso && <div className="au-caja" data-tono={aviso.tono} role="status" style={{ marginBottom: 8 }}><span className="au-ic">{aviso.tono === 'ok' ? '✓' : '!'}</span><div>{aviso.texto}</div></div>}
      {r.error && <div className="au-caja" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{r.error}</div></div>}
      <table className="au-lineas" style={{ maxWidth: 640 }}>
        <thead><tr><th>Actividad</th><th className="au-num">Amortización del año (€)</th><th /></tr></thead>
        <tbody>
          {actividades.filter((x) => x.viva).map((x) => {
            const actual = aTexto(a?.amortizaciones.get(x.id))
            const val = amort[x.id] ?? actual
            return (
              <tr key={x.id}>
                <td>{x.numero ? `${x.numero} · ` : ''}{x.descripcion}</td>
                <td><input className="au-control" style={{ textAlign: 'right', width: 140 }} inputMode="decimal" aria-label={`Amortización de ${anio} de ${x.descripcion}`} value={val} placeholder="0,00" onChange={(y) => setAmort((m) => ({ ...m, [x.id]: y.target.value }))} /></td>
                <td><button type="button" className="au-hb" data-tipo={val !== actual ? 'pri' : undefined} disabled={val === actual || ocupado} onClick={() => void hacer(() => guardarAmortizacion(companyId, x.id, anio, val))}><Save aria-hidden /> Guardar</button></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="au-nota" style={{ margin: '4px 0 10px' }}>Una actividad con fichas en Inmovilizado amortiza por sus fichas, y lo de aquí no cuenta. Sin fichas, la amortización del año se teclea aquí: el 130 pone una cuarta parte en cada trimestre, acumulada, y lo avisa en sus comprobaciones.</p>
      <div className="au-fila">
        <label className="au-campo"><span>Rendimiento neto de {anio - 1} (casilla 13)</span>
          <input className="au-control" style={{ textAlign: 'right', width: 160 }} inputMode="decimal" aria-label={`Rendimiento neto de ${anio - 1}`} placeholder="Sin poner" value={rendValor} onChange={(x) => setRend(x.target.value)} /></label>
        <label className="au-campo"><span>Al presentar el 130</span>
          <select className="au-control" aria-label="Al presentar el 130" value={propValor} onChange={(x) => setProp(x.target.value as 'despacho' | 'si' | 'no')}>
            <option value="despacho">Lo que diga el despacho ({a?.proponerDespacho === false ? 'no proponer' : 'proponer'} bloquear los meses)</option>
            <option value="si">Proponer bloquear los meses del trimestre</option>
            <option value="no">No proponer bloquear los meses</option>
          </select></label>
        <button type="button" className="au-hb" data-tipo={rendValor !== aTexto(a?.rendimientoAnterior) || propValor !== propActual ? 'pri' : undefined}
          disabled={ocupado || !a || (rendValor === aTexto(a?.rendimientoAnterior) && propValor === propActual)}
          onClick={() => void hacer(() => guardarAjustes130(companyId, anio, rendValor, propValor === 'despacho' ? null : propValor === 'si'))}><Save aria-hidden /> Guardar</button>
      </div>
      <p className="au-nota" style={{ margin: '0 0 6px' }}>
        Con un rendimiento de {anio - 1} de 12.000 € o menos, el 130 resta de 25 a 100 € por trimestre (art. 110.3 c del Reglamento del IRPF).
        {' '}<span data-prueba="rendimiento-sin-teclear">{a?.sinTeclear
          ? <>Sin teclear, el 130 usa <b>{eur(a.sinTeclear.importe)} €</b> ({a.sinTeclear.texto}){a.rendimientoAnterior !== null ? '; ahora manda el tecleado' : ''}. Con la Renta de {anio - 1} presentada, teclea su rendimiento neto (casilla 0224) si es otro.</>
          : <>Sin teclear, el 130 no minora: el 4T de {anio - 1} no está presentado. Sin actividad ese año, pon 0.</>}</span>
        {' '}Valor del despacho para todas sus empresas: <b>{a?.proponerDespacho === false ? 'no proponer' : 'proponer'}</b>.{' '}
        <button type="button" className="m1-enlace" disabled={ocupado || !a} onClick={() => void hacer(() => guardarDespacho(accountId, a?.proponerDespacho === false))}>
          Cambiarlo a «{a?.proponerDespacho === false ? 'proponer' : 'no proponer'}» para todo el despacho</button>
      </p>
    </div>
  )
}
