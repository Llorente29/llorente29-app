// src/modules/conta/renta/fiscales/HaciendaEnPanel.tsx
//
// REN22 (25/12) · En el panel de una renta: cuándo se trajeron los datos de Hacienda, qué ha dicho si no los da y lo que queda por aclarar. Con el
// certificado del despacho sin conectar no se pide nada; lo ya traído se sigue viendo. Solo lee de Hacienda: no presenta ni avisa a nadie.
import { useQuery } from '@tanstack/react-query'
import { diaYHora } from '@/lib/fechas'
import type { Hacer } from '@/modules/conta/crm/embudos/PanelEmbudo'
import { nombreDe, type RentaMesa } from '@/modules/conta/renta/mesa/modelo'
import { claveRenta } from '@/modules/conta/renta/mesa/useMesa'
import { leerConexion, leerFiscales, traerDeHacienda } from './api'

export default function HaciendaEnPanel({ cuenta, r, ejercicio, ocupado, hacer }: { cuenta: string; r: RentaMesa; ejercicio: number; ocupado: boolean; hacer: Hacer }) {
  const con = useQuery({ queryKey: [...claveRenta(cuenta), 'hacienda-conexion'], queryFn: () => leerConexion(cuenta), staleTime: 600_000 })
  const q = useQuery({ queryKey: [...claveRenta(cuenta), 'hacienda', r.id], queryFn: () => leerFiscales(cuenta, ejercicio, r.id) })
  const cerrada = r.estado === 'presentada' || r.estado === 'rectificada', puede = !cerrada && !!con.data?.lista && con.data.ejercicios.includes(ejercicio), hay = q.data ?? []
  if (q.isError) return <section className="mesa-familia" aria-label="Datos de Hacienda"><h3>Datos de Hacienda</h3><p role="alert">{(q.error as Error).message}</p></section>
  if (!q.isSuccess || (!puede && !hay.length)) return null
  return (
    <section className="mesa-familia" aria-label="Datos de Hacienda">
      <h3>Datos de Hacienda</h3>
      {!hay.length && <p className="tar-gris">Sus sueldos, bancos, casas y familia, tal como los tiene Hacienda. No se toca lo que ya esté escrito a mano.</p>}
      {[...hay].sort((a) => (a.papel === 'declarante' ? -1 : 1)).map((f) => (
        <div key={f.persona_id}>
          {hay.length > 1 && <h4>{f.papel === 'conyuge' ? 'De su cónyuge' : 'De quien declara'}</h4>}
          {f.motivo && <div className="tar-aviso" data-tono="duda" role="status">{f.mensaje ?? 'Hacienda no ha dado sus datos.'}</div>}
          {!!f.datos?.mirar.length && <><h4>Por aclarar</h4><ul>{f.datos.mirar.map((m, i) => <li key={i}>{m.titulo}{m.que && `. ${m.que}`}</li>)}</ul></>}
          {f.datos_at && <small>Traídos el {diaYHora(f.datos_at)}</small>}
        </div>
      ))}
      {puede && <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => `${nombreDe(r)}: ${await traerDeHacienda(cuenta, ejercicio, r.id)}`)}>{hay.length ? 'Traer otra vez' : 'Traer de Hacienda'}</button>}
    </section>
  )
}
