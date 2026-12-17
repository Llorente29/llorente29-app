// src/modules/conta/gestoria/g05/CuadreDelCobro.tsx
//
// C5b (17/12) · En «Revisar el cobro», el cuadre del mes (cuadreCobro.ts): cada nota de la nota al banco, los abonos de
// GoCardless con su desglose y su movimiento del banco, los ingresos de GoCardless que no son de ningún abono, y cuánto
// tarda GoCardless en abonar. Lo que no cuadra y lo parado, arriba y en rojo o ámbar; nada se esconde (regla 7). Solo pinta.

import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import { nombreDelMes } from '../../../../../supabase/functions/_shared/cobro/recibo'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { NOMBRE_PASO, PASOS, type Cuadre, type Estado, type FilaCuadre } from './cuadreCobro'
import type { OpcionesDevuelto } from './datos'
import { VolverAPasar } from './VolverAPasar'

/** C6 · Volver a pasar el cargo devuelto de una nota (si la pantalla lo da). */
export interface Reintento {
  leer: (recibo: string) => Promise<OpcionesDevuelto>
  alPasar: (recibo: string, dia: string, confirmar: { nota: string; dia: string; cent: number }) => Promise<string>
}

const TONO: Record<Estado, 'mal' | 'aviso' | 'bien' | undefined> = { no_cuadra: 'mal', parada: 'aviso', en_curso: undefined, cuadra: 'bien', devuelto: 'aviso', fuera: undefined }
const ETIQUETA: Record<Estado, string> = { no_cuadra: 'No cuadra', parada: 'Parada', en_curso: 'En curso', cuadra: 'Cuadra', devuelto: 'Devuelta', fuera: 'Fuera' }
const ddmm = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—')
const mesCorto = (m: string) => `${nombreDelMes(m)} ${m.slice(0, 4)}`

export function CuadreDelCobro({ cuadre, rutaFicha, reintento }: { cuadre: Cuadre; rutaFicha: (clienteId: string) => string; reintento?: Reintento }) {
  const [abierta, setAbierta] = useState<string | null>(null)
  const mes = nombreDelMes(cuadre.mes)
  const t = cuadre.totales
  const etiqueta = (e: Estado) => <span className="g5-etiqueta" data-tono={TONO[e]}>{ETIQUETA[e]}</span>
  const nombre = (f: FilaCuadre) => (f.clienteId ? <Link to={rutaFicha(f.clienteId)}>{f.cliente}</Link> : f.cliente)
  const conProblema = cuadre.problemas > 0
  return (
    <section className="g4-bloque g5-cuadre" aria-labelledby="g5-cuadre" data-prueba="cuadre-del-cobro">
      <div className="g4-bloque-cabecera">
        <h2 id="g5-cuadre" className="g4-bloque-titulo">Cuadre del cobro · {mes}</h2>
        <span className="g5-estado" data-tono={conProblema ? 'aviso' : 'bien'} data-prueba="cuadre-estado">
          {conProblema ? `${cuadre.problemas} ${cuadre.problemas === 1 ? 'cosa sin cuadrar' : 'cosas sin cuadrar'}` : cuadre.filas.length ? '✓ Todo cuadra o va en plazo' : 'Nada que cuadrar todavía'}
        </span>
      </div>
      <p className="g5-apoyo">
        Cada nota, de la nota al banco: {euros(t.notasCent)} en notas · {euros(t.cargadoCent)} cargados en GoCardless · {euros(t.cobradoCent)} cobrados ·
        {' '}{euros(t.abonadoCent)} abonados por GoCardless · {euros(t.enBancoCent)} en el banco{t.devueltoCent ? ` · ${euros(t.devueltoCent)} devueltos (los lleva el recobro)` : ''}.
      </p>
      <ol className="g5-pasos g5-cuadre-pasos" aria-label="Dónde está cada cargo">
        {PASOS.map((p) => (
          <li key={p} className="g5-paso" data-estado={cuadre.enPaso[p] ? 'ahora' : undefined}>
            <span className="g5-paso-bola">{cuadre.enPaso[p]}</span>
            <span className="g5-paso-textos"><span className="g5-paso-t">{NOMBRE_PASO[p]}</span></span>
          </li>
        ))}
      </ol>

      {cuadre.filas.length > 0 && (
        <div className="g5-tabla-caja">
          <table className="g5-tabla" aria-label={`Cuadre de cada cargo de ${mes}`} data-prueba="cuadre-filas">
            <thead><tr><th scope="col">Nota</th><th scope="col">Cliente</th><th scope="col" className="g5-num">Importe</th><th scope="col">Cargo</th><th scope="col">Paso</th><th scope="col">Cómo está</th><th scope="col">Qué pasa</th></tr></thead>
            <tbody>
              {cuadre.filas.map((f) => (
                <Fragment key={f.clave}>
                <tr data-estado={f.estado}>
                  <td>{f.numero ?? '—'}</td>
                  <td>{nombre(f)}</td>
                  <td className="g5-num">{euros(f.cargoCent ?? f.notaCent ?? 0)}</td>
                  <td>{ddmm(f.cargoEl)}</td>
                  <td>{NOMBRE_PASO[f.paso]}</td>
                  <td>{etiqueta(f.estado)}</td>
                  <td>{f.texto}{f.factura ? ` Factura ${f.factura}.` : ''}
                    {reintento && f.reintento && f.notaId && abierta !== f.notaId && (
                      <>{' '}<button type="button" className="g4-boton" onClick={() => setAbierta(f.notaId)} data-prueba="volver-a-pasar">Volver a pasar…</button></>
                    )}
                  </td>
                </tr>
                {reintento && abierta && abierta === f.notaId && (
                  <tr><td colSpan={7}>
                    <VolverAPasar recibo={abierta} leer={reintento.leer} alPasar={(dia, c) => reintento.alPasar(abierta, dia, c)} alCerrar={() => setAbierta(null)} />
                  </td></tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {cuadre.abonos.length > 0 && (
        <>
          <h3 className="g5-subtitulo">Abonos de GoCardless con cargos de {mes}</h3>
          <div className="g5-tabla-caja">
            <table className="g5-tabla" aria-label={`Abonos de GoCardless de ${mes}`} data-prueba="cuadre-abonos">
              <thead><tr><th scope="col">Llegada</th><th scope="col">Referencia</th><th scope="col" className="g5-num">Cobros</th><th scope="col" className="g5-num">Cobrado</th>
                <th scope="col" className="g5-num">Comisión</th><th scope="col" className="g5-num">Descontado</th><th scope="col" className="g5-num">Neto</th><th scope="col">Banco</th><th scope="col">Qué pasa</th></tr></thead>
              <tbody>
                {cuadre.abonos.map((a) => (
                  <tr key={a.id} data-estado={a.estado}>
                    <td>{ddmm(a.llegada)}</td>
                    <td>{a.referencia ?? a.id}</td>
                    <td className="g5-num">{a.cobros}</td>
                    <td className="g5-num">{euros(a.cobradoCent)}</td>
                    <td className="g5-num">{euros(a.comisionCent)}</td>
                    <td className="g5-num">{a.descontadoCent ? euros(a.descontadoCent) : '—'}</td>
                    <td className="g5-num">{euros(a.netoCent)}</td>
                    <td>{etiqueta(a.estado)}</td>
                    <td>{a.texto}{a.descuentos.length ? ` ${a.descuentos.join(' · ')}.` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {cuadre.sueltos.length > 0 && (
        <p className="g5-frase" data-tono="mal" role="alert" data-prueba="cuadre-sueltos">
          {cuadre.sueltos.length === 1 ? 'Un ingreso de GoCardless en el banco no es' : `${cuadre.sueltos.length} ingresos de GoCardless en el banco no son`} de ningún abono leído:
          {' '}{cuadre.sueltos.map((m) => `${ddmm(m.fecha)} · ${euros(m.importeCent)}`).join(', ')}. Míralo en GoCardless.
        </p>
      )}

      <h3 className="g5-subtitulo">Cuánto tarda GoCardless en abonar</h3>
      <p className="g5-apoyo" data-prueba="cuadre-plazo">
        {cuadre.plazo.medido
          ? <>En esta cuenta, {cuadre.plazo.normal} {cuadre.plazo.normal === 1 ? 'día hábil' : 'días hábiles'} del cargo al abono (lo más habitual de los 6 meses de antes).
            {' '}En SEPA lo normal son {cuadre.plazo.sepa}{cuadre.plazo.normal > cuadre.plazo.sepa + 1 ? ': GoCardless retiene el dinero más de lo normal; puede ser un retraso de abono puesto a la cuenta (por riesgo o por verificación), que se pide quitar a su soporte' : ''}.
            {' '}<a href="https://support.gocardless.com/hc/en-gb/articles/211536409" target="_blank" rel="noreferrer">Plazos de GoCardless</a>.</>
          : <>Aún no hay abonos de antes con los que medirlo: se espera lo normal en SEPA, {cuadre.plazo.sepa} días hábiles.</>}
      </p>
      {cuadre.plazo.meses.length > 0 && (
        <div className="g5-tabla-caja">
          <table className="g5-tabla g5-tabla-corta" aria-label="Días hábiles del cargo al abono, por mes">
            <thead><tr><th scope="col">Mes del cargo</th><th scope="col" className="g5-num">Cobros abonados</th><th scope="col" className="g5-num">Del cargo al abono (media)</th><th scope="col" className="g5-num">El que más</th><th scope="col" className="g5-num">Del abono al banco</th></tr></thead>
            <tbody>
              {cuadre.plazo.meses.map((m) => (
                <tr key={m.mes}><td>{mesCorto(m.mes)}</td><td className="g5-num">{m.cobros}</td><td className="g5-num">{m.media.toLocaleString('es-ES')}</td><td className="g5-num">{m.max}</td>
                  <td className="g5-num">{m.alBanco === null ? '—' : m.alBanco.toLocaleString('es-ES')}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
