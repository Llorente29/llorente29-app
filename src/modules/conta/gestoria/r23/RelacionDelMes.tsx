// src/modules/conta/gestoria/r23/RelacionDelMes.tsx
//
// R23f · «Cobros y facturas del mes» (respuesta 4 al R23, puntos B y C), desde «Facturar el mes». Para un administrativo:
//   · arriba, en una línea y en grande, el cuadre: «Cobrado X · con factura Y · pendiente de aplicar Z · diferencia 0,00».
//     En verde si la diferencia es 0,00 €; en rojo si no, y entonces no se emite (lo dice «Emitir las facturas»);
//   · tres cifras: en una factura de este mes, pagan una factura que ya existía y falta saber de quién son;
//   · «Los cobros»: cada cobro con su fecha, cómo se cobró, el cliente, el importe y dónde está (el número de su factura o
//     el motivo). Filtros en botones y un buscador;
//   · «Las facturas del mes»: la lista para QBO, con el número y la fecha de cada factura (las de Sumied y las de Cegid);
//   · cada lista se baja en PDF y en Excel; «Guardar la relación con su fecha» la deja guardada y ya no cambia.
// Los datos, de conta_qbo_relacion_del_mes (la base); las palabras y las filas, de relacion.ts.

import { useEffect, useMemo, useState } from 'react'
import { euros, mesLargo } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { exportarTabla } from '@/modules/conta/ui/tabla/exportar'
import { guardarRelacion, leerRelacion, leerUltimaGuardada } from '@/modules/conta/services/relacionService'
import { cobroEnPalabras, COLUMNAS_COBROS, COLUMNAS_FACTURAS, cuantos, dondeEnPalabras, fechaCorta, FILTROS, filasCobros, filasFacturas, filasPagosACuenta, filtrarCobros, lineaCuadre, resumenFacturas,
  viaEnPalabras, type FiltroCobros, type Relacion } from './relacion'

export interface PropsRelacionDelMes { empresa: { id: string; nombre: string }; mes: string; alVolver: () => void }

const fechaHora = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

export function RelacionDelMes(p: PropsRelacionDelMes) {
  const [r, setR] = useState<Relacion | null>(null)
  const [guardada, setGuardada] = useState<{ quien: string | null; at: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [pestana, setPestana] = useState<'cobros' | 'facturas'>('cobros')
  const [filtro, setFiltro] = useState<FiltroCobros>('todos')
  const [busca, setBusca] = useState('')
  const [frase, setFrase] = useState<{ tono: 'bien' | 'mal' | 'trabajando'; texto: string } | null>(null)

  useEffect(() => {
    let vivo = true
    Promise.all([leerRelacion(p.empresa.id, p.mes), leerUltimaGuardada(p.empresa.id, p.mes)])
      .then(([a, b]) => { if (vivo) { setR(a); setGuardada(b); setError(null) } }, (e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [p.empresa.id, p.mes, vuelta])

  const cobros = useMemo(() => (r ? filtrarCobros(r.cobros, filtro, busca) : []), [r, filtro, busca])
  const mes = mesLargo(p.mes).toLowerCase()
  const nombreFichero = (que: string) => `${que} ${p.mes} ${p.empresa.nombre}`.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 -]+/g, ' ').replace(/\s+/g, '-').replace(/^-|-$/g, '')

  if (error) return (
    <section className="r21" aria-label="Cobros y facturas del mes">
      <button type="button" className="r23r-volver" onClick={p.alVolver}>‹ Volver a «Facturar el mes»</button>
      <p className="r21-frase" data-tono="mal" role="alert">No se ha podido leer la relación: {error}</p>
      <div className="r21-botones"><button type="button" className="r21-boton" onClick={() => setVuelta((v) => v + 1)}>Volver a intentarlo</button></div>
    </section>
  )
  if (!r) return <p className="r21" role="status">Leyendo los cobros y las facturas de {mes}…</p>

  const rf = resumenFacturas(r)
  const bajar = (que: 'cobros' | 'facturas', formato: 'pdf' | 'xlsx') => {
    const esCobros = que === 'cobros'
    const f = exportarTabla(formato, {
      nombre: nombreFichero(esCobros ? 'Cobros y facturas' : 'Facturas'),
      titulo: esCobros ? `Cobros y facturas de ${mes}` : `Las facturas de ${mes}`,
      subtitulo: `${p.empresa.nombre} · leído el ${r.leidoAt ? fechaHora(r.leidoAt) : '—'}`,
      columnas: (esCobros ? COLUMNAS_COBROS : COLUMNAS_FACTURAS).map((t) => ({ titulo: t, cifra: t === 'Importe' || t === 'Total',
        peso: t === 'Factura' || t.startsWith('Nota') ? 4 : t === 'Cliente' || t === 'Cobro' ? 3 : t === 'Dónde está' ? 2 : 1 })),
      filas: esCobros ? filasCobros(r) : [...filasFacturas(r), ...filasPagosACuenta(r)],
      pie: esCobros ? lineaCuadre(r) : `${r.facturas.length} facturas · ${euros(r.totalFacturasCent)}${r.pagosACuenta.length ? ` · y ${r.pagosACuenta.length} ${r.pagosACuenta.length === 1 ? 'pago a cuenta' : 'pagos a cuenta'} de facturas de antes (al final, sin sumar)` : ''}`,
    })
    setFrase(f ? { tono: 'bien', texto: `Bajado: ${f}.` } : { tono: 'mal', texto: 'No había nada que bajar.' })
  }
  const guardar = async () => {
    setFrase({ tono: 'trabajando', texto: 'Guardando la relación…' })
    try { setFrase({ tono: 'bien', texto: await guardarRelacion(p.empresa.id, p.mes) }); setVuelta((v) => v + 1) }
    catch (e) { setFrase({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
  }

  return (
    <section className="r21" aria-label="Cobros y facturas del mes" data-prueba="relacion">
      <button type="button" className="r23r-volver" data-prueba="volver" onClick={p.alVolver}>‹ Volver a «Facturar el mes»</button>
      <div className="r21-titulo-fila"><h1 className="r21-titulo">Cobros y facturas de {mes}</h1></div>
      <p className="r21-intro">Cada euro cobrado este mes, y dónde está: en una factura de este mes, pagando una factura que ya existía, como suplido recibido (a la 555 del cliente, sin factura hasta que acabe el trámite) o pendiente de saber de quién es. Lo que falta por saber se factura en este mismo mes, cuando QBO lo diga.</p>

      <div className="r23r-cuadre" data-cuadra={r.cuadra ? 'si' : 'no'} data-prueba="cuadre" role="status">
        {lineaCuadre(r)}
        <small>{r.cuadra ? 'Cuadra al céntimo.' : 'No cuadra: hasta que la diferencia sea 0,00 €, no se emite ninguna factura. Abajo, en rojo, los cobros que no cuadran.'}</small>
      </div>
      <div className="r23r-cifras">
        <div className="r23r-cifra" data-prueba="cifra-nueva"><span>En una factura de este mes</span><strong>{euros(r.nuevaCent)}</strong></div>
        <div className="r23r-cifra" data-prueba="cifra-existente"><span>Pagan una factura que ya existía</span><strong>{euros(r.existenteCent)}</strong></div>
        {r.suplidoRecibidoCent > 0 && <div className="r23r-cifra" data-prueba="cifra-suplido"><span>Suplidos recibidos (a la 555)</span><strong>{euros(r.suplidoRecibidoCent)}</strong></div>}
        <div className="r23r-cifra" data-prueba="cifra-pendiente" data-tono={r.pendienteCent ? 'duda' : undefined}><span>Falta saber de quién son</span><strong>{euros(r.pendienteCent)}</strong></div>
      </div>

      <div className="r23r-pestanas" role="tablist" aria-label="Qué ver">
        <button type="button" role="tab" className="r23r-pestana" aria-selected={pestana === 'cobros'} data-prueba="pestana-cobros" onClick={() => setPestana('cobros')}>Los cobros · {r.cobros.length}</button>
        <button type="button" role="tab" className="r23r-pestana" aria-selected={pestana === 'facturas'} data-prueba="pestana-facturas" onClick={() => setPestana('facturas')}>Las facturas del mes · {r.facturas.length}</button>
      </div>

      {pestana === 'cobros' ? (
        <>
          <div className="r23r-filtros">
            {FILTROS.map((f) => <button key={f.que} type="button" className="r23r-filtro" aria-pressed={filtro === f.que} data-prueba={`filtro-${f.que}`} onClick={() => setFiltro(f.que)}>
              {f.texto} · {cuantos(r.cobros, f.que)}</button>)}
            <input className="r23r-buscar" type="search" placeholder="Buscar un cliente o una factura" aria-label="Buscar un cliente o una factura" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          <div className="r21-botones">
            <button type="button" className="r21-boton" data-tipo="otro" data-prueba="bajar-cobros-pdf" onClick={() => bajar('cobros', 'pdf')}>Descargar (PDF)</button>
            <button type="button" className="r21-boton" data-tipo="otro" data-prueba="bajar-cobros-excel" onClick={() => bajar('cobros', 'xlsx')}>Excel</button>
            <button type="button" className="r21-boton" data-prueba="guardar" disabled={!r.cuadra || frase?.tono === 'trabajando'} onClick={() => void guardar()}>Guardar la relación con su fecha</button>
            <span className="r21-nota" data-prueba="guardada">{guardada ? `Guardada por última vez el ${fechaHora(guardada.at)}${guardada.quien ? ` por ${guardada.quien}` : ''}. Lo guardado no cambia.` : 'Aún no se ha guardado. Lo guardado ya no cambia.'}</span>
          </div>
          <div className="r21-tabla-caja">
            <table className="r21-tabla" aria-label="Los cobros del mes" data-prueba="tabla-cobros">
              <thead><tr><th>Fecha</th><th>Cómo se cobró</th><th>Cliente</th><th className="r21-num">Importe</th><th>Dónde está</th></tr></thead>
              <tbody>{cobros.map((c) => (
                <tr key={c.clave} data-prueba="cobro" data-donde={c.donde}>
                  <td>{fechaCorta(c.fecha)}</td><td>{viaEnPalabras(c.via)}</td>
                  <td>{c.nombre ?? (c.cliente != null ? `Cliente ${c.cliente}` : <span className="r23r-gris">Sin cliente</span>)}{c.nombre && c.cliente != null && <span className="r23r-gris"> · {c.cliente}</span>}</td>
                  <td className="r21-num">{euros(c.importeCent)}</td>
                  <td className="r23r-donde" data-que={c.donde === 'no_cuadra' ? 'no_cuadra' : c.pendienteCent > 0 ? 'pendiente' : undefined}>{dondeEnPalabras(c)}</td>
                </tr>))}</tbody>
            </table>
            {!cobros.length && <p className="r21-frase" data-prueba="sin-cobros">{busca ? `Ningún cobro con «${busca}».` : 'No hay ningún cobro aquí.'}</p>}
          </div>
          {r.fuera.length > 0 && (
            <details className="r21-tabla-caja" data-prueba="fuera">
              <summary>No son cobros de un cliente · {r.fuera.length} · {euros(r.fuera.reduce((t, f) => t + f.importeCent, 0))} (no cuentan en lo cobrado)</summary>
              <table className="r21-tabla" aria-label="Lo que no son cobros de un cliente">
                <thead><tr><th>Fecha</th><th>Cómo entró</th><th className="r21-num">Importe</th><th>Por qué</th></tr></thead>
                <tbody>{r.fuera.map((f) => <tr key={f.clave}><td>{fechaCorta(f.fecha)}</td><td>{viaEnPalabras(f.via)}</td><td className="r21-num">{euros(f.importeCent)}</td><td>{f.porque}</td></tr>)}</tbody>
              </table>
            </details>
          )}
        </>
      ) : (
        <>
          <p className="r21-nota" style={{ marginTop: 12 }} data-prueba="resumen-facturas">
            Hechas por Sumied: {rf.sumied} · {euros(rf.sumiedCent)}{rf.porEmitir ? ` · por emitir: ${rf.porEmitir} · ${euros(rf.porEmitirCent)}` : ''} · hechas en Cegid: {rf.cegid} · {euros(rf.cegidCent)}.
            {' '}La lista para QBO, con el número y la fecha de cada factura.
          </p>
          <div className="r21-botones">
            <button type="button" className="r21-boton" data-tipo="otro" data-prueba="bajar-facturas-pdf" onClick={() => bajar('facturas', 'pdf')}>Descargar para QBO (PDF)</button>
            <button type="button" className="r21-boton" data-tipo="otro" data-prueba="bajar-facturas-excel" onClick={() => bajar('facturas', 'xlsx')}>Excel</button>
          </div>
          <div className="r21-tabla-caja">
            <table className="r21-tabla" aria-label="Las facturas del mes" data-prueba="tabla-facturas">
              <thead><tr><th>Número</th><th>Fecha</th><th>Cliente</th><th className="r21-num">Total</th><th>Hecha en</th></tr></thead>
              <tbody>{r.facturas.map((f, i) => (
                <tr key={`${f.origen}-${f.numero ?? `${f.serie}-${f.cliente}`}-${i}`} data-prueba="factura" data-estado={f.estado}>
                  <td>{f.numero ?? <span className="r23r-gris">Por emitir</span>}</td><td>{f.estado === 'por_emitir' ? '—' : fechaCorta(f.fecha)}</td>
                  <td>{f.nombre ?? (f.cliente != null ? `Cliente ${f.cliente}` : '—')}
                    {f.simplificada && <span className="r23r-gris" data-prueba="simplificada-cobro"><br />Cobro: {cobroEnPalabras(f.cobro)}{f.nota ? <> · Nota interna (no sale en la factura): {f.nota}</> : null}</span>}</td>
                  <td className="r21-num">{euros(f.totalCent)}</td>
                  <td>{f.origen === 'cegid' ? 'Cegid' : f.estado === 'prueba' ? 'Sumied (prueba)' : 'Sumied'}</td>
                </tr>))}</tbody>
            </table>
          </div>
          {r.pagosACuenta.length > 0 && (
            <div className="r21-tabla-caja" data-prueba="pagos-a-cuenta">
              <h2 className="r21-subtitulo">Pagos a cuenta de facturas de antes · {r.pagosACuenta.length}</h2>
              <p className="r21-nota">Facturas que ya existían y que este mes se pagan solo en parte: lo pagado y lo que le queda a cada una.</p>
              <table className="r21-tabla" aria-label="Pagos a cuenta de facturas de antes">
                <thead><tr><th>Factura</th><th>Cliente</th><th className="r21-num">Total</th><th className="r21-num">Pagado este mes</th><th className="r21-num">Pagado antes</th><th className="r21-num">Le queda</th></tr></thead>
                <tbody>{r.pagosACuenta.map((x) => (
                  <tr key={x.factura} data-prueba="pago-a-cuenta">
                    <td>{x.factura}</td><td>{x.nombre ?? (x.cliente != null ? `Cliente ${x.cliente}` : '—')}</td>
                    <td className="r21-num">{x.totalCent == null ? '—' : euros(x.totalCent)}</td><td className="r21-num">{euros(x.pagadoMesCent)}</td>
                    <td className="r21-num">{x.antesConocido ? (x.pagadoAntesCent ? euros(x.pagadoAntesCent) : '0,00 €') : '—'}{x.antesNota && <><br /><span className="r23r-gris" data-prueba="antes-nota">{x.antesNota}</span></>}</td>
                    <td className="r21-num"><strong>{x.quedaCent == null ? '—' : euros(x.quedaCent)}</strong></td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
        </>
      )}
      {frase && <p className="r21-frase" role="status" data-prueba="frase" data-tono={frase.tono === 'trabajando' ? undefined : frase.tono}>{frase.texto}</p>}
    </section>
  )
}
