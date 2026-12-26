// src/modules/conta/crm/embudos/clientes/LineasPresupuesto.tsx
//
// EMB9 · Lo que se presupuesta: servicios y paquetes de la tarifa del despacho, con su precio, y lo que se escriba a mano. La tarifa se
// cambia en su sitio (Ventas › Clientes y cuotas › Tarifas); aquí se retoca solo para este cliente.
import { Link } from 'react-router-dom'
import { Plus, X } from 'lucide-react'
import { rutaTarifasGestoria } from '@/config/navegacion'
import { alPeriodo, centDeLinea, claveIva, filaDeTarifa, filaNueva, IVAS, leerFila, PERIODOS, type FilaLinea, type Periodo, type TarifaEmpresa } from './lineas'
import { eur, leerImporte } from './modelo'

const MAX = 30
export default function LineasPresupuesto({ filas, poner, tarifa, leyendo, fallo, reintentar }: {
  filas: readonly FilaLinea[]; poner: (f: FilaLinea[]) => void; tarifa: TarifaEmpresa | null; leyendo: boolean; fallo: boolean; reintentar: () => void
}) {
  const cambiar = (id: number, c: Partial<FilaLinea>) => poner(filas.map((f) => (f.id === id ? { ...f, ...c } : f)))
  const siguiente = Math.max(0, ...filas.map((f) => f.id)) + 1
  /** La primera, aún en blanco, no se queda de más al elegir de la tarifa. */
  const anadir = (f: FilaLinea) => poner([...filas.filter((x) => x.nombre.trim() || x.precio.trim()), f])
  const servicios = tarifa?.servicios ?? []
  return (
    <fieldset className="pre-lin"><legend>Qué se presupuesta</legend>
      <ol>
        {filas.map((f, i) => {
          const n = i + 1, leida = leerFila(f, leerImporte)
          return (
            <li key={f.id}>
              <div className="pre-lin-uno">
                <input className="tar-input" autoFocus={!i && !f.nombre} aria-label={`Servicio ${n}`} placeholder="Servicio o trabajo" maxLength={200} value={f.nombre} onChange={(e) => cambiar(f.id, { nombre: e.target.value, tarifa_id: undefined })} />
                {filas.length > 1 && <button type="button" className="tar-icono" aria-label={`Quitar ${f.nombre || `la línea ${n}`}`} title="Quitar" onClick={() => poner(filas.filter((x) => x.id !== f.id))}><X size={15} /></button>}
              </div>
              {f.detalle && <small>{f.detalle}</small>}
              <div className="pre-lin-dos">
                <label><span>Cantidad</span><input className="tar-input" aria-label={`Cantidad ${n}`} inputMode="decimal" maxLength={7} value={f.cantidad} onChange={(e) => cambiar(f.id, { cantidad: e.target.value })} /></label>
                <label><span>Precio</span><input className="tar-input" aria-label={`Precio ${n}`} inputMode="decimal" maxLength={12} placeholder="0,00" value={f.precio} onChange={(e) => cambiar(f.id, { precio: e.target.value })} /></label>
                <label className="pre-lin-iva"><span>IVA</span><select className="tar-select" aria-label={`IVA ${n}`} value={claveIva(f)} onChange={(e) => { const x = IVAS.find((y) => y.clave === e.target.value)!; cambiar(f.id, { iva: x.iva, con_iva: x.con_iva }) }}>{IVAS.map((x) => <option key={x.clave} value={x.clave}>{x.nombre}</option>)}</select></label>
                <label><span>Se cobra</span><select className="tar-select" aria-label={`Se cobra ${n}`} value={f.periodo} onChange={(e) => cambiar(f.id, { periodo: e.target.value as Periodo })}>{PERIODOS.map((x) => <option key={x.clave} value={x.clave}>{x.nombre}</option>)}</select></label>
                <label><span>Descuento, %</span><input className="tar-input" aria-label={`Descuento ${n}`} inputMode="decimal" maxLength={5} placeholder="0" value={f.descuento} onChange={(e) => cambiar(f.id, { descuento: e.target.value })} /></label>
                <output aria-label={`Importe ${n}`}>{'linea' in leida ? <><b>{eur(centDeLinea(leida.linea))}</b>{alPeriodo(f.periodo)}</> : '—'}</output>
              </div>
            </li>
          )
        })}
      </ol>
      {filas.length < MAX && <div className="pre-lin-mas">
        {servicios.length > 0 && <select className="tar-select" aria-label="Añadir de tu tarifa" value="" onChange={(e) => { const s = servicios.find((x) => x.clave === e.target.value); if (s) anadir(filaDeTarifa(siguiente, s, tarifa!)) }}>
          <option value="" disabled>Añadir de tu tarifa…</option>
          {([['servicio', 'Servicios'], ['paquete', 'Paquetes']] as const).map(([tipo, nombre]) => { const l = servicios.filter((s) => s.tipo === tipo); return l.length > 0 && <optgroup key={tipo} label={nombre}>{l.map((s) => <option key={s.clave} value={s.clave}>{s.nombre}{s.precio_cent === null ? ' (pon tú el precio)' : `: ${eur(s.precio_cent)}${alPeriodo(s.periodo)}`}</option>)}</optgroup> })}
        </select>}
        <button type="button" className="tar-boton" onClick={() => poner([...filas, filaNueva(siguiente, { con_iva: tarifa?.con_iva ?? true })])}><Plus size={14} aria-hidden />Otra línea</button>
        {leyendo ? <span className="tar-gris">Leyendo tu tarifa…</span> : fallo ? <span className="tar-error" role="alert">No se ha podido leer tu tarifa. <button type="button" className="tar-enlace" onClick={reintentar}>Volver a intentarlo</button></span>
          : <Link className="tar-enlace" to={rutaTarifasGestoria()} target="_blank">{servicios.length ? 'Cambiar tu tarifa' : 'Pon tu tarifa, para elegir de una lista'}</Link>}
      </div>}
    </fieldset>
  )
}
