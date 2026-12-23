// src/modules/conta/crm/embudos/clientes/AutomatizacionPaso.tsx
//
// EMB3 · Una automatización de un paso: cerrada dice qué hace y cuándo; abierta, se rellena con listas, sin programar nada.
// Las que tienen otra forma (varias acciones, un mensaje al cliente) se leen como frase: aquí se apagan o se quitan.
import { ChevronDown, Plus, X } from 'lucide-react'
import type { Condicion } from '@/modules/conta/crm/modelo'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import { cuandoLoHace, OPERADORES, queHace, type Automatizacion, type Cuando, type Nombres, type Que, type ReglaBorrador } from './editorModelo'
import type { Formulario } from './formularios'
import ListaDeTarea, { VariasPersonas } from './ListaDeTarea'
import type { ListaParaTarea } from './listaTarea'
import { opcionesDe, type Campo } from './modelo'
import { elegibles, MOTIVO, pedibles } from './pide'

const CUANDO: [Cuando, string][] = [['entrar', 'Al entrar en el paso'], ['despues', 'Unos días después, si sigue aquí'], ['sin_actividad', 'Cuando lleve días sin actividad']]
const QUE: [Que, string][] = [['crear_tarea', 'Crear una tarea'], ['avisar', 'Avisar a alguien del equipo'], ['asignar', 'Cambiar quién lo lleva'], ['mover', 'Pasar a otro paso'], ['cambiar_dato', 'Cambiar un dato'], ['mandar_correo', 'Mandar un correo al cliente']]
const entero = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v) : NaN)
const numero = (n: number) => (Number.isNaN(n) ? '' : String(n))

export default function AutomatizacionPaso({ r, abierta, aqui, nombres, campos, personas, destinos, listas, crearLista, formularios, frase, alAbrir, alCambiar, alQuitar }: {
  r: ReglaBorrador; abierta: boolean; aqui: string; nombres: Nombres; campos: readonly Campo[]; personas: PersonaChat[]; destinos: { ref: string; nombre: string }[]; frase: string
  /** EMB4 · Las plantillas de tarea del despacho, y cómo guardar una nueva (devuelve su id; null si no se pudo). */
  listas: readonly ListaParaTarea[] | 'cargando' | 'error'; crearLista: (nombre: string, puntos: string[], vistoBueno: boolean) => Promise<string | null>
  /** EMB8 · Los formularios que puede llevar un correo. */
  formularios: readonly Formulario[]
  alAbrir: () => void; alCambiar: (r: ReglaBorrador) => void; alQuitar: () => void
}) {
  const f = r.forma
  const poner = (c: Partial<Automatizacion>) => alCambiar({ ...r, forma: { ...f!, ...c } })
  const plazoDe = (id: string): number | null => (typeof listas === 'string' ? null : listas.find((l) => l.id === id && !l.archivado_at)?.dias_vence ?? null)
  const plazo = f ? plazoDe(f.plantilla) : null
  const titulo = f ? queHace(f, nombres) : r.original!.nombre
  const datos = pedibles(campos).filter((x) => x.campo !== 'contacto' && x.campo !== 'responsable_id' && x.campo !== 'nif')
  const paraSi = [...pedibles(campos).filter((x) => x.campo !== 'contacto'), { campo: 'telefono', nombre: 'Teléfono' }, { campo: 'correo', nombre: 'Correo' }]
  const persona = (valor: string, cambia: (v: string) => void, nombre: string, conResponsable: boolean) => (
    <label className="tn-campo"><span>{nombre}</span><select className="tar-select" value={valor} onChange={(e) => cambia(e.target.value)}>
      {conResponsable ? <option value="responsable">Quien lo lleve</option> : <option value="responsable" disabled>Elegir persona</option>}
      {personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
    </select></label>
  )
  return (
    <div className="ede-auto" data-abierta={abierta} data-apagada={!r.activa}>
      <div className="ede-auto-cab">
        <button type="button" className="ede-auto-abrir" aria-expanded={f ? abierta : undefined} disabled={!f} onClick={alAbrir}>
          <span><b>{titulo}</b><small>{f ? cuandoLoHace(f, nombres) : frase}</small></span>{f && <ChevronDown size={16} aria-hidden />}
        </button>
        <input type="checkbox" role="switch" className="ede-switch" aria-label={`${titulo}: encendida`} title={r.activa ? 'Encendida' : 'Apagada'} checked={r.activa} onChange={(e) => alCambiar({ ...r, activa: e.target.checked })} />
        <button type="button" className="tar-icono tf-cuadro" aria-label={`Quitar «${titulo}»`} title="Quitar" onClick={alQuitar}><X size={15} /></button>
      </div>
      {abierta && f && (
        <div className="ede-auto-datos">
          <label className="tn-campo"><span>Qué hace</span><select className="tar-select" value={f.que} onChange={(e) => poner({ que: e.target.value as Que })}>{QUE.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          {f.que === 'crear_tarea' && <>
            <label className="tn-campo"><span>Qué hay que hacer</span><input autoFocus={!f.titulo} className="tar-input" value={f.titulo} maxLength={160} placeholder="Por ejemplo, Llamar a {nombre}" onChange={(e) => poner({ titulo: e.target.value })} /></label>
            <div className="tn-dos">
              <label className="tn-campo"><span>Para dentro de cuántos días</span><input className="tar-input" inputMode="numeric" value={f.vence === null ? '' : numero(f.vence)} placeholder={plazo === null ? 'Sin fecha' : `${plazo}, el de la lista`} onChange={(e) => poner({ vence: e.target.value.trim() ? entero(e.target.value) : null })} /></label>
              {persona(f.para, (v) => poner({ para: v }), 'Para quién', true)}
            </div>
            <ListaDeTarea valor={f.plantilla} listas={listas} titulo={f.titulo} poner={(plantilla) => poner({ plantilla, ...(f.vence === 0 && plazoDe(plantilla) !== null && { vence: null }) })} crear={crearLista} />
            <div className="tn-dos">
              <VariasPersonas nombre="También participan" elegidas={f.participan} fuera={[f.para, ...f.siguen]} personas={personas} poner={(participan) => poner({ participan })} />
              <VariasPersonas nombre="La siguen, sin hacerla" elegidas={f.siguen} fuera={[f.para, ...f.participan]} personas={personas} poner={(siguen) => poner({ siguen })} />
            </div>
          </>}
          {f.que === 'avisar' && <>
            {persona(f.persona, (v) => poner({ persona: v }), 'A quién', true)}
            <label className="tn-campo"><span>Qué le dice</span><input className="tar-input" value={f.texto} maxLength={400} placeholder="Por ejemplo, {nombre} ha aceptado" onChange={(e) => poner({ texto: e.target.value })} /></label>
          </>}
          {f.que === 'asignar' && persona(f.persona, (v) => poner({ persona: v }), 'Pasa a llevarlo', false)}
          {f.que === 'mover' && <label className="tn-campo"><span>A qué paso</span><select className="tar-select" value={f.paso} onChange={(e) => poner({ paso: e.target.value })}><option value="" disabled>Elegir paso</option>{destinos.filter((d) => d.ref !== aqui).map((d) => <option key={d.ref} value={d.ref}>{d.nombre}</option>)}</select></label>}
          {f.que === 'cambiar_dato' && <div className="tn-dos">
            <label className="tn-campo"><span>Qué dato</span><select className="tar-select" value={f.campo} onChange={(e) => poner({ campo: e.target.value, valor: '' })}><option value="" disabled>Elegir dato</option>{datos.map((d) => <option key={d.campo} value={d.campo}>{d.nombre}</option>)}</select></label>
            <label className="tn-campo"><span>Qué se pone</span><Valor campo={f.campo} valor={f.valor} campos={campos} personas={personas} poner={(valor) => poner({ valor })} /></label>
          </div>}
          {f.que === 'mandar_correo' && <>
            <label className="tn-campo"><span>Asunto</span><input autoFocus={!f.asunto} className="tar-input" value={f.asunto} maxLength={200} placeholder="Por ejemplo, Nos faltan unos datos" onChange={(e) => poner({ asunto: e.target.value })} /></label>
            <label className="tn-campo"><span>Formulario que lleva</span><select className="tar-select" value={f.formulario} onChange={(e) => poner(conFormulario(f, e.target.value))}>
              <option value="">Ninguno</option>{formularios.filter((x) => x.activo || x.id === f.formulario).map((x) => <option key={x.id} value={x.id}>{x.nombre}{x.activo ? '' : ' (apagado)'}</option>)}
            </select></label>
            <label className="tn-campo"><span>Correo</span><textarea className="tar-input ede-correo" rows={7} value={f.cuerpo} maxLength={4000} placeholder={'Hola, {nombre}:\n\nPara seguir necesitamos…'} onChange={(e) => poner({ cuerpo: e.target.value })} /></label>
            {f.cuando !== 'sin_actividad' && <div className="tn-dos">
              <label className="tn-campo"><span>Si no contesta</span><select className="tar-select" value={f.veces} onChange={(e) => poner({ veces: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n === 1 ? 'No insistir' : `Mandarlo ${n} veces en total`}</option>)}</select></label>
              {f.veces > 1 && <label className="tn-campo"><span>Días entre uno y otro</span><input className="tar-input" inputMode="numeric" value={numero(f.cada)} onChange={(e) => poner({ cada: entero(e.target.value) })} /></label>}
            </div>}
          </>}
          <div className="tn-dos">
            <label className="tn-campo"><span>Cuándo</span><select className="tar-select" value={f.cuando} onChange={(e) => poner({ cuando: e.target.value as Cuando })}>{CUANDO.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
            {f.cuando !== 'entrar' && <label className="tn-campo"><span>Cuántos días</span><input className="tar-input" inputMode="numeric" value={numero(f.dias)} onChange={(e) => poner({ dias: entero(e.target.value) })} /></label>}
          </div>
          {f.si.map((c, k) => {
            const cambia = (n: Partial<Condicion>) => poner({ si: f.si.map((x, j) => (j === k ? { ...x, ...n } : x)) })
            return (
              <div key={k} className="ede-si"><span>{k ? 'y' : 'Solo si'}</span>
                <select className="tar-select" aria-label="Dato que se mira" value={c.campo} onChange={(e) => cambia({ campo: e.target.value, valor: '' })}><option value="" disabled>Elegir dato</option>{paraSi.filter((d) => d.campo !== MOTIVO).map((d) => <option key={d.campo} value={d.campo}>{d.nombre}</option>)}</select>
                <select className="tar-select" aria-label="Cómo se compara" value={c.op} onChange={(e) => cambia({ op: e.target.value as Condicion['op'] })}>{OPERADORES.map(([o, n]) => <option key={o} value={o}>{n}</option>)}</select>
                {c.op !== 'vacio' && c.op !== 'no_vacio' && <Valor campo={c.campo} valor={String(c.valor ?? '')} campos={campos} personas={personas} poner={(valor) => cambia({ valor })} />}
                <button type="button" className="tar-icono tf-cuadro" aria-label="Quitar esta condición" onClick={() => poner({ si: f.si.filter((_, j) => j !== k) })}><X size={15} /></button>
              </div>
            )
          })}
          {(f.que === 'crear_tarea' || f.que === 'avisar' || f.que === 'mandar_correo') && <p className="tar-gris">Donde pongas {'{nombre}'} saldrá el nombre de la ficha{f.formulario ? <>, y donde pongas {'{formulario}'}, el enlace para rellenarlo</> : null}.
            {f.que === 'mandar_correo' && f.cuando !== 'sin_actividad' && (f.veces > 1 || f.cuando === 'despues') && ' No se manda si antes contesta, firma, paga, rellena el formulario o sale del paso.'}</p>}
          <div className="ede-auto-pie">
            <button type="button" className="tar-enlace" onClick={() => poner({ si: [...f.si, { campo: '', op: 'igual', valor: '' }] })}><Plus size={14} aria-hidden />{f.si.length ? 'Otra condición' : 'Solo si…'}</button>
            <button type="button" className="tar-boton" onClick={alAbrir}>Listo</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Al elegir formulario, su enlace entra en el correo si aún no está; al quitarlo, sale. */
function conFormulario(f: Automatizacion, formulario: string): Partial<Automatizacion> {
  if (!formulario) return { formulario, base: '', cuerpo: f.cuerpo.replace(/\n*\{formulario\}/g, '') }
  return { formulario, base: window.location.origin, cuerpo: f.cuerpo.includes('{formulario}') ? f.cuerpo : `${f.cuerpo.trimEnd() || 'Hola, {nombre}:\n\nPara seguir necesitamos unos datos. Los puedes rellenar aquí:'}\n\n{formulario}` }
}

/** La caja del valor de un dato: su lista si la tiene, las personas si es quien lo lleva, o texto. */
function Valor({ campo, valor, campos, personas, poner }: { campo: string; valor: string; campos: readonly Campo[]; personas: PersonaChat[]; poner: (v: string) => void }) {
  const c = campos.find((x) => `datos.${x.clave}` === campo)
  const opciones = campo === 'responsable_id' ? personas.map((p) => ({ clave: p.user_id, nombre: p.nombre })) : c ? elegibles(opcionesDe([c], c.clave)) : []
  if (opciones.length) return <select className="tar-select" aria-label="Valor" value={valor} onChange={(e) => poner(e.target.value)}><option value="" disabled>Elegir</option>{opciones.map((o) => <option key={o.clave} value={o.clave}>{o.nombre}</option>)}</select>
  return <input className="tar-input" aria-label="Valor" type={c?.tipo === 'fecha' ? 'date' : 'text'} inputMode={campo === 'importe' || c?.tipo === 'numero' ? 'decimal' : undefined} value={valor} maxLength={200} disabled={!campo} onChange={(e) => poner(e.target.value)} />
}
