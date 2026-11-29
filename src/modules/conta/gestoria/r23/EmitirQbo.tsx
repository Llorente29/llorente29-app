// src/modules/conta/gestoria/r23/EmitirQbo.tsx
//
// R23 · PR 3 · «Emitir las facturas» de «Facturar el mes», con «Facturar con Sumied» encendido (respuesta 2, 29/11):
//   · arriba, en una línea, lo que no tiene vuelta atrás: «Al emitir, las facturas de <mes> las hace Sumied y ya no se
//     pueden volver a mandar a Cegid»;
//   · un solo botón grande, «Retirar de Cegid y emitir»: retira de Cegid lo mandado del mes (comprobado en Cegid) y emite
//     todas las facturas de la serie de una vez, con el total, el número de facturas y la primera y la última numeración;
//   · «Emitir solo esta para probar», con un cliente: también retira primero;
//   · «Volver a mandar a Cegid», discreto, solo mientras Sumied no haya emitido nada del mes;
//   · lo que queda fuera, con su porqué, y lo emitido, con su número, su fecha y su PDF.
// Cada botón confirma o falla en pantalla, con su contenido (regla 8). La base lo comprueba todo otra vez al emitir.

import { useEffect, useMemo, useState } from 'react'
import type { Revision } from '@/modules/conta/gestoria/r22/borradores'
import type { DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { datosBorrador } from '@/modules/conta/gestoria/r22/pdf'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { loteAEmitir } from './emitir'
import { deLaALa, puedeEmitir, type NumeracionSumied } from './numeracion'
import { leerNumeracionSumied } from '@/modules/conta/services/facturarSumiedService'
import { leerVistoBueno } from '@/modules/conta/gestoria/r21/datos'
import type { VistoBueno } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { retirarDeCegid, volverAMandarCegid } from '@/modules/conta/services/cegidService'
import { emitirQbo, guardarPdfQbo, leerEmitidasQbo, leerMesQbo, type EmitidaQbo, type MesQbo } from '@/modules/conta/services/emitirQboService'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const nombreMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1]

export interface PropsEmitirQbo {
  empresa: { id: string; nombre: string }
  accountId: string
  mes: string
  serie: string
  revision: Revision
  emisor: DatosFacturaQbo['emisor']
  direcciones: ReadonlyMap<number, string[]>
  quien: string | null
  alVolver: () => void
}

export function EmitirQbo(p: PropsEmitirQbo) {
  const [n, setN] = useState<NumeracionSumied | null>(null)
  const [m, setM] = useState<MesQbo | null>(null)
  const [emitidas, setEmitidas] = useState<EmitidaQbo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [avance, setAvance] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [prueba, setPrueba] = useState<number | ''>('')
  const [vb, setVb] = useState<VistoBueno | null | undefined>(undefined)

  useEffect(() => {
    let vivo = true
    // El visto bueno se lee aquí, cada vez que se abre: el que leyó «Facturar el mes» al entrar puede ser de antes de darlo.
    Promise.all([leerNumeracionSumied(p.empresa.id), leerMesQbo(p.empresa.id, p.mes), leerEmitidasQbo(p.empresa.id, p.mes), leerVistoBueno(p.empresa.id, p.mes, p.serie)])
      .then(([a, b, c, d]) => { if (vivo) { setN(a); setM(b); setEmitidas(c); setVb(d); setError(null) } }, (e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [p.empresa.id, p.mes, p.serie, vuelta])

  const ya = useMemo(() => new Set((emitidas ?? []).filter((e) => e.serie === p.serie).map((e) => e.cliente)), [emitidas, p.serie])
  const lote = useMemo(() => {
    const l = loteAEmitir(p.revision.facturas)
    const facturas = l.facturas.filter((f) => !ya.has(f.cliente))
    return { ...l, facturas, totalCent: facturas.reduce((s, f) => s + f.total_cent, 0) }
  }, [p.revision, ya])

  if (error) return <section className="r23-emitir" style={{ maxWidth: 900, margin: '24px auto', padding: '0 20px' }}>
    <p className="cxt-ambar" role="alert">No se puede emitir: {error}</p>
    <button type="button" className="cx-boton-sec" onClick={p.alVolver}>Volver a «Facturar el mes»</button></section>
  if (!n || !m || !emitidas || vb === undefined) return <p style={{ padding: 24 }} role="status">Leyendo cómo está el mes…</p>

  const numeracion = puedeEmitir(n, p.serie)
  const rango = deLaALa(n, p.serie, lote.facturas.length)
  const sinVistoBueno = !vb
  const bloqueo = !numeracion.puede ? numeracion.porque : sinVistoBueno ? 'Falta el visto bueno de QBO: dalo en «Revisar las facturas» («Todo correcto: QBO da el visto bueno»).' : null

  async function hacerPdfs(lista: { cliente: number; factura: string; numero: string; fecha: string }[]): Promise<number> {
    let hechos = 0
    for (const e of lista) {
      const f = p.revision.facturas.find((x) => x.cliente.codigo === e.cliente)
      if (!f) continue
      setAvance(`Haciendo el PDF de la ${e.numero} (${hechos + 1} de ${lista.length})…`)
      await guardarPdfQbo(p.accountId, e.factura, { ...datosBorrador(f, p.emisor, { direccion: p.direcciones.get(f.cliente.codigo) ?? [] }), numero: e.numero, fecha: e.fecha })
      hechos++
    }
    return hechos
  }
  async function retirarSiFalta(): Promise<string | null> {
    if (m!.retiradaAt && m!.quedanEnCegid === 0) return null
    setAvance(`Retirando de Cegid lo mandado de ${nombreMes(p.mes)} y comprobando que no queda nada…`)
    return await retirarDeCegid(p.empresa.id, p.mes)
  }
  async function emitir(soloUno: number | null) {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      const retirado = await retirarSiFalta()
      const facturas = soloUno == null ? lote.facturas : lote.facturas.filter((f) => f.cliente === soloUno)
      setAvance(soloUno == null ? `Emitiendo ${facturas.length} facturas…` : 'Emitiendo la factura de prueba…')
      const r = await emitirQbo(p.empresa.id, p.mes, p.serie, facturas, soloUno == null ? lote.fuera : [], soloUno != null, p.quien)
      const pdfs = await hacerPdfs(r.emitidas)
      setHecho(`${retirado ? `${retirado} ` : ''}${r.frase} PDF hecho de ${pdfs} de ${r.emitidas.length}.`)
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false); setAvance(null); setVuelta((v) => v + 1) }
  }
  async function volver() {
    setOcupado(true); setHecho(null); setFallo(null)
    try { setHecho(await volverAMandarCegid(p.empresa.id, p.mes)) } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) }
    finally { setOcupado(false); setVuelta((v) => v + 1) }
  }
  async function pdfsQueFaltan() {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      const faltan = emitidas!.filter((e) => !e.conPdf && e.numero && e.fecha).map((e) => ({ cliente: e.cliente, factura: e.invoiceId, numero: e.numero!, fecha: e.fecha! }))
      const h = await hacerPdfs(faltan)
      setHecho(`PDF hecho de ${h} de ${faltan.length} facturas que no lo tenían.`)
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false); setAvance(null); setVuelta((v) => v + 1) }
  }

  const deEsta = emitidas.filter((e) => e.serie === p.serie).sort((a, b) => String(a.numero).localeCompare(String(b.numero), 'es', { numeric: true }))
  const sinPdf = deEsta.filter((e) => !e.conPdf).length
  return (
    <section className="r23-emitir" aria-label="Emitir las facturas" style={{ maxWidth: 980, margin: '24px auto', padding: '0 20px' }} data-prueba="emitir-qbo">
      <button type="button" className="cx-boton-sec" onClick={p.alVolver}>‹ Volver a «Facturar el mes»</button>
      <h1 style={{ margin: '12px 0 4px', fontSize: 28 }}>Emitir las facturas de {nombreMes(p.mes)}</h1>
      <p style={{ margin: 0, color: '#475569' }}>{p.empresa.nombre} · serie {p.serie} · las emite Sumied, con la numeración que lleva QBO.</p>

      {lote.facturas.length > 0 && (
        <div className="cx-tarjeta" style={{ marginTop: 16, padding: 18 }}>
          <p className="cxt-ambar" style={{ margin: '0 0 10px', fontWeight: 600 }} data-prueba="aviso-sin-vuelta">
            Al emitir, las facturas de {nombreMes(p.mes)} las hace Sumied y ya no se pueden volver a mandar a Cegid.
          </p>
          <p style={{ margin: '0 0 12px', fontSize: 17 }} data-prueba="resumen-emitir">
            <strong>{lote.facturas.length} {lote.facturas.length === 1 ? 'factura' : 'facturas'} · {euros(lote.totalCent)}</strong>{rango ? ` · ${rango}` : ''}
          </p>
          <button type="button" className="cx-boton cx-boton-grande" style={{ fontSize: 18, padding: '12px 22px' }} disabled={ocupado || !!bloqueo} onClick={() => { void emitir(null) }}>
            Retirar de Cegid y emitir
          </button>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
            <label htmlFor="r23-prueba" style={{ fontSize: 14 }}>Emitir solo esta para probar:</label>
            <select id="r23-prueba" value={prueba} onChange={(e) => setPrueba(e.target.value ? Number(e.target.value) : '')} disabled={ocupado}>
              <option value="">Elige un cliente</option>
              {lote.facturas.map((f) => <option key={f.cliente} value={f.cliente}>{f.nombre} · {euros(f.total_cent)}</option>)}
            </select>
            <button type="button" className="cx-boton-sec" disabled={ocupado || !!bloqueo || prueba === ''} onClick={() => { if (prueba !== '') void emitir(prueba) }}>Emitir solo esta para probar</button>
          </div>
          {bloqueo && <p className="cxt-ambar" role="note" style={{ margin: '10px 0 0' }} data-prueba="bloqueo-emitir">{bloqueo}</p>}
        </div>
      )}
      {lote.facturas.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <h2 style={{ fontSize: 18 }}>Lo que se emite · {lote.facturas.length}</h2>
          <p style={{ margin: '0 0 8px', color: '#64748b', fontSize: 13 }}>Cada línea, como sale en la factura y en su PDF: las mismas que en la revisión de QBO.</p>
          <table className="cxl-tabla" aria-label="Lo que se emite">
            <thead><tr><th>Cliente</th><th>Línea</th><th className="cxl-der">Base</th><th className="cxl-der">IVA</th></tr></thead>
            <tbody>{lote.facturas.flatMap((f) => f.lineas.map((l, i) => (
              <tr key={`${f.cliente}-${i}`}><td>{i === 0 ? f.nombre : ''}</td><td>{l.concepto}</td><td className="cxl-der">{euros(l.base_cent)}</td><td className="cxl-der">{euros(l.iva_cent)}</td></tr>)))}</tbody>
          </table>
        </div>
      )}
      {lote.facturas.length === 0 && <p style={{ marginTop: 16 }} data-prueba="nada-que-emitir">No queda nada por emitir de la serie {p.serie} de {nombreMes(p.mes)}.</p>}

      {m.puedeVolver && (
        <p style={{ marginTop: 12 }}>
          <button type="button" className="cx-enlace" disabled={ocupado} onClick={() => { void volver() }} data-prueba="volver-a-cegid">Volver a mandar a Cegid</button>
          <span style={{ color: '#64748b', fontSize: 13 }}> · manda a Cegid exactamente las {m.retiradas} líneas que se retiraron, mientras Sumied no haya emitido nada del mes.</span>
        </p>
      )}
      {avance && <p role="status" style={{ marginTop: 10 }}>{avance}</p>}
      {hecho && <p role="status" className="cxt-verde" style={{ marginTop: 10 }} data-prueba="emitir-hecho">{hecho}</p>}
      {fallo && <p role="alert" className="cxt-ambar" style={{ marginTop: 10 }} data-prueba="emitir-fallo">{fallo}</p>}

      {lote.fuera.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <h2 style={{ fontSize: 18 }}>Fuera de esta emisión · {lote.fuera.length}</h2>
          <table className="cxl-tabla" aria-label="Facturas que quedan fuera">
            <thead><tr><th>Cliente</th><th className="cxl-der">Importe</th><th>Por qué</th></tr></thead>
            <tbody>{lote.fuera.map((f) => <tr key={f.cliente}><td>{f.nombre}</td><td className="cxl-der">{euros(f.total_cent)}</td><td>{f.porque}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {deEsta.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <h2 style={{ fontSize: 18 }}>Emitidas · {deEsta.length}</h2>
          {sinPdf > 0 && <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => { void pdfsQueFaltan() }}>Hacer los {sinPdf} PDF que faltan</button>}
          <table className="cxl-tabla" aria-label="Facturas emitidas">
            <thead><tr><th>Número</th><th>Fecha</th><th>Cliente</th><th className="cxl-der">Total</th><th>PDF</th></tr></thead>
            <tbody>{deEsta.map((e) => {
              const f = p.revision.facturas.find((x) => x.cliente.codigo === e.cliente)
              return <tr key={e.invoiceId}><td>{e.numero}{e.prueba ? ' (prueba)' : ''}</td><td>{e.fecha ? `${e.fecha.slice(8, 10)}/${e.fecha.slice(5, 7)}/${e.fecha.slice(0, 4)}` : '—'}</td>
                <td>{f?.cliente.nombre ?? e.cliente}</td><td className="cxl-der">{euros(e.totalCent)}</td><td>{e.conPdf ? 'Sí' : 'Falta'}</td></tr>
            })}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}
