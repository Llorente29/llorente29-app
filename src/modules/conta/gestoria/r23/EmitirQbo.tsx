// src/modules/conta/gestoria/r23/EmitirQbo.tsx
//
// R23 · PR 3 · «Emitir las facturas» de «Facturar el mes», con «Facturar con Sumied» encendido (respuesta 2, 29/11):
//   · arriba, en una línea, lo que no tiene vuelta atrás: «Al emitir, las facturas de <mes> las hace Sumied y ya no se
//     pueden volver a mandar a Cegid»;
//   · un solo botón grande, «Retirar de Cegid y emitir»: retira de Cegid lo mandado del mes (comprobado en Cegid) y emite
//     todas las facturas de la serie de una vez, con el total, el número de facturas y la primera y la última numeración;
//   · «Emitir solo esta para probar», con un cliente: también retira primero;
//   · «Volver a mandar a Cegid», discreto, solo mientras Sumied no haya emitido nada del mes;
//   · lo que queda fuera, con su porqué, y lo emitido, con su número, su fecha y su PDF;
//   · R23d · los suplidos, en «Lo que se emite» con su 521: la del cliente, una nueva «Suplidos <cliente>» o, si no se
//     sabe cuál, un desplegable con sus saldos; sin elegir, no se emite y se dice al lado del botón.
// Respuesta 6 · Antes de retirar de Cegid (y antes de «Emitir solo esta para probar»), el lote ENTERO se comprueba en seco
// en la base: si algo falla, no se retira nada y se dice qué falla y de qué clientes. Así el mes nunca queda retirado y sin
// emitir, y una prueba no deja el resto bloqueado.
// Cada botón confirma o falla en pantalla, con su contenido (regla 8). La base lo comprueba todo otra vez al emitir.

import { useEffect, useMemo, useState } from 'react'
import type { Revision } from '@/modules/conta/gestoria/r22/borradores'
import type { DatosFacturaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import { datosBorrador } from '@/modules/conta/gestoria/r22/pdf'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { cuentaDeSuplido, loteAEmitir, type CuentaDeSuplido } from './emitir'
import { deLaALa, puedeEmitir, type NumeracionSumied } from './numeracion'
import { leerNumeracionSumied } from '@/modules/conta/services/facturarSumiedService'
import { leerVistoBueno } from '@/modules/conta/gestoria/r21/datos'
import type { VistoBueno } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { retirarDeCegid, volverAMandarCegid } from '@/modules/conta/services/cegidService'
import { leerRelacion } from '@/modules/conta/services/relacionService'
import { lineaCuadre, type Relacion } from './relacion'
import { comprobarQbo, emitirQbo, guardarPdfQbo, leerCuentasSuplido, leerEmitidasQbo, leerMesQbo, type CuentasSuplido, type EmitidaQbo, type MesQbo } from '@/modules/conta/services/emitirQboService'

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
  const [cs, setCs] = useState<CuentasSuplido | null>(null)
  const [elegidas, setElegidas] = useState<ReadonlyMap<number, string>>(new Map())
  // R23f · La relación de cobros y facturas del mes: si no cuadra al céntimo, no se emite.
  const [rel, setRel] = useState<Relacion | null>(null)
  const conSuplidos = useMemo(() => loteAEmitir(p.revision.facturas).facturas.filter((f) => f.suplidos.length).map((f) => f.cliente), [p.revision])

  useEffect(() => {
    let vivo = true
    // El visto bueno se lee aquí, cada vez que se abre: el que leyó «Facturar el mes» al entrar puede ser de antes de darlo.
    Promise.all([leerNumeracionSumied(p.empresa.id), leerMesQbo(p.empresa.id, p.mes), leerEmitidasQbo(p.empresa.id, p.mes), leerVistoBueno(p.empresa.id, p.mes, p.serie),
      leerCuentasSuplido(p.empresa.id, conSuplidos), leerRelacion(p.empresa.id, p.mes)])
      .then(([a, b, c, d, e, f]) => { if (vivo) { setN(a); setM(b); setEmitidas(c); setVb(d); setCs(e); setRel(f); setError(null) } }, (e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [p.empresa.id, p.mes, p.serie, vuelta, conSuplidos])

  const ya = useMemo(() => new Set((emitidas ?? []).filter((e) => e.serie === p.serie).map((e) => e.cliente)), [emitidas, p.serie])
  const lote = useMemo(() => {
    const l = loteAEmitir(p.revision.facturas)
    const facturas = l.facturas.filter((f) => !ya.has(f.cliente))
    return { ...l, facturas, totalCent: facturas.reduce((s, f) => s + f.total_cent, 0) }
  }, [p.revision, ya])

  if (error) return <section className="r23-emitir" style={{ maxWidth: 900, margin: '24px auto', padding: '0 20px' }}>
    <p className="cxt-ambar" role="alert">No se puede emitir: {error}</p>
    <button type="button" className="cx-boton-sec" onClick={p.alVolver}>Volver a «Facturar el mes»</button></section>
  if (!n || !m || !emitidas || vb === undefined || !cs || !rel) return <p style={{ padding: 24 }} role="status">Leyendo cómo está el mes…</p>

  const numeracion = puedeEmitir(n, p.serie)
  const rango = deLaALa(n, p.serie, lote.facturas.length)
  const sinVistoBueno = !vb
  // R23d · La 521 de los suplidos de cada factura: la que se sabe, la que se elija o una nueva.
  const cuenta521 = new Map<number, CuentaDeSuplido>(lote.facturas.filter((f) => f.suplidos.length)
    .map((f) => [f.cliente, cuentaDeSuplido(cs.porCliente.get(f.cliente) ?? [], f.suplidos.reduce((t, x) => t + x.cent, 0))]))
  const sinElegir = lote.facturas.find((f) => cuenta521.get(f.cliente)?.tipo === 'elegir' && !elegidas.has(f.cliente))
  const bloqueo = !numeracion.puede ? numeracion.porque
    : !rel.cuadra ? `Los cobros y las facturas del mes no cuadran (${lineaCuadre(rel)}): míralo en «Cobros y facturas del mes». Hasta que la diferencia sea 0,00 €, no se emite.`
    : sinVistoBueno ? 'Falta el visto bueno de QBO: dalo en «Revisar las facturas» («Todo correcto: QBO da el visto bueno»).'
    : sinElegir ? `${sinElegir.nombre} tiene más de una cuenta de suplidos (521) y ninguna cuadra con su saldo: elige a cuál va su suplido, abajo en «Lo que se emite».` : null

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
      setAvance('Comprobando todas las facturas antes de tocar Cegid…')
      const c = await comprobarQbo(p.empresa.id, p.mes, p.serie, lote.facturas, lote.fuera, p.quien, elegidas)
      if (!c.ok) {
        const nombre = (cli: number) => lote.facturas.find((f) => f.cliente === cli)?.nombre ?? String(cli)
        setFallo(`No se ha retirado nada de Cegid ni se ha emitido nada: ${c.fallos.length ? c.fallos.map((x) => `${nombre(x.cliente)}: ${x.porque}`).join(' · ') : c.lote ?? c.frase}`)
        return
      }
      const retirado = await retirarSiFalta()
      const facturas = soloUno == null ? lote.facturas : lote.facturas.filter((f) => f.cliente === soloUno)
      setAvance(soloUno == null ? `Emitiendo ${facturas.length} facturas…` : 'Emitiendo la factura de prueba…')
      const r = await emitirQbo(p.empresa.id, p.mes, p.serie, facturas, soloUno == null ? lote.fuera : [], soloUno != null, p.quien, elegidas)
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
            <tbody>{lote.facturas.flatMap((f) => [
              ...f.lineas.map((l, i) => (
                <tr key={`${f.cliente}-${i}`}><td>{i === 0 ? f.nombre : ''}</td><td>{l.concepto}</td><td className="cxl-der">{euros(l.base_cent)}</td><td className="cxl-der">{euros(l.iva_cent)}</td></tr>)),
              ...f.suplidos.map((x, i) => (
                <tr key={`${f.cliente}-s${i}`} data-prueba="linea-suplido"><td></td>
                  <td><strong>Suplidos</strong> · {x.frase}<br /><span style={{ color: '#64748b', fontSize: 13 }}>{euros(x.cent)} sin IVA y fuera de la base · <CuentaSuplido
                    c={cuenta521.get(f.cliente)!} siguiente={cs.siguiente} nombre={f.nombre} elegida={elegidas.get(f.cliente) ?? ''}
                    alElegir={(id) => setElegidas((m) => { const n = new Map(m); if (id) n.set(f.cliente, id); else n.delete(f.cliente); return n })} /></span></td>
                  <td className="cxl-der">—</td><td className="cxl-der">sin IVA</td></tr>)),
            ])}</tbody>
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

/** R23d · A qué 521 va el suplido: la que se sabe (y por qué), una nueva, o un desplegable con los saldos. */
function CuentaSuplido(p: { c: CuentaDeSuplido; siguiente: string | null; nombre: string; elegida: string; alElegir: (id: string) => void }) {
  if (p.c.tipo === 'esta') return <span data-prueba="cuenta-suplido">a la {p.c.cuenta.code} «{p.c.cuenta.name}» ({p.c.porque})</span>
  if (p.c.tipo === 'abrir') return <span data-prueba="cuenta-suplido">a una cuenta nueva{p.siguiente ? `, la ${p.siguiente}` : ''} «Suplidos {p.nombre}» (no tiene ninguna 521)</span>
  return (
    <label data-prueba="cuenta-suplido">a la cuenta{' '}
      <select value={p.elegida} onChange={(e) => p.alElegir(e.target.value)} aria-label={`Cuenta de los suplidos de ${p.nombre}`}>
        <option value="">Elige la 521…</option>
        {p.c.cuentas.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name} · saldo {euros(x.saldo_cent)}</option>)}
      </select>
    </label>
  )
}
