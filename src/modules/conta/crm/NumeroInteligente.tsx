// src/modules/conta/crm/NumeroInteligente.tsx
//
// CW8 · El número inteligente de WhatsApp, en los ajustes de la bandeja (debajo de «WhatsApp del despacho»):
//   · Encender el reparto, firmar con el nombre de quien escribe, horario y mensaje de fuera de horario, menú inicial.
//   · Colas con sus personas (escribir o solo leer), forma de reparto y encargado.
//   · Reglas de entrada en orden (subir y bajar), cada una dicha en una frase.
//   · Avisos de lo que nadie contesta.
// Lo cambia un administrador del CRM; los demás lo ven. Se guarda todo de una vez y la pantalla dice lo guardado.
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import * as canal from '@/modules/conta/crm/canal'
import { DIAS, TIPOS_REGLA, desdeServidor, enPalabras, mover, palabrasDeTexto, problemas, type EdicionWa } from '@/modules/conta/crm/inteligenteModelo'

type Hacer = (f: () => Promise<string | void>) => Promise<boolean>
const caja = { background: 'var(--s-superficie)', border: '1px solid var(--s-borde-decorativo)', borderRadius: 'var(--s-radio-bloque)', padding: 'var(--s-4)', display: 'grid', gap: 'var(--s-3)' } as const
const gris = { fontSize: 'var(--s-t-s)', color: 'var(--s-apoyo)' } as const
const fila = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } as const
const sub = { border: '1px solid var(--s-borde-decorativo)', borderRadius: 'var(--s-radio-bloque)', padding: 'var(--s-3)', display: 'grid', gap: 'var(--s-2)' } as const

let nueva = 0

export default function NumeroInteligente({ cuenta, hacer, ocupado }: { cuenta: string; hacer: Hacer; ocupado: boolean }) {
  const q = useQuery({ queryKey: ['crm', cuenta, 'canal', 'wa-inteligente'], queryFn: () => canal.inteligenteWa(cuenta) })
  if (q.isPending) return <div style={caja}><span style={gris}>Mirando el número inteligente…</span></div>
  if (q.isError) return <div style={caja}><span style={gris}>{(q.error as Error).message}</span></div>
  // La edición empieza de nuevo solo cuando cambia lo guardado (no con cada relectura).
  return <Editor key={JSON.stringify(q.data)} cuenta={cuenta} datos={q.data} hacer={hacer} ocupado={ocupado} />
}

function Editor({ cuenta, datos, hacer, ocupado }: { cuenta: string; datos: canal.InteligenteWa; hacer: Hacer; ocupado: boolean }) {
  const qc = useQueryClient()
  const [e, setE] = useState<EdicionWa>(() => desdeServidor(datos))
  const fallos = useMemo(() => problemas(e), [e])
  const q = { data: datos }
  const puede = q.data.puede_cambiar
  const personas = q.data.personas
  const nombreDe = (id: string | null) => personas.find((p) => p.user_id === id)?.nombre ?? ''
  const cambiar = (f: (x: EdicionWa) => EdicionWa) => setE((x) => f(x))
  const aj = e.ajuste

  const guardar = () => void hacer(async () => {
    if (fallos.length) throw new Error(fallos[0])
    const t = await canal.guardarInteligenteWa(cuenta, { ...e.ajuste, colas: e.colas, reglas: e.reglas })
    await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'canal', 'wa-inteligente'] })
    await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'canal', 'wa-reparto'] })
    return t
  })

  return (
    <div style={caja}>
      <strong>Número inteligente</strong>
      <span style={gris}>
        Un solo WhatsApp para todo el despacho: escribe quien tenga permiso, el cliente ve quién le contesta, y lo que entra
        se reparte solo según tus reglas. Ejemplo: lo que dice «renta» va a la cola de Rentas, y dentro de la cola, por turnos.
      </span>
      {!puede && <span style={gris}>Solo un administrador del CRM puede cambiar esto.</span>}
      <fieldset disabled={!puede || ocupado} style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 'var(--s-3)' }}>
        <label style={fila}>
          <input type="checkbox" checked={aj.encendido} onChange={(x) => cambiar((v) => ({ ...v, ajuste: { ...v.ajuste, encendido: x.target.checked } }))} />
          <span><b>Repartir solo lo que entra</b> <span style={gris}>(apagado: todo llega sin responsable, como hasta ahora)</span></span>
        </label>
        <label style={fila}>
          <input type="checkbox" checked={aj.firma} onChange={(x) => cambiar((v) => ({ ...v, ajuste: { ...v.ajuste, firma: x.target.checked } }))} />
          <span>Firmar con el nombre de quien escribe <span style={gris}>(el cliente recibe «*Ana*: Hola…»)</span></span>
        </label>

        <div style={sub}>
          <b>Horario del despacho</b>
          <div style={fila}>
            {DIAS.map((d, i) => (
              <label key={d} style={{ ...fila, gap: 2 }}>
                <input type="checkbox" checked={aj.horario.dias.includes(i + 1)} onChange={(x) => cambiar((v) => ({
                  ...v, ajuste: { ...v.ajuste, horario: { ...v.ajuste.horario, dias: x.target.checked ? [...v.ajuste.horario.dias, i + 1].sort() : v.ajuste.horario.dias.filter((n) => n !== i + 1) } },
                }))} />{d}
              </label>
            ))}
            <span>de</span>
            <input type="time" aria-label="Abre a las" value={aj.horario.desde} onChange={(x) => cambiar((v) => ({ ...v, ajuste: { ...v.ajuste, horario: { ...v.ajuste.horario, desde: x.target.value } } }))} />
            <span>a</span>
            <input type="time" aria-label="Cierra a las" value={aj.horario.hasta} onChange={(x) => cambiar((v) => ({ ...v, ajuste: { ...v.ajuste, horario: { ...v.ajuste.horario, hasta: x.target.value } } }))} />
          </div>
          <label style={{ display: 'grid', gap: 4 }}>
            <span style={gris}>Mensaje fuera de horario (se manda con la regla «Fuera de horario», una vez cada 12 h)</span>
            <textarea rows={2} value={aj.fuera_horario_texto ?? ''} placeholder="Gracias por escribirnos. Te contestamos mañana a primera hora."
              onChange={(x) => cambiar((v) => ({ ...v, ajuste: { ...v.ajuste, fuera_horario_texto: x.target.value || null } }))} />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            <span style={gris}>Menú inicial (opcional): se manda al primer mensaje de alguien que no encaja en ninguna regla. Su respuesta («1», «2»…) la recoge una regla «Si el mensaje dice» con ese número.</span>
            <textarea rows={2} value={aj.menu_texto ?? ''} placeholder="Hola, ¿en qué te ayudamos? Responde 1 Renta, 2 Laboral, 3 Contabilidad, 4 Otros"
              onChange={(x) => cambiar((v) => ({ ...v, ajuste: { ...v.ajuste, menu_texto: x.target.value || null } }))} />
          </label>
        </div>

        <div style={sub}>
          <b>Colas</b>
          {e.colas.length === 0 && <span style={gris}>Aún no hay colas. Un despacho pequeño puede tener una sola con todos.</span>}
          {e.colas.map((c, i) => (
            <div key={c.clave ?? c.id} style={{ ...sub, background: 'var(--s-fondo)' }}>
              <div style={fila}>
                <input aria-label="Nombre de la cola" value={c.nombre} placeholder="Rentas" style={{ flex: 1, minWidth: 120 }}
                  onChange={(x) => cambiar((v) => ({ ...v, colas: v.colas.map((y, j) => (j === i ? { ...y, nombre: x.target.value } : y)) }))} />
                <select aria-label="Reparto" value={c.reparto} onChange={(x) => cambiar((v) => ({ ...v, colas: v.colas.map((y, j) => (j === i ? { ...y, reparto: x.target.value as 'turnos' | 'menos_carga' } : y)) }))}>
                  <option value="turnos">Por turnos</option>
                  <option value="menos_carga">A quien tenga menos abiertas</option>
                </select>
                <select aria-label="Encargado" value={c.encargado ?? ''} onChange={(x) => cambiar((v) => ({ ...v, colas: v.colas.map((y, j) => (j === i ? { ...y, encargado: x.target.value || null } : y)) }))}>
                  <option value="">Sin encargado</option>
                  {personas.map((p) => <option key={p.user_id} value={p.user_id}>Encargado: {p.nombre}</option>)}
                </select>
                <button className="bdj-boton fantasma" aria-label={`Quitar la cola ${c.nombre}`} onClick={() => cambiar((v) => ({
                  ...v, colas: v.colas.filter((_, j) => j !== i), reglas: v.reglas.map((r) => (r.cola === (c.clave ?? c.id) ? { ...r, cola: null } : r)),
                }))}><Trash2 size={14} />Quitar</button>
              </div>
              <div style={fila}>
                {personas.map((p) => {
                  const enCola = c.personas.find((x) => x.user_id === p.user_id)
                  return (
                    <select key={p.user_id} aria-label={`${p.nombre} en ${c.nombre}`} value={enCola?.puede ?? ''}
                      style={{ fontWeight: enCola ? 600 : 400 }}
                      onChange={(x) => cambiar((v) => ({
                        ...v, colas: v.colas.map((y, j) => (j !== i ? y : {
                          ...y, personas: x.target.value
                            ? [...y.personas.filter((z) => z.user_id !== p.user_id), { user_id: p.user_id, puede: x.target.value as 'escribir' | 'leer' }]
                            : y.personas.filter((z) => z.user_id !== p.user_id),
                        })),
                      }))}>
                      <option value="">{p.nombre}: fuera</option>
                      <option value="escribir">{p.nombre}: escribe</option>
                      <option value="leer">{p.nombre}: solo lee</option>
                    </select>
                  )
                })}
              </div>
            </div>
          ))}
          <div>
            <button className="bdj-boton" onClick={() => cambiar((v) => ({ ...v, colas: [...v.colas, { clave: `nueva-${++nueva}`, nombre: '', reparto: 'turnos', encargado: null, personas: [] }] }))}>
              <Plus size={14} />Añadir cola
            </button>
          </div>
        </div>

        <div style={sub}>
          <b>Reglas de entrada</b>
          <span style={gris}>Se miran de arriba abajo cuando escribe alguien que aún no tiene responsable; manda la primera que encaja.</span>
          {e.reglas.map((r, i) => (
            <div key={i} style={{ ...sub, background: 'var(--s-fondo)' }}>
              <div style={fila}>
                <b>{i + 1}.</b>
                <select aria-label={`Tipo de la regla ${i + 1}`} value={r.tipo} onChange={(x) => cambiar((v) => ({ ...v, reglas: v.reglas.map((y, j) => (j === i ? { ...y, tipo: x.target.value as canal.TipoReglaWa } : y)) }))}>
                  {TIPOS_REGLA.map((t) => <option key={t.tipo} value={t.tipo}>{t.nombre}</option>)}
                </select>
                {r.tipo === 'palabras' && (
                  <input aria-label={`Palabras de la regla ${i + 1}`} defaultValue={r.palabras.join(', ')} placeholder="renta, declaración" style={{ flex: 1, minWidth: 140 }}
                    onBlur={(x) => cambiar((v) => ({ ...v, reglas: v.reglas.map((y, j) => (j === i ? { ...y, palabras: palabrasDeTexto(x.target.value) } : y)) }))} />
                )}
                {r.tipo !== 'cliente_conocido' && (
                  <select aria-label={`Cola de la regla ${i + 1}`} value={r.cola ?? ''} onChange={(x) => cambiar((v) => ({ ...v, reglas: v.reglas.map((y, j) => (j === i ? { ...y, cola: x.target.value || null } : y)) }))}>
                    <option value="">{r.tipo === 'fuera_horario' ? 'Sin cola (sigue con las demás)' : 'Elige cola'}</option>
                    {e.colas.map((c) => <option key={c.clave ?? c.id} value={c.clave ?? c.id}>{c.nombre || 'Cola sin nombre'}</option>)}
                  </select>
                )}
                <button className="bdj-boton fantasma" aria-label={`Subir la regla ${i + 1}`} onClick={() => cambiar((v) => ({ ...v, reglas: mover(v.reglas, i, -1) }))}><ArrowUp size={14} /></button>
                <button className="bdj-boton fantasma" aria-label={`Bajar la regla ${i + 1}`} onClick={() => cambiar((v) => ({ ...v, reglas: mover(v.reglas, i, 1) }))}><ArrowDown size={14} /></button>
                <button className="bdj-boton fantasma" aria-label={`Quitar la regla ${i + 1}`} onClick={() => cambiar((v) => ({ ...v, reglas: v.reglas.filter((_, j) => j !== i) }))}><Trash2 size={14} /></button>
              </div>
              <span style={gris}>{enPalabras(r, e.colas)}</span>
            </div>
          ))}
          <div>
            <button className="bdj-boton" onClick={() => cambiar((v) => ({ ...v, reglas: [...v.reglas, { tipo: v.reglas.length === 0 ? 'cliente_conocido' : 'palabras', palabras: [], cola: null }] }))}>
              <Plus size={14} />Añadir regla
            </button>
          </div>
        </div>

        <div style={sub}>
          <b>Avisos de lo que nadie contesta</b>
          <div style={fila}>
            <span>Avisar a quien la lleva a los</span>
            <input type="number" min={5} max={1440} style={{ width: 70 }} aria-label="Minutos para avisar a la persona" value={aj.aviso_persona_min ?? ''}
              onChange={(x) => cambiar((v) => ({ ...v, ajuste: { ...v.ajuste, aviso_persona_min: x.target.value ? Number(x.target.value) : null } }))} />
            <span>min, y al encargado de la cola a los</span>
            <input type="number" min={5} max={2880} style={{ width: 70 }} aria-label="Minutos para avisar al encargado" value={aj.aviso_encargado_min ?? ''}
              onChange={(x) => cambiar((v) => ({ ...v, ajuste: { ...v.ajuste, aviso_encargado_min: x.target.value ? Number(x.target.value) : null } }))} />
            <span>min (solo en horario; vacío: sin aviso).</span>
          </div>
        </div>

        {fallos.length > 0 && <div className="bdj-aviso" data-tono="duda">{fallos.map((f) => <div key={f}>{f}</div>)}</div>}
        <div style={fila}>
          <button className="bdj-boton principal" onClick={guardar} disabled={fallos.length > 0}>Guardar el número inteligente</button>
          {e.colas.length > 0 && <span style={gris}>Encargados: {e.colas.filter((c) => c.encargado).map((c) => `${c.nombre} → ${nombreDe(c.encargado)}`).join(', ') || 'ninguno'}</span>}
        </div>
      </fieldset>
    </div>
  )
}
