// src/modules/conta/crm/clientes/ficha/QuienLoLleva.tsx
//
// FD10 · «Quién lo lleva» (definición §4.16 y F3): un responsable por área (general, fiscal, contable, laboral y renta),
// con cara. Quien puede cambiar la ficha elige a otra persona del equipo; confirma con contenido (regla 8: «Laboral:
// ahora lo lleva Luis Ejemplo (antes Ana Prueba).») y deja deshacer. Las propuestas de Bitrix24 se aceptan o descartan;
// nunca mandan solas y en Bitrix24 no se escribe nunca. El administrador revisa además el mapa de campos de Bitrix24 →
// áreas y rehace las propuestas. Lo que pinta lo decide la base (conta_crm_cliente_responsables), con la misma regla que
// usarán las tareas automáticas: el del área, si no el general, si no el de sus fichas del CRM.
// CAR2 · Y junto al área, la cartera en la que está (con su enlace a Equipo › Carteras).
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { leerCarterasDeCliente } from '@/modules/conta/crm/equipo/api'
import { Check, ChevronDown, RefreshCw, Search, Settings2, X } from 'lucide-react'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { buscar, type PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import {
  aceptarPropuestaResponsable, descartarPropuestaResponsable, guardarCampoMapaArea, leerMapaAreas, leerNombresBitrix,
  leerResponsables, ponerResponsable, rehacerPropuestasResponsables,
} from '@/modules/conta/crm/clientes/ficha/api'
import {
  AREAS, fraseCambio, frasePropuesta, fraseRehacer, nombreArea, textoFuente,
  type AreaResponsable, type CambioResponsable, type FilaResponsable,
} from '@/modules/conta/crm/clientes/ficha/modeloResponsables'
import { claveResponsables, useResponsables } from '@/modules/conta/crm/clientes/ficha/useResponsables'
import '@/modules/conta/crm/clientes/ficha/responsables.css'

type Aviso = { ok: boolean; texto: string; deshacer?: () => Promise<void> }

export function QuienLoLleva({ cuenta, partyId }: { cuenta: string; partyId: string }) {
  const qc = useQueryClient()
  const q = useResponsables(cuenta, partyId)
  const { equipo, persona } = useEquipo(cuenta)
  const [editar, setEditar] = useState(false)
  const [abierta, setAbierta] = useState<AreaResponsable | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [mapa, setMapa] = useState(false)
  // CAR2 · En qué cartera está en cada área (si no se puede leer, la ficha sigue sin ese dato).
  const carterasQ = useQuery({ queryKey: ['crm', cuenta, 'carteras', 'de', partyId], staleTime: 60_000, retry: false, queryFn: () => leerCarterasDeCliente(cuenta, partyId) })
  const filas = q.data ?? []
  const puede = filas.some((f) => f.puede_cambiar)
  const puedeMapa = filas.some((f) => f.puede_mapa)
  const idsBitrix = filas.filter((f) => f.propuesta_bitrix && !f.propuesta_user_id).map((f) => f.propuesta_bitrix!)
  const nombresQ = useQuery({ queryKey: ['crm', cuenta, 'bitrix-nombres', idsBitrix.join(',')], enabled: idsBitrix.length > 0, staleTime: 300_000, retry: false,
    queryFn: () => leerNombresBitrix(cuenta, idsBitrix) })

  const nombre = (id: string | null | undefined) => (id ? persona(id)?.nombre ?? 'Persona sin nombre' : null)
  // CAR2 · Y las carteras: un cambio a mano aquí cambia sus «con otra persona».
  const recargar = () => Promise.all([
    qc.invalidateQueries({ queryKey: claveResponsables(cuenta, partyId) }),
    qc.invalidateQueries({ queryKey: ['crm', cuenta, 'carteras'] }),
  ])
  const fallo = (e: unknown) => setAviso({ ok: false, texto: `No se ha guardado: ${(e as Error).message}` })

  // Tras un cambio, la frase dice quién lo lleva AHORA (si se quitó el del área, el general).
  const confirmar = async (c: CambioResponsable, deshacerA: string | null) => {
    const nuevas = await leerResponsables(cuenta, partyId)
    void qc.invalidateQueries({ queryKey: ['crm', cuenta, 'carteras'] })
    qc.setQueryData(claveResponsables(cuenta, partyId), nuevas)
    const ahora = nuevas.find((f) => f.area === c.area)?.lleva_user_id ?? null
    if (c.igual) { setAviso({ ok: true, texto: `${nombreArea(c.area)}: ya lo llevaba ${nombre(c.despues) ?? 'nadie'}.` }); return }
    setAviso({
      ok: true, texto: fraseCambio(c.area, nombre(c.antes), nombre(c.despues), nombre(ahora)),
      deshacer: async () => {
        const v = await ponerResponsable(cuenta, partyId, c.area, deshacerA)
        await recargar()
        setAviso({ ok: true, texto: `Deshecho. ${fraseCambio(c.area, nombre(v.antes), nombre(v.despues))}` })
      },
    })
  }
  const poner = async (area: AreaResponsable, userId: string | null) => {
    setAbierta(null); setOcupado(area); setAviso(null)
    try {
      const antes = filas.find((f) => f.area === area)?.user_id ?? null
      await confirmar(await ponerResponsable(cuenta, partyId, area, userId), antes)
    } catch (e) { fallo(e) } finally { setOcupado(null) }
  }
  const aceptar = async (f: FilaResponsable) => {
    setOcupado(f.area); setAviso(null)
    try { await confirmar(await aceptarPropuestaResponsable(cuenta, partyId, f.area), f.user_id) } catch (e) { fallo(e) } finally { setOcupado(null) }
  }
  const descartar = async (f: FilaResponsable) => {
    setOcupado(f.area); setAviso(null)
    try {
      await descartarPropuestaResponsable(cuenta, partyId, f.area)
      await recargar()
      setAviso({ ok: true, texto: `${nombreArea(f.area)}: descartada la propuesta de Bitrix24. No se volverá a proponer.` })
    } catch (e) { fallo(e) } finally { setOcupado(null) }
  }
  const deshacer = async () => { const f = aviso?.deshacer; if (!f) return; try { await f() } catch (e) { fallo(e) } }

  return (
    <section id="fc-responsables" tabIndex={-1} className="crm-tarjeta fc-panel rp" aria-label="Quién lo lleva">
      <header className="fc-panel-cab"><b>Quién lo lleva</b>
        {puede && filas.length > 0 && (
          <button className="cl-enlace fc-der" onClick={() => { setEditar(!editar); setAbierta(null) }} aria-pressed={editar}>{editar ? 'Hecho' : 'Cambiar'}</button>
        )}</header>
      {q.isLoading && <div className="rp-esqueleto" aria-hidden><span /><span /><span /></div>}
      {q.isError && <p className="eq-error" role="alert">No se ha podido leer quién lo lleva: {(q.error as Error).message}</p>}
      {!q.isLoading && !q.isError && (
        <ul className="rp-lista">
          {filas.map((f) => {
            const quien = f.lleva_user_id ? persona(f.lleva_user_id) : null
            const heredado = f.lleva_fuente !== 'area'
            const fuente = textoFuente(f.lleva_fuente, f.origen)
            const propNombre = f.propuesta_user_id ? nombre(f.propuesta_user_id) : (f.propuesta_bitrix ? nombresQ.data?.get(f.propuesta_bitrix) ?? `la persona ${f.propuesta_bitrix} de Bitrix24` : null)
            return (
              <li key={f.area} className={`rp-fila${heredado ? ' rp-heredado' : ''}`} data-area={f.area}>
                <span className="rp-area" title={AREAS.find((a) => a.clave === f.area)?.ayuda}>{nombreArea(f.area)}</span>
                <div className="rp-quien">
                  {f.lleva_user_id
                    ? <span className="rp-persona"><Cara persona={quien} nombre={quien?.nombre ?? 'Persona sin nombre'} tam={22} /><span className="rp-nombre">{quien?.nombre ?? 'Persona sin nombre'}</span></span>
                    : (puede
                        ? <button className="rp-asignar" disabled={ocupado === f.area} onClick={() => { setEditar(true); setAbierta(f.area) }}>＋ Asignar</button>
                        : <span className="rp-vacio">Sin responsable</span>)}
                  {fuente && <span className="rp-fuente">{fuente}</span>}
                  {carterasQ.data?.filter((c) => c.area === f.area).map((c) => (
                    <Link key={c.id} className="cl-enlace rp-fuente" to={`${rutaConta('crm/equipo')}?pestana=carteras&cartera=${c.id}`}>Cartera {c.nombre}</Link>
                  ))}
                  {f.aviso && f.lleva_fuente !== 'area' && f.area === 'general' && <span className="rp-aviso">{f.aviso}</span>}
                  {propNombre && (
                    <div className="rp-propuesta">
                      <RefreshCw size={12} aria-hidden className="rp-propuesta-icono" />
                      <span className="rp-propuesta-texto">{frasePropuesta(propNombre, !!f.propuesta_user_id)}</span>
                      {puede && (
                        <span className="rp-propuesta-botones">
                          {f.propuesta_user_id && <button className="eq-boton eq-boton-chico" disabled={ocupado === f.area} onClick={() => void aceptar(f)}><Check size={12} aria-hidden />Aceptar</button>}
                          <button className="eq-boton eq-boton-chico" disabled={ocupado === f.area} onClick={() => void descartar(f)}><X size={12} aria-hidden />Descartar</button>
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {editar && puede && (
                  <div className="rp-cambiar">
                    <button className="rp-cambiar-boton" aria-haspopup="listbox" aria-expanded={abierta === f.area} disabled={ocupado === f.area}
                      aria-label={`Cambiar quién lleva ${nombreArea(f.area)}`} onClick={() => setAbierta(abierta === f.area ? null : f.area)}>
                      Cambiar<ChevronDown size={13} aria-hidden /></button>
                    {abierta === f.area && (
                      <Selector equipo={equipo} actual={f.user_id} area={f.area} quitar={f.user_id ? () => void poner(f.area, null) : null}
                        elegir={(id) => void poner(f.area, id)} cerrar={() => setAbierta(null)} />
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {aviso && (
        <p className={aviso.ok ? 'fc-esc-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}
          {aviso.ok && aviso.deshacer && <> <button className="cl-enlace" onClick={() => void deshacer()}>Deshacer</button></>}</p>
      )}
      {puedeMapa && (
        <button className="cl-enlace rp-mapa-abrir" aria-expanded={mapa} onClick={() => setMapa(!mapa)}><Settings2 size={13} aria-hidden />Campos de Bitrix24 por área</button>
      )}
      {mapa && puedeMapa && <MapaBitrix cuenta={cuenta} alRehacer={() => void recargar()} />}
    </section>
  )
}

/** El selector de persona: buscar por nombre, cargo o departamento; solo quien tiene usuario activo (las tareas llegan a su usuario). */
function Selector({ equipo, actual, area, elegir, quitar, cerrar }: {
  equipo: readonly PersonaEquipo[]; actual: string | null; area: AreaResponsable; elegir: (id: string) => void; quitar: (() => void) | null; cerrar: () => void
}) {
  const [texto, setTexto] = useState('')
  const elegibles = useMemo(() => equipo.filter((p) => p.user_id && p.grupo === 'equipo'), [equipo])
  const lista = useMemo(() => (texto.trim() ? buscar(elegibles, texto) : elegibles).slice(0, 40), [elegibles, texto])
  return (
    <div className="rp-selector" role="dialog" aria-label={`Quién lleva ${nombreArea(area)}`} onKeyDown={(e) => { if (e.key === 'Escape') cerrar() }}>
      <label className="rp-buscar"><Search size={14} aria-hidden />
        <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar persona…" aria-label="Buscar persona del equipo" /></label>
      <ul className="rp-opciones" role="listbox" aria-label="Personas del equipo">
        {lista.map((p) => (
          <li key={p.clave} role="option" aria-selected={p.user_id === actual}>
            <button onClick={() => elegir(p.user_id!)}>
              <Cara persona={p} tam={22} titulo={false} />
              <span className="rp-op-texto"><span>{p.nombre ?? 'Persona sin nombre'}</span>{(p.cargo || p.departamento) && <span className="rp-op-tenue">{[p.cargo, p.departamento].filter(Boolean).join(' · ')}</span>}</span>
              {p.user_id === actual && <Check size={14} aria-hidden className="rp-op-check" />}
            </button>
          </li>
        ))}
        {lista.length === 0 && <li className="rp-op-vacio">Nadie con ese nombre en el equipo con usuario de Sumied.</li>}
      </ul>
      {quitar && <button className="rp-quitar" onClick={quitar}>{area === 'general' ? 'Quitar el responsable general' : 'Quitar el propio (lo llevará el general)'}</button>}
    </div>
  )
}

/** El mapa de campos de Bitrix24 → áreas (solo el administrador) y rehacer las propuestas. Bitrix24 solo se lee. */
function MapaBitrix({ cuenta, alRehacer }: { cuenta: string; alRehacer: () => void }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', cuenta, 'bitrix-mapa-areas'], staleTime: 60_000, queryFn: () => leerMapaAreas(cuenta) })
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const guardar = async (campo: string, etiqueta: string, area: string) => {
    setOcupado(true); setAviso(null)
    try {
      await guardarCampoMapaArea(cuenta, campo, area || null)
      await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'bitrix-mapa-areas'] })
      setAviso({ ok: true, texto: area ? `«${etiqueta}» cuenta como ${nombreArea(area)}.` : `«${etiqueta}» ya no se usa para proponer.` })
    } catch (e) { setAviso({ ok: false, texto: `No se ha guardado: ${(e as Error).message}` }) } finally { setOcupado(false) }
  }
  const rehacer = async () => {
    setOcupado(true); setAviso(null)
    try { const r = await rehacerPropuestasResponsables(cuenta); alRehacer(); setAviso({ ok: true, texto: fraseRehacer(r) }) }
    catch (e) { setAviso({ ok: false, texto: `No se han rehecho: ${(e as Error).message}` }) } finally { setOcupado(false) }
  }
  const filas = q.data ?? []
  return (
    <div className="rp-mapa">
      <p className="fc-tenue">Qué campo de la empresa en Bitrix24 dice quién lleva cada área. Se lee de la copia; en Bitrix24 no se escribe nada.</p>
      {q.isLoading && <p className="fc-tenue">Cargando el mapa…</p>}
      {!q.isLoading && filas.length === 0 && <p className="fc-tenue">Sin campos de persona en el portal de Bitrix24.</p>}
      <ul className="rp-mapa-lista">
        {filas.map((m) => (
          <li key={m.campo} className="rp-mapa-fila">
            <span className="rp-mapa-campo"><span>{m.etiqueta ?? m.campo}</span><span className="rp-op-tenue">{m.estado === 'propuesto' ? 'propuesto' : m.estado === 'confirmado' ? 'confirmado' : 'no se usa'}</span></span>
            <select value={m.estado === 'descartado' ? '' : m.area ?? ''} disabled={ocupado} aria-label={`Área de «${m.etiqueta ?? m.campo}»`}
              onChange={(e) => void guardar(m.campo, m.etiqueta ?? m.campo, e.target.value)}>
              <option value="">No usar</option>
              {AREAS.map((a) => <option key={a.clave} value={a.clave}>{a.nombre}</option>)}
            </select>
          </li>
        ))}
      </ul>
      <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => void rehacer()}>Rehacer propuestas de todos los clientes</button>
      {aviso && <p className={aviso.ok ? 'fc-esc-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
    </div>
  )
}
