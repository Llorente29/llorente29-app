// src/modules/conta/estimacion/Ajustes130.tsx
//
// M130 (14/12) · En la ficha de la empresa (con estimación directa), lo del modelo 130 que no sale de los libros:
//   · la amortización del año de cada actividad SIN fichas de bienes de inversión, tecleada aquí (el 130 pone una cuarta
//     parte por trimestre, acumulada, y avisa de que no sale de fichas); BIE1: con fichas en Inmovilizado, cuentan las fichas;
//   · el rendimiento neto del año anterior, para la minoración de la casilla 13 (CIE2: sin teclear, sale del 130 del 4T
//     del año anterior presentado, o es 0 si ninguna actividad estaba de alta; aquí se enseña cuál usará el 130);
//   · P27b · la Renta de dos años antes (cifra de negocios, cuota diferencial, pagos fraccionados), de la que salen el 19 % y la
//     exoneración del 130 desde 2027 (RDL 43/2026); se enseña solo con el RDL convalidado (RDL_43_2026_CONVALIDADO);
//   · si al presentar el 130 Sumied propone bloquear los meses del trimestre: lo que diga el despacho (su valor por
//     defecto, que se cambia aquí mismo para todas sus empresas) o sí o no para esta empresa.
// Cada guardado confirma con lo guardado o dice por qué no (regla 8).

import { useState } from 'react'
import { Save } from 'lucide-react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import type { ActividadFicha } from '@/modules/conta/services/estimacionService'
import { guardarAjustes130, guardarAmortizacion, guardarDespacho, guardarExistencias, guardarRentaReferencia, leerAjustes130, leerModelos, leerRentaReferencia, presentadosDe, type RentaTecleada } from '@/modules/conta/services/modelo130Service'
import { rendimientoAnterior130 } from './modelo130'
import { DESDE_EJERCICIO, RDL_43_2026_CONVALIDADO, ejercicioDeReferencia, exoneracion130, porcentaje130, type Referencia130 } from './pagoFraccionado130'
import { eur } from './libro'

const aTexto = (c: number | null | undefined) => (c === null || c === undefined ? '' : eur(c))

export function Ajustes130({ accountId, companyId, actividades }: { accountId: string; companyId: string; actividades: ActividadFicha[] }) {
  const anioHoy = Number(hoyEnMadrid().slice(0, 4))
  const [anio, setAnio] = useState(anioHoy)
  const [vuelta, setVuelta] = useState(0)
  const r = useLeer(async () => {
    const [aj, ant, renta] = await Promise.all([leerAjustes130(accountId, companyId, anio), leerModelos(accountId, companyId, anio - 1),
      RDL_43_2026_CONVALIDADO && anio >= DESDE_EJERCICIO ? leerRentaReferencia(accountId, companyId, ejercicioDeReferencia(anio)) : Promise.resolve(null)])
    const cuarto = presentadosDe(ant.modelos).find((p) => p.trimestre === 4) ?? null
    return { ...aj, renta, sinTeclear: rendimientoAnterior130({ anio, tecleado: null, cuartoAnterior: cuarto, inicios: actividades.map((x) => x.inicio ?? null) }) }
  }, `${companyId}:ajustes130:${anio}:${vuelta}`)
  const [amort, setAmort] = useState<Record<string, string>>({})
  const [exis, setExis] = useState<Record<string, { i?: string; f?: string }>>({})
  const [rend, setRend] = useState<string | null>(null)
  const [prop, setProp] = useState<'despacho' | 'si' | 'no' | null>(null)
  const [renta, setRenta] = useState<RentaTecleada | null>(null)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'mal'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const a = r.datos
  const propActual: 'despacho' | 'si' | 'no' = a?.proponerBloqueo === null || a?.proponerBloqueo === undefined ? 'despacho' : a.proponerBloqueo ? 'si' : 'no'
  const rendValor = rend ?? aTexto(a?.rendimientoAnterior)
  const propValor = prop ?? propActual

  async function hacer(f: () => Promise<string>) {
    setOcupado(true); setAviso(null)
    try { setAviso({ tono: 'ok', texto: await f() }); setAmort({}); setExis({}); setRend(null); setProp(null); setRenta(null); setVuelta((v) => v + 1) }
    catch (x) { setAviso({ tono: 'mal', texto: x instanceof Error ? x.message : String(x) }) } finally { setOcupado(false) }
  }

  return (
    <div className="au-bloque" aria-label="Modelo 130" data-prueba="ficha-130">
      <h3>Modelo 130 · {anio}</h3>
      <div className="au-fila">
        <label className="au-campo"><span>Año</span><input className="au-control" type="number" style={{ width: 80 }} aria-label="Año del 130" value={anio} onChange={(x) => { setAnio(Number(x.target.value) || anioHoy); setAmort({}); setExis({}); setRend(null) }} /></label>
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
      <table className="au-lineas" style={{ maxWidth: 760, marginTop: 12 }} data-prueba="existencias-130">
        <thead><tr><th>Actividad</th><th className="au-num">Existencias iniciales (€)</th><th className="au-num">Existencias finales (€)</th><th /></tr></thead>
        <tbody>
          {actividades.filter((x) => x.viva).map((x) => {
            const g = a?.existencias.get(x.id)
            const ini0 = g ? aTexto(g.inicial) : aTexto(a?.existenciasAnteriores.get(x.id))
            const fin0 = g ? aTexto(g.final) : ''
            const ini = exis[x.id]?.i ?? ini0, fin = exis[x.id]?.f ?? fin0
            const cambiado = exis[x.id] !== undefined && (ini !== (g ? aTexto(g.inicial) : '') || fin !== fin0)
            return (
              <tr key={x.id}>
                <td>{x.numero ? `${x.numero} · ` : ''}{x.descripcion}</td>
                <td><input className="au-control" style={{ textAlign: 'right', width: 140 }} inputMode="decimal" aria-label={`Existencias iniciales de ${anio} de ${x.descripcion}`} value={ini} placeholder="0,00" onChange={(y) => setExis((m) => ({ ...m, [x.id]: { ...m[x.id], i: y.target.value } }))} /></td>
                <td><input className="au-control" style={{ textAlign: 'right', width: 140 }} inputMode="decimal" aria-label={`Existencias finales de ${anio} de ${x.descripcion}`} value={fin} placeholder="0,00" onChange={(y) => setExis((m) => ({ ...m, [x.id]: { ...m[x.id], f: y.target.value } }))} /></td>
                <td><button type="button" className="au-hb" data-tipo={cambiado ? 'pri' : undefined} disabled={!cambiado || ocupado} onClick={() => void hacer(() => guardarExistencias(companyId, x.id, anio, ini, fin))}><Save aria-hidden /> Guardar</button></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="au-nota" style={{ margin: '4px 0 10px' }}>Solo para actividades con almacén (comercio). Si las existencias finales son menores que las iniciales, la diferencia es gasto (grupo 02); si son mayores, ingreso (grupo 09). Va al libro el 31/12, así que entra en el 130 del 4.º trimestre y en la Renta. Las iniciales se proponen con las finales del año anterior; teclea las finales (0 si no quedan). No apuntes además la variación como otro gasto o ingreso de esos grupos: se contaría dos veces.</p>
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
      {RDL_43_2026_CONVALIDADO && anio >= DESDE_EJERCICIO && <RentaReferencia anio={anio} guardada={a?.renta ?? null} valor={renta} cambiar={setRenta} ocupado={ocupado || !a}
        guardar={(v) => void hacer(() => guardarRentaReferencia(companyId, ejercicioDeReferencia(anio), v))} />}
    </div>
  )
}

/** P27b · La Renta de dos años antes: de ella salen el 19 % de la casilla 04 y la exoneración del 130 (RDL 43/2026). */
function RentaReferencia({ anio, guardada, valor, cambiar, ocupado, guardar }: {
  anio: number; guardada: Referencia130 | null; valor: RentaTecleada | null; cambiar: (v: RentaTecleada) => void; ocupado: boolean; guardar: (v: RentaTecleada) => void
}) {
  const ref = ejercicioDeReferencia(anio)
  const actual: RentaTecleada = {
    cifraNegocios: aTexto(guardada?.cifraNegocios), diasActividad: guardada?.diasActividad ? String(guardada.diasActividad) : '', sinActividad: guardada?.sinActividad === true,
    cuotaDiferencial: aTexto(guardada?.cuotaDiferencial), pagosFraccionados: aTexto(guardada?.pagosFraccionados),
  }
  const v = valor ?? actual
  const cambiado = JSON.stringify(v) !== JSON.stringify(actual)
  const pon = (k: keyof RentaTecleada, x: string | boolean) => cambiar({ ...v, [k]: x })
  const pago = porcentaje130(anio, guardada)
  const exo = exoneracion130(anio, guardada)
  const campo = (k: 'cifraNegocios' | 'cuotaDiferencial' | 'pagosFraccionados', texto: string) => (
    <label className="au-campo"><span>{texto}</span>
      <input className="au-control" style={{ textAlign: 'right', width: 150 }} inputMode="decimal" aria-label={`${texto} de ${ref}`} placeholder="Sin poner" value={v[k]} onChange={(x) => pon(k, x.target.value)} /></label>
  )
  return (
    <div data-prueba="ficha-130-renta-referencia" style={{ marginTop: 12 }}>
      <h4 style={{ margin: '0 0 6px' }}>Renta de {ref} · decide el 130 de {anio}</h4>
      <div className="au-fila" style={{ flexWrap: 'wrap' }}>
        {campo('cifraNegocios', 'Cifra de negocios')}
        <label className="au-campo"><span>Días de actividad (si empezó en {ref})</span>
          <input className="au-control" style={{ textAlign: 'right', width: 90 }} inputMode="numeric" aria-label={`Días de actividad de ${ref}`} placeholder="Año entero" value={v.diasActividad} onChange={(x) => pon('diasActividad', x.target.value)} /></label>
        {campo('cuotaDiferencial', 'Cuota diferencial (− a devolver)')}
        {campo('pagosFraccionados', 'Pagos fraccionados (130/131)')}
        <label className="au-campo"><span>Sin actividad en {ref}</span><input type="checkbox" aria-label={`Sin actividad en ${ref}`} checked={v.sinActividad} onChange={(x) => pon('sinActividad', x.target.checked)} /></label>
        <button type="button" className="au-hb" data-tipo={cambiado ? 'pri' : undefined} disabled={ocupado || !cambiado} onClick={() => guardar(v)}><Save aria-hidden /> Guardar</button>
      </div>
      <p className="au-nota" style={{ margin: '4px 0 0' }}>
        Con lo guardado, la casilla 04 del 130 de {anio} va al <b>{pago.porcentaje} %</b> ({pago.motivo}) y {exo.exento === true ? <b>no hay obligación de presentarlo</b> : exo.exento === false ? 'hay que presentarlo' : 'no se sabe si hay que presentarlo'} ({exo.motivo}). Cifra de negocios por debajo de 250.000 €: 19 %; por debajo de 85.000 € y Renta a devolver al menos los pagos fraccionados: exonerado (RDL 43/2026).
      </p>
    </div>
  )
}
