// src/modules/conta/crm/tareas/ia/VariasTareas.tsx
//
// CRMI1 · «Varias de un tirón»: se cuenta lo que hay que hacer (escrito, pegado o dictado con el teclado del móvil) y la IA lo
// separa en tareas con su persona, su día y su cliente. Se revisan aquí y se crean las elegidas; lo que falle se queda para reintentar.
import { useState } from 'react'
import { Sparkles, X } from 'lucide-react'
import { buscarFichas, type FichaCorta, type Persona } from '@/modules/conta/crm/canal'
import * as api from '@/modules/conta/crm/tareas/api'
import { sacarTareas } from '@/modules/conta/crm/tareas/ia/apiIa'
import { diaMadrid, moverAlDia } from '@/modules/conta/crm/tareas/modelo'

interface Fila { va: boolean; titulo: string; detalle: string | null; persona: string; dia: string; /** Cómo se dijo el cliente, y las fichas que se le parecen. */ cliente: string | null; fichas: FichaCorta[]; ficha: string }

export default function VariasTareas({ cuenta, yo, personas, cerrar, alCrear }: {
  cuenta: string; yo: string | null; personas: Persona[]; cerrar: () => void; alCrear: (texto: string) => void
}) {
  const [texto, setTexto] = useState('')
  const [filas, setFilas] = useState<Fila[] | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const van = (filas ?? []).filter((f) => f.va && f.titulo.trim())
  const cambiar = (i: number, c: Partial<Fila>) => setFilas((fs) => fs!.map((f, j) => (j === i ? { ...f, ...c } : f)))
  const hacer = async (f: () => Promise<void>) => {
    setOcupado(true); setError(null)
    try { await f() } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }

  const sacar = () => hacer(async () => {
    const tareas = await sacarTareas(cuenta, texto.trim())
    if (!tareas.length) { setError('Ahí no ha encontrado nada que hacer. Prueba a contarlo con un verbo: «llamar», «enviar», «revisar»…'); return }
    const nombres = [...new Set(tareas.map((t) => t.cliente).filter((c): c is string => !!c))]
    const fichas = new Map(await Promise.all(nombres.map(async (n) => [n, await buscarFichas(cuenta, n)] as const)))
    setFilas(tareas.map((t) => {
      const suyas = t.cliente ? fichas.get(t.cliente) ?? [] : []
      // Solo se pone sola si no hay duda: una única ficha.
      return { va: true, titulo: t.titulo, detalle: t.detalle, persona: t.persona ?? yo ?? '', dia: t.dia ?? '', cliente: t.cliente, fichas: suyas, ficha: suyas.length === 1 ? suyas[0].id : '' }
    }))
  })
  const crear = () => hacer(async () => {
    const fallos: string[] = []
    const quedan: Fila[] = []
    let creadas = 0
    for (const f of filas!) {
      if (!van.includes(f)) { quedan.push(f); continue }
      try {
        // El cliente que se nombró y no se ha enlazado no se pierde: queda escrito en el detalle.
        const detalle = [f.detalle, f.cliente && !f.ficha ? `Cliente: ${f.cliente}` : null].filter(Boolean).join('\n')
        await api.crearTarea(cuenta, { titulo: f.titulo.trim(), detalle: detalle || undefined, responsable_id: f.persona || undefined, vence_at: f.dia ? moverAlDia(null, f.dia) : undefined, registro_id: f.ficha || undefined })
        creadas++
      } catch (e) { fallos.push(e instanceof Error ? e.message : String(e)); quedan.push(f) }
    }
    if (!fallos.length) { alCrear(creadas === 1 ? '1 tarea creada.' : `${creadas} tareas creadas.`); return }
    setFilas(quedan)
    setError(`${creadas ? `${creadas} creadas; ` : ''}${fallos.length === 1 ? '1 no se ha podido crear' : `${fallos.length} no se han podido crear`}: ${[...new Set(fallos)].join(' ')}`)
  })

  return (
    <div className="tn-velo" onMouseDown={(e) => { if (e.target === e.currentTarget && !texto.trim()) cerrar() }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' && !texto.trim()) cerrar() }}>
      <form className="tn ia-varias" role="dialog" aria-modal="true" aria-label="Varias tareas de un tirón" onSubmit={(e) => { e.preventDefault(); if (!ocupado) void (filas ? crear() : sacar()) }}>
        <header><h2>Varias tareas de un tirón</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin crear" onClick={cerrar}><X size={16} /></button></header>
        {!filas ? (
          <>
            <label className="tn-campo"><span>Cuenta lo que hay que hacer, como lo dirías. También puedes pegar un correo o unas notas.</span>
              <textarea autoFocus className="tar-input" rows={7} maxLength={4000} value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Lo que hay que hacer"
                placeholder="Mañana llamar al Bar de Mentira por el alquiler. Ana, que mire las nóminas antes del viernes. Y pedir el certificado de la notaría." />
            </label>
            {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
            <footer><span className="tar-gris">Las verás antes de crearlas.</span><button type="submit" className="tar-boton principal" disabled={ocupado || texto.trim().length < 5}><Sparkles size={14} aria-hidden />{ocupado ? 'Separándolas…' : 'Sacar las tareas'}</button></footer>
          </>
        ) : (
          <>
            <ul className="ia-filas">
              {filas.map((f, i) => (
                <li key={i} data-va={f.va}>
                  <input type="checkbox" checked={f.va} aria-label={`Crear «${f.titulo}»`} onChange={(e) => cambiar(i, { va: e.target.checked })} />
                  <div>
                    <input className="tar-input" value={f.titulo} maxLength={300} aria-label={`Tarea ${i + 1}`} onChange={(e) => cambiar(i, { titulo: e.target.value })} />
                    <div className="ia-datos">
                      <select className="tar-select" value={f.persona} aria-label={`Quién lleva la tarea ${i + 1}`} onChange={(e) => cambiar(i, { persona: e.target.value })}>
                        {yo && <option value={yo}>Yo</option>}
                        {personas.filter((p) => p.user_id !== yo).map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
                        <option value="">Nadie todavía</option>
                      </select>
                      <input type="date" className="tar-input" value={f.dia} min={diaMadrid(new Date())} aria-label={`Para cuándo la tarea ${i + 1}`} onChange={(e) => cambiar(i, { dia: e.target.value })} />
                      {f.cliente && (f.fichas.length > 0 ? (
                        <select className="tar-select" value={f.ficha} aria-label={`Cliente de la tarea ${i + 1}`} onChange={(e) => cambiar(i, { ficha: e.target.value })}>
                          <option value="">{f.fichas.length > 1 ? `¿Qué «${f.cliente}»?` : 'Sin cliente'}</option>
                          {f.fichas.map((x) => <option key={x.id} value={x.id}>{x.titulo}</option>)}
                        </select>
                      ) : <span className="tar-gris">«{f.cliente}» no está en las fichas: queda escrito en la tarea.</span>)}
                    </div>
                    {f.detalle && <p className="tar-gris">{f.detalle}</p>}
                  </div>
                </li>
              ))}
            </ul>
            {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
            <footer><button type="button" className="tar-boton" disabled={ocupado} onClick={() => { setFilas(null); setError(null) }}>Volver al texto</button>
              <button type="submit" className="tar-boton principal" disabled={ocupado || !van.length}>{ocupado ? 'Creando…' : van.length === 1 ? 'Crear 1 tarea' : `Crear ${van.length} tareas`}</button></footer>
          </>
        )}
      </form>
    </div>
  )
}
