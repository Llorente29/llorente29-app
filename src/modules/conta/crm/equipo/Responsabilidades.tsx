// src/modules/conta/crm/equipo/Responsabilidades.tsx
//
// HOY2 · En la ficha de una persona del equipo: lo que lleva (una cosa o varias) y cuál es la principal. Con eso, «Hoy» le enseña lo suyo.
// `hacer` es el de la ficha: al acabar vuelve a leer todo lo del equipo, también esto.
import { alternar, enOrden, frasePapeles, guardarPapeles, NOMBRE_RESPONSABILIDAD, RESPONSABILIDADES, usePapeles, type DatosPapeles, type Responsabilidad } from '@/modules/conta/crm/equipo/papeles'

export default function Responsabilidades({ cuenta, clave, nombre, editable, ocupado, hacer, avisar }: {
  cuenta: string; clave: string; nombre: string | null; editable: boolean; ocupado: boolean
  hacer: <T>(f: () => Promise<T>, despues?: (r: T) => void) => Promise<void>
  avisar: (a: { texto: string; deshacer?: () => void }) => void
}) {
  const q = usePapeles(cuenta)
  const p = q.data?.find((x) => x.clave === clave) ?? null
  if (q.isPending) return <span className="eq-nada">Leyendo…</span>
  if (q.isError) return <span className="eq-error" role="alert">No se ha podido leer lo que lleva: {(q.error as Error).message}</span>
  const actual = { papeles: p?.papeles ?? [], principal: p?.principal ?? null }
  if (!editable) return frasePapeles(actual) || <span className="eq-nada">Nada puesto</span>

  const guardar = (datos: DatosPapeles, texto: string) => void hacer(() => guardarPapeles(cuenta, clave, datos),
    (r) => avisar({ texto, deshacer: () => void hacer(() => guardarPapeles(cuenta, clave, r.antes), () => avisar({ texto: 'Deshecho.' })) }))
  const quien = nombre ?? 'Esta persona'
  const poner = (x: { papeles: Responsabilidad[]; principal: Responsabilidad | null }) =>
    guardar(x, x.papeles.length ? `${quien} lleva: ${frasePapeles(x)}.` : `${quien} no lleva nada por ahora.`)
  const orden = enOrden(actual)
  return (
    <div className="eq-lleva">
      <b>Lo que lleva</b>
      <div className="eq-lleva-opciones" role="group" aria-label="Lo que lleva">
        {RESPONSABILIDADES.map((r) => (
          <label key={r}><input type="checkbox" checked={actual.papeles.includes(r)} disabled={ocupado} onChange={() => poner(alternar(actual, r))} />{NOMBRE_RESPONSABILIDAD[r]}</label>
        ))}
      </div>
      {orden.length > 1 && (
        <label className="eq-lleva-principal">Lo principal
          <select className="eq-select" value={orden[0]} disabled={ocupado} onChange={(e) => poner({ ...actual, principal: e.target.value as Responsabilidad })}>
            {orden.map((r) => <option key={r} value={r}>{NOMBRE_RESPONSABILIDAD[r]}</option>)}
          </select>
        </label>
      )}
      <p className="eq-nota">Con esto se decide lo que ve en Hoy; lo principal sale primero.{p && !p.puesto && orden.length > 0 ? ' Ahora sale solo, por su departamento o porque administra.' : ''} Marcar Renta deja además ver las declaraciones de la renta.</p>
    </div>
  )
}
