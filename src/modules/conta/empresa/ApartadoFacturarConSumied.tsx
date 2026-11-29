// src/modules/conta/empresa/ApartadoFacturarConSumied.tsx
//
// R23 · PR 1 · «Facturar con Sumied (Cegid ya no factura)» en Ajustes › Ejercicio, debajo de «Facturación de Cegid». Solo en
// una empresa del sector Gestoría. Lo enciende Julio, con su fecha:
//   · al encender, primero se leen de Cegid las facturas del año (para saber por qué número va cada serie) y la base deja
//     cada serie con el formato de QBO («2026/1/2750») y su contador en el último número de Cegid;
//   · la tabla dice, serie a serie, el último de Cegid y el siguiente de Sumied; si Cegid va por delante, lo dice en ámbar:
//     no se emite nada en esa serie hasta aclararlo;
//   · apagar vuelve a dejar que facture Cegid; la numeración se queda como está.
// Mientras esté apagado, nada cambia en ninguna otra pantalla. Encender o apagar confirma o falla en pantalla (regla 8).

import { useEffect, useState } from 'react'
import { CampoTexto, Resultado, TarjetaApartado } from '@/modules/conta/empresa/campos'
import { TarjetaCargando } from '@/modules/conta/ui/piezas'
import { fechaLarga } from '@/modules/conta/lib/formato'
import type { Quien } from '@/modules/conta/empresa/apartados'
import { useGestoria } from '@/modules/conta/marco/nuevo/contexto'
import { facturarConSumied, leerFacturasCegid, leerNumeracionSumied } from '@/modules/conta/services/facturarSumiedService'
import type { NumeracionSumied } from '@/modules/conta/gestoria/r23/numeracion'

const hoyMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())

export function ApartadoFacturarConSumied({ quien, movil, nombre }: { quien: Quien; movil: boolean; nombre: string | null }) {
  const gestoria = useGestoria()
  const [n, setN] = useState<NumeracionSumied | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [desde, setDesde] = useState(hoyMadrid())
  const [ocupado, setOcupado] = useState(false)
  const [avance, setAvance] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)

  useEffect(() => {
    if (!gestoria) return
    let vivo = true
    leerNumeracionSumied(quien.companyId).then((x) => { if (vivo) { setN(x); setError(null) } },
      (e: unknown) => { if (vivo) { setError(e instanceof Error ? e.message : String(e)); setN(null) } })
    return () => { vivo = false }
  }, [quien.companyId, vuelta, gestoria])

  if (!gestoria) return null
  if (!n && !error) return <TarjetaCargando />

  async function encender() {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      const anio = Number(desde.slice(0, 4))
      const leidas = await leerFacturasCegid(quien.companyId, anio, setAvance)
      setAvance('Poniendo la numeración de QBO en Sumied…')
      const r = await facturarConSumied(quien.companyId, true, desde, nombre)
      const lista = r.series.map((s) => `serie ${s.serie}, la ${s.siguienteTexto}`).join('; ')
      setHecho(`Encendido desde el ${fechaLarga(desde)}: factura Sumied y Cegid ya no. Leídas ${leidas} facturas de Cegid de ${anio}. La siguiente de cada serie: ${lista}.`)
      setVuelta((v) => v + 1)
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false); setAvance(null) }
  }
  async function apagar() {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      await facturarConSumied(quien.companyId, false, null, nombre)
      setHecho('Apagado: vuelve a facturar Cegid. La numeración de Sumied se queda como estaba.')
      setVuelta((v) => v + 1)
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }

  const on = n?.encendido === true
  return (
    <TarjetaApartado titulo="Facturar con Sumied (Cegid ya no factura)" movil={movil} etiqueta="Facturar con Sumied">
      <section aria-label="Facturar con Sumied" data-prueba="facturar-sumied">
        <p className="cx-ayuda" style={{ margin: 0 }} data-prueba="facturar-sumied-estado">
          {on
            ? <>Encendido desde el {fechaLarga(n!.desde!)}: las facturas de esta empresa las emite Sumied, con la numeración de Cegid. Cegid ya no factura.</>
            : <>Apagado: factura Cegid, como hasta hoy. Al encenderlo, Sumied lee de Cegid por qué número va cada serie y sigue desde ahí.</>}
        </p>
        {n && n.series.length > 0 && (
          <table className="cxl-tabla" aria-label="Numeración de las series" style={{ marginTop: 8 }}>
            <thead><tr><th>Serie</th><th className="cxl-der">Última en Cegid</th><th className="cxl-der">Siguiente en Sumied</th><th>Cómo está</th></tr></thead>
            <tbody>
              {n.series.map((s) => (
                <tr key={s.serie} data-prueba={`serie-${s.serie}`}>
                  <td>{s.serie}</td>
                  <td className="cxl-der">{s.ultimoCegid === null ? '—' : `${n.ejercicio}/${s.serie}/${s.ultimoCegid}`}</td>
                  <td className="cxl-der">{s.siguienteTexto}</td>
                  <td className={s.cegidPorDelante ? 'cxt-ambar' : undefined}>
                    {s.cegidPorDelante ? 'Cegid va por delante: no se emite nada en esta serie' : on ? 'Lista' : 'Sin encender'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {n?.cegidLeidoAt && <p className="cx-ayuda" style={{ margin: '6px 0 0' }}>Cegid leído por última vez el {fechaLarga(n.cegidLeidoAt.slice(0, 10))}.</p>}
        {!on && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 10 }}>
            <CampoTexto etiqueta="Desde qué día" tipo="date" valor={desde} cambiar={setDesde} deshabilitado={ocupado} />
            <button type="button" className="cx-boton" disabled={ocupado || !desde} onClick={() => { void encender() }}>Leer Cegid y encender</button>
          </div>
        )}
        {on && (
          <div style={{ marginTop: 10 }}>
            <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => { void apagar() }}>Apagar (vuelve a facturar Cegid)</button>
          </div>
        )}
        {avance && <p className="cx-ayuda" role="status" style={{ margin: '6px 0 0' }}>{avance}</p>}
        {n?.quien && n.cuando && <p className="cx-ayuda" style={{ margin: '6px 0 0' }}>Lo cambió {n.quien} el {fechaLarga(n.cuando.slice(0, 10))}.</p>}
        {error && <p className="cx-ayuda cxt-ambar" role="note">No he podido leer la numeración: {error}</p>}
        <Resultado hecho={hecho} fallo={fallo} />
      </section>
    </TarjetaApartado>
  )
}
