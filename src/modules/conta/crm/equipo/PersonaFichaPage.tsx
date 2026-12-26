// src/modules/conta/crm/equipo/PersonaFichaPage.tsx
//
// CRMORG3 · La ficha de una persona del organigrama, en /conta/crm/equipo/persona/:id (docs/conta/crm/organigrama_diseno.md
// §4 y §14; maqueta ?p=persona). Se abre desde el organigrama (árbol y lista). Arriba, su cara, sus áreas con su papel y
// si tiene usuario. Debajo, su carga (anillo y por área, con la capacidad que pone su jefe), sus tareas por semana frente a
// su ritmo, sus clientes, quién la cubre, sus próximas ausencias, su usuario y Bitrix24, y sus cambios.
// El administrador y el jefe del área cambian aquí la capacidad y el papel (conta_crm_persona_area_guardar); cada cambio
// se dice en pantalla y se puede deshacer (regla 8). Los nombres de los clientes solo los ven el administrador, ella misma
// y su jefe de área (la base los da o no).
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ChevronRight, ListFilter, Lock, Network, Pencil, RotateCw, Sun, Undo2, X } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import { guardarPersonaArea, leerFichaPersona, leerOrganigrama } from '@/modules/conta/crm/equipo/api'
import {
  NOMBRE_AREA, cargaDe, cargaTotal, clientesDe, diaMes, lesCaben, marcaDeSemana, mesCorto, nombreAusencia, num, papelEn, plural, sumarDias, tramoDe,
  type Area, type AreaDePersona, type Cambio, type FichaPersona, type Organigrama, type Papel, type PersonaOrg,
} from '@/modules/conta/crm/equipo/organigrama'
import { Av } from '@/modules/conta/crm/equipo/OrgPiezas'
import './organigrama.css'

const RUTA_ORG = 'crm/equipo?pestana=organigrama'
/** El alto, en píxeles, de la barra de la semana con más tareas. */
const ALTO = 104

export default function PersonaFichaPage() {
  const { id = '' } = useParams()
  const { accountId: cuenta } = useCuentaConta()
  const org = useQuery({ queryKey: ['crm', cuenta, 'organigrama'], enabled: !!cuenta, staleTime: 30_000, queryFn: () => leerOrganigrama(cuenta!) })
  const ficha = useQuery({ queryKey: ['crm', cuenta, 'organigrama-persona', id], enabled: !!cuenta && !!id, staleTime: 30_000, queryFn: () => leerFichaPersona(cuenta!, id) })
  const p = org.data?.personas.find((x) => x.id === id) ?? null

  let cuerpo
  if (org.isLoading || ficha.isLoading) cuerpo = <div className="orgp-cargando" aria-busy="true"><i className="org-hueso" style={{ height: 112 }} /><i className="org-hueso" style={{ height: 260 }} /></div>
  else if (org.isError || ficha.isError) {
    const e = org.error ?? ficha.error
    cuerpo = (
      <div className="org-error" role="alert"><AlertTriangle size={18} aria-hidden />
        <div><b>No se ha podido leer la ficha</b><span>{e instanceof Error ? e.message : 'La base no ha contestado.'}</span></div>
        <button type="button" className="org-btn" onClick={() => { org.refetch(); ficha.refetch() }}><RotateCw size={15} aria-hidden />Reintentar</button></div>
    )
  } else if (!p || !org.data || !ficha.data) {
    cuerpo = <div className="org-tarjeta org-vacio"><b>Esta persona no está en el organigrama</b><span>Puede que esté de baja o que no sea de este despacho.</span>
      <Link className="org-btn" to={rutaConta(RUTA_ORG)}>Volver al organigrama</Link></div>
  } else cuerpo = <Ficha cuenta={cuenta!} o={org.data} p={p} f={ficha.data} />

  return (
    <MarcoCrm actual="equipo">
      <div className="crm-cuerpo orgp">
        <nav className="orgp-miga" aria-label="Estás en">
          <Link to={rutaConta('crm/equipo')}>Personas del despacho</Link><ChevronRight size={13} aria-hidden />
          <Link to={rutaConta(RUTA_ORG)}>Organigrama</Link><ChevronRight size={13} aria-hidden />
          <span aria-current="page">{p?.nombre ?? 'Persona'}</span>
        </nav>
        {cuerpo}
      </div>
    </MarcoCrm>
  )
}

export function Ficha({ cuenta, o, p, f }: { cuenta: string; o: Organigrama; p: PersonaOrg; f: FichaPersona }) {
  const qc = useQueryClient()
  const [aviso, setAviso] = useState<{ texto: string; deshacer?: () => Promise<void> } | null>(null)
  const porId = new Map(o.personas.map((x) => [x.id, x]))
  const deUsuario = (u: string | null) => (u ? o.personas.find((x) => x.user_id === u) ?? null : null)
  // El área principal: la de más clientes como miembro (o la primera).
  const areas = [...p.areas].sort((a, b) => Number(a.papel === 'apoyo') - Number(b.papel === 'apoyo') || clientesDe(b) - clientesDe(a))
  const principal = areas[0]?.area ?? null
  const jefeDe = (area: Area | null) => {
    if (!area) return null
    const e = o.equipos.find((x) => x.area === area && x.responsable_id && x.responsable_id !== p.id)
    return e?.responsable_id ? porId.get(e.responsable_id) ?? null : null
  }
  const puedeCambiar = (area: Area) => o.puedo.admin || o.puedo.jefe_de.includes(area)
  const total = cargaTotal(p)
  const suplente = p.suplente_id ? porId.get(p.suplente_id) ?? null : null
  const siFalta = jefeDe(principal)
  const refrescar = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['crm', cuenta, 'organigrama'] }),
    qc.invalidateQueries({ queryKey: ['crm', cuenta, 'organigrama-persona', p.id] }),
  ])

  const guardar = async (a: AreaDePersona, datos: { papel: Papel; capacidad: number | null }) => {
    const r = await guardarPersonaArea(cuenta, p.id, a.area, datos)
    await refrescar()
    const n = NOMBRE_AREA[a.area]
    const antes = r.antes
    setAviso({
      texto: r.despues?.papel === 'apoyo' ? `${p.nombre} pasa a ser apoyo en ${n}: no recibe clientes, solo cubre.`
        : `Capacidad de ${p.nombre} en ${n}: ${r.despues?.capacidad != null ? `${num(r.despues.capacidad)} clientes` : 'sin poner'}${antes?.capacidad != null ? ` (antes ${num(antes.capacidad)})` : ''}.`,
      deshacer: async () => {
        if (antes) await guardarPersonaArea(cuenta, p.id, a.area, { papel: antes.papel, capacidad: antes.capacidad })
        else await guardarPersonaArea(cuenta, p.id, a.area, { quitar: true })
        await refrescar(); setAviso({ texto: `Deshecho: ${p.nombre} vuelve a como estaba en ${n}.` })
      },
    })
  }

  const r = 56, vuelta = 2 * Math.PI * r
  const tramoTotal = tramoDe(total.pct)
  const maxSemana = Math.max(1, ...f.semanas.map((s) => s.tareas), (f.ritmo ?? 0) * 1.25)
  const abiertas = f.semanas.reduce((s, x) => s + x.tareas, 0)
  const ausencia = f.ausencias[0] ?? null
  const cubre = ausencia ? deUsuario(ausencia.suplente) ?? suplente : null

  return (
    <>
      {aviso && (
        <div className="orgp-hecho" role="status">
          <span>{aviso.texto}</span>
          {aviso.deshacer && <button type="button" className="org-btn" onClick={() => aviso.deshacer?.()}><Undo2 size={14} aria-hidden />Deshacer</button>}
          <button type="button" className="org-btn org-btn-ico" aria-label="Cerrar aviso" onClick={() => setAviso(null)}><X size={14} /></button>
        </div>
      )}

      <div className="org-tarjeta">
        <div className="orgp-cab">
          <Av p={p} area={principal} tam="xl" />
          <div style={{ minWidth: 0 }}>
            <h1>{p.nombre ?? 'Sin nombre'}</h1>
            <div className="orgp-l2">
              <span className="orgp-apoyo">{p.cargo ?? 'Sin cargo'}</span>
              {areas.map((a) => {
                const papel = papelEn(o, p, a.area)
                return <span key={a.area} className={`org-chip-a org-a-${a.area}`}>{NOMBRE_AREA[a.area]} · {papel === 'jefe' ? 'jefe' : papel ?? 'sin función'}</span>
              })}
              {p.con_usuario
                ? <span className="org-us orgp-apoyo"><span className="org-punto org-punto-verde" />Con usuario{p.usuario_desde ? ` desde el ${diaMes(p.usuario_desde)}` : ''}</span>
                : <span className="org-us orgp-apoyo"><span className="org-punto" />Sin usuario · <Link to={rutaConta('crm/responsables-bitrix')}>Invitar</Link></span>}
            </div>
          </div>
          <div className="orgp-der">
            <Link className="org-btn" to={rutaConta('crm/equipo?pestana=horarios')}><Sun size={15} aria-hidden />Vacaciones…</Link>
            <Link className="org-btn" to={rutaConta(RUTA_ORG)}><Network size={15} aria-hidden />Organigrama</Link>
          </div>
        </div>
        {!p.con_usuario && (
          <div className="orgp-usr"><Lock size={15} aria-hidden />
            <span>Sin usuario: {plural(p.areas.reduce((s, a) => s + a.a_la_espera, 0), 'cliente aceptado sigue', 'clientes aceptados siguen')} a la espera
              {p.apartadas ? ` y ${plural(p.apartadas, 'tarea apartada espera', 'tareas apartadas esperan')} en la cola` : ''}. Pasan a su nombre en cuanto tenga usuario.</span></div>
        )}
      </div>

      <div className="orgp-rej">
        <div>
          <section className="org-tarjeta orgp-sec" aria-label="Carga">
            <div className="orgp-cs"><h2>Carga</h2><span className="orgp-der-t">clientes del área ÷ capacidad · la capacidad la pone su jefe</span></div>
            <div className="orgp-gran">
              <div className={`orgp-anillo${tramoTotal === 'llena' ? ' orgp-llena' : tramoTotal === 'pasada' ? ' orgp-pasada' : ''} org-a-${principal ?? 'general'}`}>
                <svg viewBox="0 0 132 132" aria-hidden><circle cx="66" cy="66" r={r} className="orgp-anillo-f" strokeWidth="12" fill="none" />
                  <circle cx="66" cy="66" r={r} className="orgp-anillo-v" strokeWidth="12" fill="none" strokeLinecap="round"
                    strokeDasharray={`${(vuelta * Math.min(100, total.pct ?? 0)) / 100} ${vuelta}`} /></svg>
                <div className="orgp-anillo-c"><div><b>{total.pct != null ? `${total.pct} %` : '—'}</b><span>{total.capacidad ? `${num(total.clientes)} de ${num(total.capacidad)}` : 'sin capacidad'}</span></div></div>
              </div>
              <div className="orgp-por-area">
                {areas.length === 0 && <p className="org-tenue">No está en ningún área: no recibe clientes en el reparto.</p>}
                {areas.map((a) => <FilaArea key={a.area} a={a} puede={puedeCambiar(a.area)} alGuardar={(d) => guardar(a, d)} />)}
                {areas.length > 0 && <p className="orgp-nota">{fraseCarga(areas)}</p>}
              </div>
            </div>
          </section>

          <section className="org-tarjeta orgp-sec" aria-label="Tareas por semana">
            <div className="orgp-cs"><h2>Tareas de las próximas 8 semanas</h2><span className="org-cuenta">{num(abiertas)}</span>
              <span className="orgp-der-t">abiertas, por la semana en que vencen{f.despues > 0 ? ` · y ${plural(f.despues, 'vence', 'vencen')} más tarde` : ''} · no cuentan en la carga</span></div>
            {!p.user_id ? <p className="org-tenue">Sin usuario no lleva tareas: las suyas esperan apartadas en la cola de su área.</p> : <>
              <div className="orgp-semanas">
                {f.ritmo ? <div className="orgp-ritmo" style={{ bottom: 23 + Math.round((f.ritmo / maxSemana) * ALTO) }} /> : null}
                {f.semanas.map((s, i) => {
                  const m = marcaDeSemana(f, i)
                  return (
                    <div key={s.lunes} className={`orgp-s${m ? ` orgp-s-${m}` : ''}`} title={`Semana del ${diaMes(s.lunes)}: ${s.tareas} ${s.tareas === 1 ? 'tarea' : 'tareas'}`}>
                      <span className="orgp-s-n">{s.tareas || ''}</span>
                      <i style={{ height: Math.max(4, Math.round((s.tareas / maxSemana) * ALTO)) }} /><small>{diaMes(s.lunes)}</small>
                    </div>
                  )
                })}
              </div>
              <div className="org-leyenda orgp-ley">
                <span><span className="orgp-ritmo-l" />{f.ritmo ? `Su ritmo: ${String(f.ritmo).replace('.', ',')} tareas/semana (media de 8 semanas)` : 'Sin tareas cerradas en las 8 semanas de antes: aún sin ritmo'}</span>
                {f.semanas.some((_, i) => marcaDeSemana(f, i) === 'fuera') && <span><span className="org-barra-l orgp-raya" />Fuera{cubre ? `: las cubre ${cubre.nombre}` : ''}</span>}
                {f.semanas.some((_, i) => marcaDeSemana(f, i) === 'alta') && <span><span className="org-barra-l org-barra-llena" />Más de 1,5 veces su ritmo</span>}
              </div>
            </>}
          </section>

          <section className="org-tarjeta orgp-sec" aria-label="Sus clientes">
            <div className="orgp-cs"><h2>Sus clientes</h2><span className="org-cuenta">{num(p.areas.filter((a) => a.papel !== 'apoyo').reduce((s, a) => s + clientesDe(a), 0))}</span>
              <span className="orgp-der-t"><Link to={rutaConta('crm/clientes')}>Ver la lista de clientes</Link></span></div>
            {!f.ve_nombres ? <p className="org-tenue">Los nombres de sus clientes los ven el administrador, ella misma y su jefe de área.</p>
              : f.clientes.length === 0 ? <p className="org-tenue">Aún no lleva ningún cliente.</p>
              : <div className="orgp-lista-c">{f.clientes.map((c) => (
                  <Link key={`${c.party_id}-${c.area}`} className="orgp-f" to={rutaConta(`crm/clientes/${c.party_id}`)}>
                    <b>{c.nombre}</b>
                    <span className={`org-chip-a org-a-${c.area}`}>{NOMBRE_AREA[c.area]}</span>
                    <span className="org-tenue org-numero" title="Sus tareas abiertas de este cliente">{c.a_la_espera ? 'a la espera' : c.tareas ? plural(c.tareas, 'tarea suya', 'tareas suyas') : '—'}</span>
                  </Link>))}</div>}
          </section>
        </div>

        <div>
          <section className="org-tarjeta orgp-sec" aria-label="Quién la cubre">
            <div className="orgp-cs"><h2>Quién la cubre</h2></div>
            <div className="orgp-kv">
              <div className="orgp-f"><span className="orgp-k">Suplente fijo</span>{suplente ? <><Av p={suplente} area={principal} tam="m" /><span>{suplente.nombre}</span></> : <span className="org-tenue">Sin suplente fijo</span>}</div>
              <div className="orgp-f"><span className="orgp-k">{suplente ? 'Si falta' : 'Si nadie'}</span>{siFalta ? <><Av p={siFalta} area={principal} tam="m" /><span>{siFalta.nombre} <span className="org-tenue">· jefe de {NOMBRE_AREA[principal!]}</span></span></> : <span className="org-tenue">Dirección</span>}</div>
              {principal && <div className="orgp-f"><span className="orgp-k">Si nadie</span><span className="orgp-cola"><ListFilter size={13} aria-hidden />Cola de {NOMBRE_AREA[principal]}</span></div>}
            </div>
          </section>

          <section className="org-tarjeta orgp-sec" aria-label="Próximas ausencias">
            <div className="orgp-cs"><h2>Próximas ausencias</h2>{p.user_id && <span className="orgp-der-t"><Link to={rutaConta('crm/equipo?pestana=horarios')}>Añadir</Link></span>}</div>
            {!p.user_id ? <p className="org-tenue">Las ausencias van con el usuario: sin usuario no se apuntan.</p>
              : f.ausencias.length === 0 ? <p className="org-tenue">Ninguna apuntada.</p>
              : <div className="orgp-aus-l">{f.ausencias.map((a) => {
                  const s = deUsuario(a.suplente)
                  return (
                    <div key={a.id} className="orgp-aus">
                      <div className="orgp-fecha"><b>{Number(a.desde.slice(8, 10))}</b><span>{mesCorto(a.desde)}</span></div>
                      <div style={{ minWidth: 0 }}><b>{nombreAusencia(a.tipo)} · hasta el {diaMes(a.hasta)}</b>
                        <div className="orgp-apoyo orgp-peq">Vuelve el {diaMes(sumarDias(a.hasta, 1))}.{s ? ` La cubre ${s.nombre}.` : ''}{a.nota ? ` ${a.nota}` : ''}</div></div>
                    </div>
                  )
                })}</div>}
          </section>

          <section className="org-tarjeta orgp-sec" aria-label="Usuario y Bitrix24">
            <div className="orgp-cs"><h2>Usuario y Bitrix24</h2></div>
            <div className="orgp-kv">
              <div className="orgp-f"><span className="orgp-k">Sumied</span>{p.con_usuario
                ? <span className="org-us"><span className="org-punto org-punto-verde" />Con usuario{p.usuario_desde ? ` desde el ${diaMes(p.usuario_desde)}` : ''}</span>
                : <span className="org-us"><span className="org-punto" />Sin usuario</span>}</div>
              <div className="orgp-f"><span className="orgp-k">Bitrix24</span><span className="orgp-apoyo">{p.bitrix_id ? `Persona n.º ${p.bitrix_id}` : 'No viene de Bitrix24'}</span></div>
            </div>
          </section>

          <section className="org-tarjeta orgp-sec" aria-label="Cambios">
            <div className="orgp-cs"><h2>Cambios</h2></div>
            <div className="orgp-hist">{f.cambios.map((c, i) => <div key={i} className="orgp-f"><i /><span>{fraseCambio(c, p)}</span></div>)}</div>
          </section>
        </div>
      </div>
    </>
  )
}

function FilaArea({ a, puede, alGuardar }: { a: AreaDePersona; puede: boolean; alGuardar: (d: { papel: Papel; capacidad: number | null }) => Promise<void> }) {
  const [editando, setEditando] = useState(false)
  const [papel, setPapel] = useState<Papel>(a.papel ?? 'miembro')
  const [cap, setCap] = useState(a.capacidad != null ? String(a.capacidad) : '')
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const pct = cargaDe(a)
  const t = tramoDe(pct)
  const sugerida = clientesDe(a) > 0 ? Math.ceil((clientesDe(a) * 1.15) / 10) * 10 : null
  const enviar = async () => {
    setOcupado(true); setFallo(null)
    try { await alGuardar({ papel, capacidad: papel === 'apoyo' ? null : cap.trim() ? Number(cap) : null }); setEditando(false) }
    catch (e) { setFallo(e instanceof Error ? e.message : 'No se ha podido guardar.') } finally { setOcupado(false) }
  }
  return (
    <div className={`org-a-${a.area}`}>
      <div className="orgp-fa">
        <span className="org-chip-a">{NOMBRE_AREA[a.area]}</span>
        <span className={`org-carga orgp-carga${t && t !== 'cabe' ? ` org-carga-${t}` : ''}`}><span className="org-b"><i style={{ width: `${Math.min(100, pct ?? 0)}%` }} /></span></span>
        <span className="orgp-x">{a.papel === 'apoyo' ? `apoyo · ${num(clientesDe(a))}` : a.capacidad ? <><b>{num(clientesDe(a))}</b> / {num(a.capacidad)}</> : <><b>{num(clientesDe(a))}</b> · sin capacidad</>}</span>
        {puede && !editando && <button type="button" className="org-btn org-btn-ico orgp-lapiz" aria-label={`Cambiar función y capacidad en ${NOMBRE_AREA[a.area]}`} onClick={() => setEditando(true)}><Pencil size={13} /></button>}
      </div>
      {editando && (
        <div className="orgp-editar">
          <select aria-label="Función" value={papel} onChange={(e) => setPapel(e.target.value === 'apoyo' ? 'apoyo' : 'miembro')}>
            <option value="miembro">Miembro</option><option value="apoyo">Apoyo (solo cubre)</option></select>
          {papel === 'miembro' && <input aria-label="Capacidad" inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value.replace(/\D/g, '').slice(0, 5))} placeholder="clientes" />}
          {papel === 'miembro' && sugerida && <button type="button" className="orgp-sug" onClick={() => setCap(String(sugerida))}>sugerida {num(sugerida)}</button>}
          <button type="button" className="org-btn org-btn-pri" disabled={ocupado} onClick={enviar}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
          <button type="button" className="org-btn" onClick={() => { setEditando(false); setFallo(null) }}>Cancelar</button>
          {fallo && <div className="org-fallo" role="alert">{fallo}</div>}
        </div>
      )}
    </div>
  )
}

function fraseCarga(areas: AreaDePersona[]): string {
  const partes: string[] = []
  for (const a of areas) {
    const caben = lesCaben(a)
    const n = NOMBRE_AREA[a.area]
    if (a.papel === 'apoyo') partes.push(`En ${n} es apoyo: no recibe clientes, solo cubre ausencias.`)
    else if (caben == null) partes.push(`En ${n} aún no tiene capacidad: la pone su jefe.`)
    else if (caben === 0) partes.push(clientesDe(a) > (a.capacidad ?? 0) ? `En ${n} está pasada: lleva ${num(clientesDe(a) - (a.capacidad ?? 0))} más de su capacidad.` : `En ${n} está llena: el reparto ya no le da más.`)
    else partes.push(`Le ${caben === 1 ? 'cabe 1 cliente más' : `caben ${num(caben)} clientes más`} de ${n} antes de llegar al 100 %.`)
  }
  return partes.join(' ')
}

function fraseCambio(c: Cambio, p: PersonaOrg): string {
  const cuando = diaMes(c.cuando.slice(0, 10))
  switch (c.que) {
    case 'alta': return `${c.bitrix ? 'Copiada de Bitrix24' : 'Dada de alta en el equipo'}. · ${cuando}`
    case 'usuario': return `Recibió su usuario de Sumied. · ${cuando}`
    case 'aceptadas': return `${c.por ?? 'Alguien'} aceptó ${plural(c.clientes ?? 0, 'cliente', 'clientes')} de ${c.area ? NOMBRE_AREA[c.area] : 'un área'} para ${p.nombre ?? 'ella'}${p.con_usuario ? '' : ', a la espera de su usuario'}. · ${cuando}`
    case 'area': return `${c.por ?? 'Alguien'} la puso en ${c.area ? NOMBRE_AREA[c.area] : 'un área'} como ${c.papel ?? 'miembro'}${c.capacidad ? `, con capacidad para ${num(c.capacidad)}` : ''}. · ${cuando}`
  }
}
