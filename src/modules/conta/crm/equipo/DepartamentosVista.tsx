// src/modules/conta/crm/equipo/DepartamentosVista.tsx
//
// CRM16 · La pestaña «Departamentos» de «Equipo» (módulo 2 del mapa del CRM, PR 2). El árbol propio del despacho:
// crear, cambiar el nombre pulsándolo, mover arrastrando (o con «Mover a…»), poner responsable y quitar (con gente, hay
// que decir adónde pasa; todo se puede deshacer). Para empezar: la plantilla de una asesoría o copiar el árbol de
// Bitrix24. Los de Bitrix24 se ven al lado, de solo lectura, y cada uno corresponde a uno propio: así su gente sale en
// el propio sin tocar Bitrix24. Quien no es administrador del CRM lo ve, sin poder cambiarlo.
import { useMemo, useRef, useState, type DragEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpToLine, Building2, Copy, Crown, FolderTree, GripVertical, LayoutList, Lock, Pencil, Plus, Trash2, Users } from 'lucide-react'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import {
  arbol, arbolBitrix, conLosSuyos, correspondencias, gentePorDepartamento, nombreConCamino, PLANTILLA_ASESORIA,
  type NodoDepartamento,
} from '@/modules/conta/crm/equipo/departamentos'
import {
  borrarDepartamento, corresponderBitrix, deshacerBorrarDepartamento, empezarDepartamentos, guardarDepartamento, leerDepartamentos,
} from '@/modules/conta/crm/equipo/api'
import { Chip, Vacio } from '@/modules/conta/crm/piel/Piel'
// Chip: en la lista de Bitrix24 (cuánta gente trae cada uno).

export interface AvisoEquipo { texto: string; deshacer?: () => void }

export default function DepartamentosVista({ cuenta, puedo, equipo, alAbrirPersona, alAviso }: {
  cuenta: string; puedo: boolean; equipo: readonly PersonaEquipo[]; alAbrirPersona: (clave: string) => void; alAviso: (a: AvisoEquipo | null) => void
}) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', cuenta, 'departamentos'], queryFn: () => leerDepartamentos(cuenta), staleTime: 60_000 })
  const propios = useMemo(() => q.data?.propios ?? [], [q.data?.propios])
  const bitrix = useMemo(() => q.data?.bitrix ?? [], [q.data?.bitrix])
  const nodos = useMemo(() => arbol(propios), [propios])
  const nodosBitrix = useMemo(() => arbolBitrix(bitrix), [bitrix])
  const gente = useMemo(() => gentePorDepartamento(q.data?.asignados ?? []), [q.data?.asignados])
  const corresponde = useMemo(() => correspondencias(propios), [propios])
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const [nuevoEn, setNuevoEn] = useState<string | null | undefined>(undefined) // undefined: cerrado; null: arriba del todo
  const [quitar, setQuitar] = useState<string | null>(null)
  const [arrastrado, setArrastrado] = useState<string | null>(null)
  const [encima, setEncima] = useState<string | null>(null)
  const prohibidos = useMemo(() => (arrastrado ? conLosSuyos(propios, arrastrado) : new Set<string>()), [arrastrado, propios])
  const personas = equipo.filter((p) => p.grupo === 'equipo')

  async function hacer<T>(f: () => Promise<T>, aviso: (r: T) => AvisoEquipo | null) {
    setOcupado(true); setFallo(null)
    try {
      const r = await f()
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['crm', cuenta, 'departamentos'] }),
        qc.invalidateQueries({ queryKey: ['crm', cuenta, 'equipo'] }),
      ])
      alAviso(aviso(r))
      return true
    } catch (e) { setFallo((e as Error).message); return false } finally { setOcupado(false) }
  }

  const guardar = (n: NodoDepartamento, datos: Parameters<typeof guardarDepartamento>[2], texto: string, antes: Parameters<typeof guardarDepartamento>[2]) =>
    hacer(() => guardarDepartamento(cuenta, n.id, datos), () => ({ texto, deshacer: () => void hacer(() => guardarDepartamento(cuenta, n.id, antes), () => ({ texto: 'Deshecho.' })) }))

  const mover = (id: string, padre: string | null) => {
    const n = nodos.find((x) => x.id === id)
    if (!n || n.padre_id === padre) return
    const destino = padre ? nodos.find((x) => x.id === padre) : null
    void guardar(n, { padre_id: padre }, destino ? `«${n.nombre}» ahora va dentro de «${destino.nombre}».` : `«${n.nombre}» ahora va arriba del todo.`, { padre_id: n.padre_id })
  }

  const soltar = (padre: string | null) => (e: DragEvent) => {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/plain') || arrastrado
    setArrastrado(null); setEncima(null)
    if (id && (padre === null || !conLosSuyos(propios, id).has(padre))) mover(id, padre)
  }

  if (q.isLoading) return <p className="eq-nota">Cargando los departamentos…</p>
  if (q.isError) return <p className="eq-error" role="alert">No se han podido leer los departamentos: {(q.error as Error).message}</p>

  return (
    <div className={`dp${bitrix.length ? ' dp-con-bitrix' : ''}`}>
      <section className="crm-tarjeta dp-arbol" aria-label="Departamentos del despacho">
        <header className="dp-cabeza">
          <div>
            <h2><FolderTree size={16} aria-hidden />Departamentos del despacho</h2>
            <p className="eq-nota">
              {propios.length
                ? `${propios.length} ${propios.length === 1 ? 'departamento' : 'departamentos'}. ${puedo ? 'Pulsa un nombre para cambiarlo y arrastra para moverlo.' : 'Los monta el administrador de Nexo.'}`
                : 'Aún no hay ninguno.'}
            </p>
          </div>
          {puedo && propios.length > 0 && (
            <button className="eq-boton eq-boton-accion" disabled={ocupado} onClick={() => { setNuevoEn(null); setQuitar(null) }}><Plus size={15} aria-hidden />Nuevo departamento</button>
          )}
        </header>
        {fallo && <p className="eq-panel-aviso eq-panel-aviso-mal dp-fallo" role="alert">{fallo}</p>}

        {!propios.length && (puedo
          ? <Empezar hayBitrix={bitrix.filter((b) => b.padre === null).length === 1 ? bitrix.length - 1 : bitrix.length} ocupado={ocupado}
              alEmpezar={(desde) => void hacer(() => empezarDepartamentos(cuenta, desde), (r) => ({ texto: r.texto }))}
              alDeCero={() => setNuevoEn(null)} />
          : <Vacio icono={Building2} titulo="Aún no hay departamentos propios">Los monta el administrador de Nexo desde esta pestaña.</Vacio>)}

        {nuevoEn === null && (
          <Nuevo ocupado={ocupado} donde={null} alCancelar={() => setNuevoEn(undefined)}
            alCrear={async (nombre) => { if (await hacer(() => guardarDepartamento(cuenta, null, { nombre }), (r) => ({ texto: r.texto }))) setNuevoEn(undefined) }} />
        )}

        {arrastrado && (
          <div className={`dp-arriba${encima === '' ? ' dp-encima' : ''}`} onDragOver={(e) => { e.preventDefault(); setEncima('') }}
            onDragLeave={() => setEncima(null)} onDrop={soltar(null)}>
            <ArrowUpToLine size={14} aria-hidden />Suelta aquí para dejarlo arriba del todo
          </div>
        )}

        <ul className="dp-lista" role="tree" aria-label="Árbol de departamentos">
          {nodos.map((n) => {
            const suya = personas.filter((p) => p.departamento_id === n.id)
            const responsable = n.responsable_clave ? equipo.find((p) => p.clave === n.responsable_clave) ?? null : null
            const total = gente.get(n.id) ?? 0
            const puedeSoltar = !!arrastrado && !prohibidos.has(n.id)
            return (
              <li key={n.id} role="treeitem" aria-level={n.nivel + 1} aria-selected={false}
                className={`dp-fila${encima === n.id ? ' dp-encima' : ''}${arrastrado === n.id ? ' dp-arrastrado' : ''}`}
                style={{ ['--dp-nivel' as string]: n.nivel }}
                draggable={puedo && !ocupado}
                onDragStart={(e) => { e.dataTransfer.setData('text/plain', n.id); e.dataTransfer.effectAllowed = 'move'; setArrastrado(n.id); setQuitar(null) }}
                onDragEnd={() => { setArrastrado(null); setEncima(null) }}
                onDragOver={(e) => { if (puedeSoltar) { e.preventDefault(); setEncima(n.id) } }}
                onDragLeave={() => setEncima((x) => (x === n.id ? null : x))}
                onDrop={puedeSoltar ? soltar(n.id) : undefined}>
                <div className="dp-linea">
                  {puedo && <span className="dp-asa" title="Arrastra para moverlo dentro de otro"><GripVertical size={15} aria-hidden /></span>}
                  <Building2 size={15} className="dp-ico" aria-hidden />
                  <div className="dp-nombre">
                    {puedo
                      ? <Nombre valor={n.nombre} ocupado={ocupado}
                          alGuardar={(nombre) => guardar(n, { nombre }, `Ahora se llama «${nombre}».`, { nombre: n.nombre })} />
                      : <b>{n.nombre}</b>}
                  </div>
                  <div className="dp-caras" aria-label={`${total} ${total === 1 ? 'persona' : 'personas'}`}>
                    {suya.slice(0, 5).map((p) => (
                      <button key={p.clave} className="dp-cara" onClick={() => alAbrirPersona(p.clave)} title={p.nombre ?? undefined}><Cara persona={p} tam={24} titulo={false} /></button>
                    ))}
                    {suya.length > 5 && <span className="dp-mas">+{suya.length - 5}</span>}
                    <span className={`dp-cuantos${total ? '' : ' eq-nada'}`}>{total ? `${total} ${total === 1 ? 'persona' : 'personas'}` : 'Vacío'}</span>
                  </div>
                  <div className="dp-responsable">
                    <span className="dp-etiqueta"><Crown size={12} aria-hidden />Lo dirige</span>
                    {puedo
                      ? <select className="eq-select" value={n.responsable_clave ?? ''} disabled={ocupado} aria-label={`Responsable de ${n.nombre}`}
                          onChange={(e) => {
                            const clave = e.target.value || null
                            const quien = clave ? equipo.find((p) => p.clave === clave)?.nombre ?? 'Esa persona' : null
                            void guardar(n, { responsable: clave }, quien ? `${quien} dirige «${n.nombre}».` : `«${n.nombre}» se queda sin responsable.`, { responsable: n.responsable_clave })
                          }}>
                          <option value="">Sin responsable</option>
                          {personas.map((p) => <option key={p.clave} value={p.clave}>{p.nombre ?? 'Sin nombre'}</option>)}
                          {responsable && responsable.grupo !== 'equipo' && <option value={responsable.clave}>{responsable.nombre ?? 'Sin nombre'}</option>}
                        </select>
                      : <span className={responsable ? '' : 'eq-nada'}>{responsable?.nombre ?? 'Sin responsable'}</span>}
                  </div>
                  {puedo && (
                    <div className="dp-acciones">
                      <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => { setNuevoEn(n.id); setQuitar(null) }}><Plus size={13} aria-hidden />Dentro</button>
                      <select className="eq-select dp-mover" value="" disabled={ocupado} aria-label={`Mover ${n.nombre} a…`}
                        onChange={(e) => { if (e.target.value) mover(n.id, e.target.value === '-' ? null : e.target.value) }}>
                        <option value="">Mover a…</option>
                        {n.padre_id && <option value="-">Arriba del todo</option>}
                        {nodos.filter((x) => !conLosSuyos(propios, n.id).has(x.id) && x.id !== n.padre_id).map((x) => <option key={x.id} value={x.id}>{nombreConCamino(x)}</option>)}
                      </select>
                      <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => { setQuitar(quitar === n.id ? null : n.id); setNuevoEn(undefined) }}
                        aria-label={`Quitar ${n.nombre}`}><Trash2 size={13} aria-hidden /></button>
                    </div>
                  )}
                </div>
                {n.bitrix_ids.length > 0 && (
                  <div className="dp-de-bitrix">
                    <Lock size={11} aria-hidden />Recoge a la gente de Bitrix24 en: {n.bitrix_ids.map((b) => bitrix.find((x) => x.bitrix_id === b)?.nombre ?? b).join(', ')}
                  </div>
                )}
                {nuevoEn === n.id && (
                  <Nuevo ocupado={ocupado} donde={n.nombre} alCancelar={() => setNuevoEn(undefined)}
                    alCrear={async (nombre) => { if (await hacer(() => guardarDepartamento(cuenta, null, { nombre, padre_id: n.id }), (r) => ({ texto: r.texto }))) setNuevoEn(undefined) }} />
                )}
                {quitar === n.id && (
                  <Quitar n={n} total={total} nodos={nodos.filter((x) => x.id !== n.id)} ocupado={ocupado} alCancelar={() => setQuitar(null)}
                    alQuitar={async (pasarA) => {
                      const ok = await hacer(() => borrarDepartamento(cuenta, n.id, pasarA),
                        (r) => ({ texto: r.texto, deshacer: () => void hacer(() => deshacerBorrarDepartamento(cuenta, n.id), (d) => ({ texto: d.texto })) }))
                      if (ok) setQuitar(null)
                    }} />
                )}
              </li>
            )
          })}
        </ul>
      </section>

      {bitrix.length > 0 && (
        <aside className="crm-tarjeta dp-bitrix" aria-label="Departamentos de Bitrix24">
          <header className="dp-cabeza">
            <div>
              <h2><Lock size={15} aria-hidden />En Bitrix24 <span className="eq-de-bitrix">solo lectura</span></h2>
              <p className="eq-nota">Se copian cada 5 minutos y aquí no se cambian. {propios.length ? 'Elige a qué departamento propio corresponde cada uno: su gente sale allí.' : 'Copia este árbol para empezar, o crea el tuyo.'}</p>
            </div>
          </header>
          <ul className="dp-lista dp-lista-bitrix">
            {nodosBitrix.map((b) => {
              const n = equipo.filter((p) => p.departamento_bitrix_id === b.bitrix_id && p.grupo === 'equipo').length
              const propio = corresponde.get(b.bitrix_id) ?? ''
              return (
                <li key={b.bitrix_id} className="dp-fila dp-fila-bitrix" style={{ ['--dp-nivel' as string]: b.nivel }}>
                  <div className="dp-linea">
                    <span className="dp-nombre">{b.nombre}{b.nivel > 0 && <small className="dp-dentro">dentro de {b.camino[b.camino.length - 2]}</small>}</span>
                    <Chip tono="gris" icono={Users}>{n}</Chip>
                  </div>
                  {propios.length > 0 && (
                    <label className="dp-corresponde">
                      <span>Corresponde a</span>
                      {puedo
                        ? <select className="eq-select" value={propio} disabled={ocupado} aria-label={`A qué departamento propio corresponde ${b.nombre}`}
                            onChange={(e) => {
                              const destino = e.target.value || null
                              void hacer(() => corresponderBitrix(cuenta, b.bitrix_id, destino),
                                (r) => ({ texto: `${b.nombre}: ${r.texto}`, deshacer: () => void hacer(() => corresponderBitrix(cuenta, b.bitrix_id, propio || null), () => ({ texto: 'Deshecho.' })) }))
                            }}>
                            <option value="">Ninguno</option>
                            {nodos.map((x) => <option key={x.id} value={x.id}>{nombreConCamino(x)}</option>)}
                          </select>
                        : <b>{nodos.find((x) => x.id === propio)?.nombre ?? 'Ninguno'}</b>}
                    </label>
                  )}
                </li>
              )
            })}
          </ul>
        </aside>
      )}
    </div>
  )
}

function Empezar({ hayBitrix, ocupado, alEmpezar, alDeCero }: { hayBitrix: number; ocupado: boolean; alEmpezar: (desde: 'sector' | 'bitrix') => void; alDeCero: () => void }) {
  return (
    <div className="dp-empezar">
      <p>Elige cómo empezar. Después puedes cambiar los nombres, moverlos y añadir o quitar los que quieras.</p>
      <div className="dp-opciones">
        <button className="dp-opcion" disabled={ocupado} onClick={() => alEmpezar('sector')}>
          <LayoutList size={20} aria-hidden />
          <b>Usar los de una asesoría</b>
          <span>{PLANTILLA_ASESORIA.join(', ')}.</span>
        </button>
        {hayBitrix > 0 && (
          <button className="dp-opcion" disabled={ocupado} onClick={() => alEmpezar('bitrix')}>
            <Copy size={20} aria-hidden />
            <b>Copiar los de Bitrix24</b>
            <span>{hayBitrix} departamentos, con su gente y su responsable. En Bitrix24 no cambia nada.</span>
          </button>
        )}
        <button className="dp-opcion" disabled={ocupado} onClick={alDeCero}>
          <Plus size={20} aria-hidden />
          <b>Empezar de cero</b>
          <span>Crea el primero y ve añadiendo.</span>
        </button>
      </div>
    </div>
  )
}

function Nuevo({ donde, ocupado, alCrear, alCancelar }: { donde: string | null; ocupado: boolean; alCrear: (nombre: string) => void; alCancelar: () => void }) {
  const [nombre, setNombre] = useState('')
  return (
    <form className="dp-nuevo" onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) alCrear(nombre.trim()) }}>
      <label className="eq-campo">
        <span>{donde ? `Nuevo departamento dentro de «${donde}»` : 'Nuevo departamento'}</span>
        <input autoFocus value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} placeholder="Por ejemplo, Fiscal"
          onKeyDown={(e) => { if (e.key === 'Escape') alCancelar() }} />
      </label>
      <button className="eq-boton eq-boton-accion" disabled={ocupado || !nombre.trim()}>Crear</button>
      <button type="button" className="eq-boton" onClick={alCancelar}>Cancelar</button>
    </form>
  )
}

function Nombre({ valor, ocupado, alGuardar }: { valor: string; ocupado: boolean; alGuardar: (nombre: string) => void }) {
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState(valor)
  const input = useRef<HTMLInputElement>(null)
  if (!editando) {
    return <button className="eq-dato dp-dato" onClick={() => { setTexto(valor); setEditando(true) }} title="Pulsa para cambiar el nombre"><b>{valor}</b><Pencil size={12} className="eq-dato-lapiz" aria-hidden /></button>
  }
  const guardar = () => { const t = texto.trim(); setEditando(false); if (t && t !== valor) alGuardar(t) }
  return (
    <span className="eq-editar">
      <input ref={input} autoFocus value={texto} maxLength={60} aria-label="Nombre del departamento" disabled={ocupado}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') guardar(); if (e.key === 'Escape') setEditando(false) }} onBlur={guardar} />
    </span>
  )
}

function Quitar({ n, total, nodos, ocupado, alQuitar, alCancelar }: {
  n: NodoDepartamento; total: number; nodos: NodoDepartamento[]; ocupado: boolean; alQuitar: (pasarA: string | null) => void; alCancelar: () => void
}) {
  const [pasarA, setPasarA] = useState('')
  const falta = total > 0 && !pasarA
  return (
    <div className="dp-quitar" role="group" aria-label={`Quitar ${n.nombre}`}>
      <p>
        {total > 0 ? <>En «{n.nombre}» {total === 1 ? 'hay 1 persona' : `hay ${total} personas`}. Di a qué departamento {total === 1 ? 'pasa' : 'pasan'}.</> : <>«{n.nombre}» está vacío.</>}
        {n.hijos > 0 && <> {n.hijos === 1 ? 'El departamento que cuelga de él sube' : `Los ${n.hijos} departamentos que cuelgan de él suben`} un nivel.</>}
        {' '}Se puede deshacer.
      </p>
      {total > 0 && (
        <label className="eq-campo">
          <span>Su gente pasa a</span>
          <select value={pasarA} onChange={(e) => setPasarA(e.target.value)}>
            <option value="">Elige un departamento</option>
            {nodos.map((x) => <option key={x.id} value={x.id}>{nombreConCamino(x)}</option>)}
          </select>
        </label>
      )}
      <div className="dp-quitar-pie">
        <button className="eq-boton" onClick={alCancelar}>Cancelar</button>
        <button className="eq-boton eq-boton-peligro" disabled={ocupado || falta} onClick={() => alQuitar(pasarA || null)}>Quitar departamento</button>
      </div>
    </div>
  )
}
