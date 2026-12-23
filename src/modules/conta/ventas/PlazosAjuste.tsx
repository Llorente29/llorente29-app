// src/modules/conta/ventas/PlazosAjuste.tsx
//
// RS4 (Julio, 19/12) · Ajustes › Pagos y TPV › «Pago a plazos». Apagado de serie; solo un administrador.
import { useState } from 'react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton } from '@/modules/conta/diseno'
import { cambiarPlazos, leerPlazos } from '@/modules/conta/services/cobrosService'
import { aCentimos, enEuros } from '@/modules/conta/facturacion/recibos/plazos'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function PlazosAjuste({ empresa }: { empresa: string }) {
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(() => leerPlazos(empresa), `${empresa}:${vuelta}:plazos`)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [minimo, setMinimo] = useState<string | null>(null)
  const a = datos.datos
  const encendido = !!a?.encendido
  const guardar = async (encender: boolean, limites: { max?: number; minCent?: number; alAnio?: number } = {}) => {
    setOcupado(true); setAviso(null)
    try {
      setAviso({ ok: true, texto: await cambiarPlazos(empresa, encender, limites) }); setMinimo(null); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: `No se ha cambiado: ${msg(e)}` }) }
    finally { setOcupado(false) }
  }
  const minCent = minimo === null ? null : aCentimos(minimo)
  return (
    <div className="fp-bloque-cabeza" role="group" aria-label="Pago a plazos" data-prueba="pago-a-plazos">
      <div>
        <b>Pago a plazos</b>
        <p className="fp-apoyo">{encendido
          ? `Encendido: en Recibos y cobros se puede partir lo que debe un cliente en hasta ${a!.max} pagos, de ${enEuros(a!.min_cent)} € como poco, ${a!.al_anio} ${a!.al_anio === 1 ? 'vez' : 'veces'} al año.`
          : 'Apagado: no se dan planes de pago.'}</p>
        <p className="fp-apoyo">Mientras el cliente cumple, no salen avisos ni suspensión. Sumied no cobra ni manda nada por este ajuste.</p>
        {encendido && (
          <p className="fp-apoyo">
            <label>Pagos como mucho <select value={a!.max} disabled={ocupado} onChange={(e) => void guardar(true, { max: Number(e.target.value) })}><option value={2}>2</option><option value={3}>3</option></select></label>{' '}
            <label>Planes por cliente al año <select value={a!.al_anio} disabled={ocupado} onChange={(e) => void guardar(true, { alAnio: Number(e.target.value) })}>{[1, 2, 3, 4].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>{' '}
            <label>Mínimo por pago (€) <input type="text" inputMode="decimal" size={6} value={minimo ?? enEuros(a!.min_cent)} disabled={ocupado} onChange={(e) => setMinimo(e.target.value)} /></label>{' '}
            {minimo !== null && <Boton variante="secundario" onClick={() => void guardar(true, { minCent: minCent! })} disabled={ocupado || minCent === null}>Guardar mínimo</Boton>}
          </p>
        )}
        {aviso && <p className="fp-apoyo" role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
        {datos.error && <p className="fp-apoyo" role="alert">No se ha podido leer: {datos.error}</p>}
      </div>
      <Boton variante={encendido ? 'secundario' : 'principal'} onClick={() => void guardar(!encendido)} disabled={ocupado || (a === null && !datos.error)}>{encendido ? 'Apagar' : 'Encender'}</Boton>
    </div>
  )
}
