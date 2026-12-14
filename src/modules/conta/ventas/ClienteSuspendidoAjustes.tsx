// src/modules/conta/ventas/ClienteSuspendidoAjustes.tsx
//
// SUS1 · Ajustes › Pagos y TPV › «Cuando un cliente queda suspendido» (Julio, 14/12): por empresa, a quién avisa Sumied
// cuando sale la suspensión confirmada de un cliente y cuando se reactiva al pagar (los responsables de sus fichas, los
// administradores, departamentos y personas sueltas), si lo escribe en el chat «Cobros» del CRM, y quién más puede
// levantar una suspensión a mano (los administradores, siempre). Lo cambia un administrador. Nada sale a ningún cliente.
import { useId, useState } from 'react'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton } from '@/modules/conta/diseno'
import { guardarAjusteSuspension, leerAjusteSuspension, type AjusteSuspension } from '@/modules/conta/crm/suspension/api'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
type Borrador = Pick<AjusteSuspension, 'avisar_responsables' | 'avisar_administradores' | 'departamentos' | 'personas' | 'canal_cobros' | 'levantan'>
const quitarOPoner = (lista: string[], id: string) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id])

export function ClienteSuspendidoAjustes() {
  const { activa } = useEmpresas()
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(activa ? () => leerAjusteSuspension(activa.id) : null, `${activa?.id}:${vuelta}:suspension-ajuste`)
  const a = datos.datos
  const [cambios, setB] = useState<Borrador | null>(null)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const idTitulo = useId()
  // Lo que se edita: lo cambiado o, si no se ha tocado nada, lo guardado.
  const b: Borrador | null = cambios ?? (a ? { avisar_responsables: a.avisar_responsables, avisar_administradores: a.avisar_administradores,
    departamentos: a.departamentos, personas: a.personas, canal_cobros: a.canal_cobros, levantan: a.levantan } : null)
  if (!activa) return null
  if (datos.error) return <p className="s-aviso-lista" data-tono="falta" role="alert">No he podido leer a quién se avisa de un cliente suspendido: {msg(datos.error)}</p>
  if (!a || !b) return <p className="fp-apoyo">Leyendo a quién se avisa de un cliente suspendido…</p>
  const puede = a.puedo_cambiar
  const noAdmins = a.gente.filter((g) => !g.admin)

  async function guardar() {
    if (!activa || !b) return
    setOcupado(true); setAviso(null)
    try {
      await guardarAjusteSuspension(activa.id, b)
      const quienes = [b.avisar_responsables && 'los responsables del cliente', b.avisar_administradores && 'los administradores',
        b.departamentos.length && `${b.departamentos.length} ${b.departamentos.length === 1 ? 'departamento' : 'departamentos'}`,
        b.personas.length && `${b.personas.length} ${b.personas.length === 1 ? 'persona' : 'personas'} más`].filter(Boolean)
      setAviso({ ok: true, texto: `Guardado. Se avisará a ${quienes.length ? quienes.join(', ') : 'nadie (revísalo)'}${b.canal_cobros ? ', y en el chat «Cobros»' : ''}.` })
      setB(null); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: msg(e) }) } finally { setOcupado(false) }
  }

  return (
    <section className="fp-bloque" aria-labelledby={idTitulo} data-prueba="cliente-suspendido">
      <div className="fp-bloque-cabeza">
        <div>
          <h2 id={idTitulo} className="fp-titulo">Cuando un cliente queda suspendido</h2>
          <p className="fp-apoyo">Al salir la suspensión que confirma una persona, el cliente se marca en rojo en el CRM (lista, buscador y bandeja) y se avisa al equipo.
            Al pagar todo lo vencido se reactiva solo y se avisa igual. {puede ? '' : 'Lo cambia un administrador.'}</p>
        </div>
      </div>
      <fieldset className="fp-grupo" disabled={!puede || ocupado}>
        <legend className="fp-lado-titulo">A quién se avisa (campana del CRM y móvil)</legend>
        <label className="fp-check"><input type="checkbox" checked={b.avisar_responsables} onChange={(e) => setB({ ...b, avisar_responsables: e.target.checked })} /> Los responsables de las fichas del cliente</label>
        <label className="fp-check"><input type="checkbox" checked={b.avisar_administradores} onChange={(e) => setB({ ...b, avisar_administradores: e.target.checked })} /> Los administradores</label>
        {a.departamentos_cuenta.length > 0 && <p className="fp-apoyo">Departamentos:</p>}
        {a.departamentos_cuenta.map((d) => (
          <label key={d.id} className="fp-check"><input type="checkbox" checked={b.departamentos.includes(d.id)} onChange={() => setB({ ...b, departamentos: quitarOPoner(b.departamentos, d.id) })} /> {d.nombre}</label>
        ))}
        {a.gente.length > 0 && <p className="fp-apoyo">Personas sueltas:</p>}
        {a.gente.map((g) => (
          <label key={g.user_id} className="fp-check"><input type="checkbox" checked={b.personas.includes(g.user_id)} onChange={() => setB({ ...b, personas: quitarOPoner(b.personas, g.user_id) })} /> {g.nombre}{g.admin ? ' (administrador)' : ''}</label>
        ))}
        <label className="fp-check"><input type="checkbox" checked={b.canal_cobros} onChange={(e) => setB({ ...b, canal_cobros: e.target.checked })} /> Escribirlo también en el chat «Cobros» del CRM (nace solo la primera vez, con quien recibe el aviso)</label>
      </fieldset>
      <fieldset className="fp-grupo" disabled={!puede || ocupado}>
        <legend className="fp-lado-titulo">Quién puede levantar una suspensión a mano (con motivo)</legend>
        <p className="fp-apoyo">Los administradores, siempre. Además:</p>
        {noAdmins.length === 0 && <p className="fp-apoyo">No hay más personas en la cuenta.</p>}
        {noAdmins.map((g) => (
          <label key={g.user_id} className="fp-check"><input type="checkbox" checked={b.levantan.includes(g.user_id)} onChange={() => setB({ ...b, levantan: quitarOPoner(b.levantan, g.user_id) })} /> {g.nombre}</label>
        ))}
      </fieldset>
      {puede && <div className="fp-bloque-cabeza"><Boton variante="principal" onClick={() => void guardar()} disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar a quién se avisa'}</Boton></div>}
      {a.cambiado_at && <p className="fp-apoyo">Cambiado por {a.cambiado_nombre ?? 'alguien'} el {new Date(a.cambiado_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' })}.</p>}
      {aviso && <p className="s-aviso-lista" data-tono={aviso.ok ? 'ok' : 'falta'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
    </section>
  )
}
