// src/modules/conta/empresa/ApartadoProrrata.tsx
//
// K13r · Ajustes › Tus impuestos › «Prorrata del IVA» (Julio, 05/12; en ERP10, Definiciones › Parámetros). Sin prorrata
// (lo de siempre), las recibidas deducen todo su IVA. Con un %, las recibidas con «Prorrata I.V.A.» marcada deducen ese %
// y lo demás va a su cuenta de gasto; el % propio de una factura («Otros datos») manda. Guardar dice lo que ha pasado
// (regla 8).

import { useState } from 'react'
import { Boton } from '@/modules/conta/diseno'
import { TarjetaApartado, Resultado } from '@/modules/conta/empresa/campos'
import { useLeer } from '@/modules/conta/libros/contexto'
import { guardarProrrataEmpresa, leerPorcentaje, leerProrrataEmpresa, textoPorcentaje } from '@/modules/conta/services/prorrataService'
import type { Quien } from '@/modules/conta/empresa/apartados'

export function ApartadoProrrata({ quien, movil }: { quien: Quien; movil: boolean }) {
  const [vuelta, setVuelta] = useState(0)
  const [texto, setTexto] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const datos = useLeer(() => leerProrrataEmpresa(quien.accountId, quien.companyId), `${quien.companyId}:${vuelta}:prorrata`)
  const v = datos.datos
  if (v === undefined && !datos.error) return null   // la base aún sin la 0950: no se enseña
  const escrito = texto ?? (v === null || v === undefined ? '' : textoPorcentaje(v))
  async function guardar() {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      const r = await guardarProrrataEmpresa(quien.companyId, leerPorcentaje(escrito))
      setHecho(r.texto); setTexto(null); setVuelta((x) => x + 1)
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  return (
    <TarjetaApartado titulo="Prorrata del IVA" movil={movil}>
      <p className="cx-ayuda" style={{ margin: 0 }} data-prueba="prorrata-empresa">
        {v === null || v === undefined
          ? 'Sin prorrata: tus facturas recibidas deducen todo su IVA.'
          : `Prorrata del ${textoPorcentaje(v)} %: las facturas recibidas con «Prorrata I.V.A.» marcada deducen ese % de su IVA; lo demás va a su cuenta de gasto.`}
      </p>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <label htmlFor="cx-prorrata">% de prorrata</label>
        <input id="cx-prorrata" className="cx-input" inputMode="decimal" style={{ width: 90 }} value={escrito} placeholder="Sin prorrata"
          onChange={(e) => setTexto(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') void guardar() }} />
        <Boton disabled={ocupado || texto === null} onClick={() => void guardar()}>Guardar</Boton>
      </div>
      {datos.error && <p className="cx-ayuda cxt-ambar" role="note">No he podido leer la prorrata: {datos.error}</p>}
      <Resultado hecho={hecho} fallo={fallo} />
    </TarjetaApartado>
  )
}
