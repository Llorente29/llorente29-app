// src/modules/conta/ventas/ClienteSuspendidoBloqueos.tsx
//
// SUS2 · Ajustes › Pagos y TPV › «Qué se pide con un cliente suspendido» (Julio, 14/12): por empresa, si al crear una
// tarea de su ficha, moverla de etapa o presentar sus impuestos se pide el motivo (nunca se bloquea: el motivo queda en la
// línea de tiempo del cliente), y si sus tareas abiertas pasan a «En pausa por impago» y vuelven solas al reactivarse.
// De serie, todo apagado. Contestarle no pregunta nunca. Lo cambia un administrador.
import { useId, useState } from 'react'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton } from '@/modules/conta/diseno'
import { guardarBloqueos, leerBloqueos, type BloqueosSuspension } from '@/modules/conta/crm/suspension/motivo'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
type Borrador = Pick<BloqueosSuspension, 'motivo_tareas' | 'motivo_etapas' | 'motivo_presentar' | 'pausar_tareas'>

export function ClienteSuspendidoBloqueos() {
  const { activa } = useEmpresas()
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(activa ? () => leerBloqueos(activa.id) : null, `${activa?.id}:${vuelta}:suspension-bloqueos`)
  const a = datos.datos
  const [cambios, setB] = useState<Borrador | null>(null)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const idTitulo = useId()
  const b: Borrador | null = cambios ?? (a ? { motivo_tareas: a.motivo_tareas, motivo_etapas: a.motivo_etapas, motivo_presentar: a.motivo_presentar, pausar_tareas: a.pausar_tareas } : null)
  if (!activa) return null
  if (datos.error) return <p className="s-aviso-lista" data-tono="falta" role="alert">No he podido leer qué se pide con un cliente suspendido: {msg(datos.error)}</p>
  if (!a || !b) return <p className="fp-apoyo">Leyendo qué se pide con un cliente suspendido…</p>
  const puede = a.puedo_cambiar

  async function guardar() {
    if (!activa || !b) return
    setOcupado(true); setAviso(null)
    try {
      const r = await guardarBloqueos(activa.id, b)
      const pide = [r.motivo_tareas && 'tareas nuevas', r.motivo_etapas && 'cambios de etapa', r.motivo_presentar && 'presentaciones'].filter(Boolean)
      const movidas = r.tareas_movidas ?? 0
      const pausa = movidas > 0
        ? (r.pausar_tareas ? ` ${movidas} ${movidas === 1 ? 'tarea abierta pasa' : 'tareas abiertas pasan'} a «En pausa por impago».` : ` ${movidas} ${movidas === 1 ? 'tarea vuelve' : 'tareas vuelven'} a como estaban.`)
        : ''
      setAviso({ ok: true, texto: `Guardado. ${pide.length ? `Se pedirá motivo en ${pide.join(', ')}.` : 'No se pide motivo en nada.'} ${r.pausar_tareas ? 'Las tareas de los suspendidos se pausan.' : 'Las tareas no se pausan.'}${pausa}` })
      setB(null); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: msg(e) }) } finally { setOcupado(false) }
  }

  return (
    <section className="fp-bloque" aria-labelledby={idTitulo} data-prueba="cliente-suspendido-bloqueos">
      <div className="fp-bloque-cabeza">
        <div>
          <h2 id={idTitulo} className="fp-titulo">Qué se pide con un cliente suspendido</h2>
          <p className="fp-apoyo">Nada se bloquea: cualquiera puede seguir trabajando con él. Lo que marques avisa y pide el motivo, que queda en su línea de tiempo.
            Contestarle nunca pregunta. {puede ? '' : 'Lo cambia un administrador.'}</p>
        </div>
      </div>
      <fieldset className="fp-grupo" disabled={!puede || ocupado}>
        <legend className="fp-lado-titulo">Pedir el motivo al…</legend>
        <label className="fp-check"><input type="checkbox" checked={b.motivo_tareas} onChange={(e) => setB({ ...b, motivo_tareas: e.target.checked })} /> Crear una tarea nueva de su ficha</label>
        <label className="fp-check"><input type="checkbox" checked={b.motivo_etapas} onChange={(e) => setB({ ...b, motivo_etapas: e.target.checked })} /> Cambiar de etapa su ficha</label>
        <label className="fp-check"><input type="checkbox" checked={b.motivo_presentar} onChange={(e) => setB({ ...b, motivo_presentar: e.target.checked })} /> Presentar sus impuestos (y su Renta, cuando se presente desde Sumied)</label>
      </fieldset>
      <fieldset className="fp-grupo" disabled={!puede || ocupado}>
        <legend className="fp-lado-titulo">Sus tareas</legend>
        <label className="fp-check"><input type="checkbox" checked={b.pausar_tareas} onChange={(e) => setB({ ...b, pausar_tareas: e.target.checked })} /> Pasar sus tareas abiertas a «En pausa por impago» (no se borra nada; vuelven solas, como estaban, al reactivarse)</label>
        {a.suspendidos > 0 && <p className="fp-apoyo">Hoy hay {a.suspendidos} {a.suspendidos === 1 ? 'cliente suspendido' : 'clientes suspendidos'} en esta empresa{a.en_pausa > 0 ? `, con ${a.en_pausa} ${a.en_pausa === 1 ? 'tarea' : 'tareas'} en pausa` : ''}. Encenderlo o apagarlo vale también para ellos.</p>}
      </fieldset>
      {puede && <div className="fp-bloque-cabeza"><Boton variante="principal" onClick={() => void guardar()} disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar qué se pide'}</Boton></div>}
      {aviso && <p className="s-aviso-lista" data-tono={aviso.ok ? 'ok' : 'falta'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
    </section>
  )
}
