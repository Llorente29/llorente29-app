// src/modules/conta/administracion/FestivosDelDespacho.tsx
//
// T2 · J4 · Administración › Configuración › Despacho › Datos e imagen › «Festivos del despacho»: la comunidad autónoma
// con la que las plantillas del CRM cuentan los días hábiles. Guarda aparte de la barra (lo hace su propia función de
// base) y confirma con contenido (regla 8): «Festivos de Comunidad de Madrid. Cargados: 2026, 2027.». La cambia el
// administrador del despacho; los demás la ven.
import { useEffect, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { etiquetaComunidad, guardarComunidad, leerComunidad, type ComunidadDespacho } from './festivos'

export default function FestivosDelDespacho({ cuenta, esAdmin }: { cuenta: string; esAdmin: boolean }) {
  const [leida, setLeida] = useState<ComunidadDespacho | null>(null)
  const [elegida, setElegida] = useState('')
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    let vivo = true
    leerComunidad(cuenta).then(
      (c) => { if (vivo) { setLeida(c); setElegida(c.comunidad) } },
      (e: Error) => { if (vivo) setAviso({ tono: 'mal', texto: e.message }) })
    return () => { vivo = false }
  }, [cuenta])

  async function guardar() {
    setOcupado(true); setAviso(null)
    try {
      const texto = await guardarComunidad(cuenta, elegida)
      setLeida(await leerComunidad(cuenta))
      setAviso({ tono: 'bien', texto })
    } catch (e) {
      setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido guardar la comunidad.' })
    } finally { setOcupado(false) }
  }

  return (
    <section className="acg-tarjeta acg-festivos" aria-label="Festivos del despacho">
      <h3>Festivos del despacho<small>para contar los días hábiles de las plantillas del CRM</small></h3>
      <div className="acg-dentro">
        <p className="acg-nota-festivos"><CalendarDays size={14} aria-hidden /> Cuentan los festivos nacionales y los de la comunidad del despacho, y los sábados y domingos no son hábiles.
          {leida && !leida.elegida && ' Aún no se ha elegido: vale la Comunidad de Madrid.'}</p>
        <div className="acg-festivos-fila">
          <label className="acg-festivos-campo"><span>Comunidad autónoma</span>
            <select value={elegida} disabled={!esAdmin || !leida || ocupado} onChange={(e) => setElegida(e.target.value)} aria-label="Comunidad autónoma del despacho">
              {(leida?.opciones ?? []).map((o) => <option key={o.codigo} value={o.codigo}>{etiquetaComunidad(o)}</option>)}
            </select>
          </label>
          {esAdmin && <button type="button" className="acg-boton" disabled={!leida || ocupado || (leida.elegida && elegida === leida.comunidad)} onClick={() => { void guardar() }}>
            {ocupado ? 'Guardando…' : 'Guardar la comunidad'}</button>}
        </div>
        {!esAdmin && <p className="acg-nota-festivos">La cambia el administrador del despacho.</p>}
        {aviso && <p className={`acg-aviso-festivos acg-${aviso.tono}`} role={aviso.tono === 'bien' ? 'status' : 'alert'}>{aviso.texto}</p>}
      </div>
    </section>
  )
}
