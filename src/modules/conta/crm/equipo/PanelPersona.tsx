// src/modules/conta/crm/equipo/PanelPersona.tsx
//
// CRM10 · La ficha completa de una persona del equipo (Julio, 12/12: «al pinchar se debería desplegar y ver todos los
// datos»). A la derecha en ordenador; a pantalla entera en el móvil. Todo lo que se sabe de ella: foto grande, cargo,
// departamento y quién lo dirige, compañeros, cómo localizarla, si entra en Sumied y su última conexión en Bitrix24.
// CRM15 · Y, para el administrador del CRM, cambiarla: cada dato propio se cambia pulsándolo (lo de Bitrix24 no: se ve
// marcado), la foto, el rol en el CRM, la unión con Bitrix24 y la baja con el traspaso de lo suyo, que se deshace.
// Esc o la X lo cierran.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AtSign, Briefcase, Building2, Camera, Clock, Crown, Hash, KeyRound, Link2, ListChecks, Mail, Pencil, Phone, Shield, Smartphone, Undo2, UserMinus, Users, X } from 'lucide-react'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { darDeBaja, deshacerBaja, devolverEntrada, guardarPersona, leerLoSuyo, ponerDepartamento, ponerOtroCorreo, quitarOtroCorreo, quitarEntrada, subirFoto, type DatosPersona } from '@/modules/conta/crm/equipo/api'
import { arbol, nombreConCamino, type Departamento } from '@/modules/conta/crm/equipo/departamentos'
import {
  companeros, nombreDeRol, quienRecibe, sePuedeCambiar, sinUnirDeBitrix, sinUnirDeSumied, textoBaja, textoDeshacer,
  textoLoSuyo, textoUnion, totalDe, vistoHace, type CampoPropio, type PersonaEquipo, type RolCrm,
} from '@/modules/conta/crm/equipo/modelo'
import { Atributo, Chip } from '@/modules/conta/crm/piel/Piel'
import Responsabilidades from '@/modules/conta/crm/equipo/Responsabilidades'
import { resumenRol, ROL_POR_DEFECTO } from '@/modules/conta/crm/equipo/roles'
import { useRoles } from '@/modules/conta/crm/equipo/useRoles'
import { useForma } from '@/modules/conta/crm/piel/forma'

export default function PanelPersona({ p, equipo, alCerrar, alAbrir, cuenta, puedo = false, departamentos = [], falloCorreos = null }: {
  p: PersonaEquipo; equipo: readonly PersonaEquipo[]; alCerrar: () => void; alAbrir: (clave: string) => void
  /** CRM15 · Con la cuenta y permiso, se puede cambiar. */
  cuenta?: string | null; puedo?: boolean
  /** CRM16 · Los departamentos propios del despacho (para elegir el suyo). */
  departamentos?: readonly Departamento[]
  /** Si no se han podido leer sus otros correos, se dice. */
  falloCorreos?: string | null
}) {
  const [forma] = useForma()
  const { roles } = useRoles(cuenta)
  const qc = useQueryClient()
  const cerrar = useRef<HTMLButtonElement>(null)
  const [aviso, setAviso] = useState<{ texto: string; deshacer?: () => void } | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    cerrar.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement).closest('.eq-editar')) alCerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [alCerrar])

  const { jefe, otros } = companeros(equipo, p)
  const visto = vistoHace(p.ultima_conexion)
  const tel = p.telefono?.replace(/^ext\.\s*/, '') ?? null
  const editable = puedo && !!cuenta && p.grupo !== 'sistema'
  const deBitrix = (c: CampoPropio) => (p.de_bitrix ?? []).includes(c)
  const recibe = quienRecibe(equipo, p)
  const deBaja = p.grupo === 'baja'
  const aQuien = p.baja_a ? equipo.find((x) => x.user_id === p.baja_a) ?? null : null
  // Solo en un despacho que copia Bitrix24: en los demás no se nombra.
  const conBitrix = equipo.some((x) => !!x.bitrix_id)

  async function hacer<T>(f: () => Promise<T>, despues?: (r: T) => void) {
    setOcupado(true); setFallo(null)
    try {
      const r = await f()
      await Promise.all([qc.invalidateQueries({ queryKey: ['crm', cuenta, 'equipo'] }), qc.invalidateQueries({ queryKey: ['crm', cuenta, 'roles'] })])
      despues?.(r)
    } catch (e) { setFallo((e as Error).message) } finally { setOcupado(false) }
  }

  // Cambiar un dato: la persona se crea sola si aún no tiene (un usuario de Sumied o alguien de Bitrix24).
  const base = (): DatosPersona => (p.persona_id ? {} : p.user_id ? { user_id: p.user_id } : p.bitrix_id ? { bitrix_id: p.bitrix_id } : {})
  const despuesDeGuardar = (texto: string) => (r: { clave: string }) => { setAviso({ texto }); if (r.clave !== p.clave) alAbrir(r.clave) }
  const cambiar = (datos: DatosPersona, texto = 'Guardado.') =>
    hacer(() => guardarPersona(cuenta!, p.persona_id ?? null, { ...base(), ...datos }), despuesDeGuardar(texto))

  const sinCargo = p.grupo === 'sistema' ? 'Cuenta de un canal o de sistema' : 'Sin cargo'

  // CRM10b · Fuera de la ventana del marco (en el body), para quedar por encima de su barra; con los tokens y la piel del CRM.
  return createPortal(
    <div className="cx"><div className="crm-piel crm-flotante" data-tema={forma.tema} data-densidad={forma.densidad}>
    <div className="eq-velo" onClick={alCerrar}>
      <aside className="eq-panel" role="dialog" aria-modal="true" aria-label={`Ficha de ${p.nombre ?? 'la persona'}`} onClick={(e) => e.stopPropagation()}>
        <button ref={cerrar} className="eq-panel-cerrar" onClick={alCerrar} aria-label="Cerrar la ficha"><X size={18} /></button>

        <header className="eq-panel-cabeza">
          <Cara persona={p} tam={88} titulo={false} />
          {editable && sePuedeCambiar(p, 'foto') && (
            <label className="eq-boton eq-boton-chico">
              <Camera size={13} aria-hidden />{p.foto_ruta ? 'Cambiar la foto' : 'Poner foto'}
              <input type="file" accept="image/*" hidden disabled={ocupado} onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void hacer(async () => guardarPersona(cuenta!, p.persona_id ?? null, { ...base(), foto_ruta: await subirFoto(cuenta!, f) }), despuesDeGuardar('Foto puesta.'))
              }} />
            </label>
          )}
          <h2>{editable && sePuedeCambiar(p, 'nombre')
            ? <Editable valor={p.nombre} vacio="Sin nombre" etiqueta="Nombre" alGuardar={(v) => cambiar({ nombre: v })} grande />
            : p.nombre ?? 'Sin nombre'}</h2>
          <div className="eq-cargo">{editable && sePuedeCambiar(p, 'cargo')
            ? <Editable valor={p.cargo} vacio="Poner cargo" etiqueta="Cargo" alGuardar={(v) => cambiar({ cargo: v })} />
            : p.cargo ?? sinCargo}</div>
          <div className="eq-panel-chips">
            {p.departamento && <Chip tono="violeta" icono={Building2}>{p.departamento}</Chip>}
            {p.es_jefe && <Chip tono="ambar" icono={Crown}>Dirige el departamento</Chip>}
            {p.con_acceso ? <Chip tono="verde" icono={KeyRound}>Entra en Sumied</Chip> : <Chip tono="gris">Sin acceso a Sumied</Chip>}
            {p.rol && <Chip tono="azul" icono={Shield}>{nombreDeRol(p.rol, roles)}</Chip>}
            {deBaja && <Chip tono="rojo" icono={UserMinus}>De baja</Chip>}
            {p.grupo === 'desactivado' && <Chip tono="rojo">Desactivada en Bitrix24</Chip>}
          </div>
          {(tel || p.movil || p.correo) && (
            <div className="eq-panel-acciones">
              {p.correo && <a className="eq-accion" href={`mailto:${p.correo}`}><Mail size={15} aria-hidden />Escribir</a>}
              {p.movil && <a className="eq-accion" href={`tel:${p.movil}`}><Smartphone size={15} aria-hidden />Llamar al móvil</a>}
              {tel && <a className="eq-accion" href={`tel:${tel}`}><Phone size={15} aria-hidden />Llamar a {p.telefono}</a>}
            </div>
          )}
        </header>

        {(aviso || fallo) && (
          <div className={`eq-panel-aviso${fallo ? ' eq-panel-aviso-mal' : ''}`} role={fallo ? 'alert' : 'status'}>
            <span>{fallo ?? aviso?.texto}</span>
            {!fallo && aviso?.deshacer && <button className="eq-boton eq-boton-chico" onClick={aviso.deshacer} disabled={ocupado}><Undo2 size={13} aria-hidden />Deshacer</button>}
          </div>
        )}

        {deBaja && editable && p.persona_id && (
          <section className="eq-panel-bloque eq-baja-hecha" aria-label="De baja">
            <h3>De baja</h3>
            <p className="eq-nota">
              De baja desde el {p.baja_at ? new Date(p.baja_at).toLocaleDateString('es-ES') : '—'}.
              {aQuien ? ` Lo suyo pasó a ${aQuien.nombre ?? 'otra persona'}.` : ' No tenía nada a su nombre.'}
            </p>
            <DeshacerBaja p={p} ocupado={ocupado} alDeshacer={(volverEntrada) => hacer(async () => {
              const r = await deshacerBaja(cuenta!, p.persona_id!)
              if (volverEntrada && p.usuario_id) await devolverEntrada(cuenta!, p.usuario_id)
              return r
            }, (r) => setAviso({ texto: textoDeshacer(p.nombre, r.vuelven, r.se_quedan) + (volverEntrada ? ' Vuelve a entrar en Sumied.' : '') }))} />
          </section>
        )}

        <section className="eq-panel-bloque" aria-label="Contacto">
          <h3>Contacto</h3>
          <div className="crm-attrs">
            <Atributo icono={Mail} nombre="Correo">
              {editable && sePuedeCambiar(p, 'correo')
                ? <Editable valor={p.correo} vacio="Poner correo" etiqueta="Correo" tipo="email" alGuardar={(v) => cambiar({ correo: v })} />
                : p.correo ? <><a href={`mailto:${p.correo}`}>{p.correo}</a>{deBitrix('correo') && <DeBitrix />}</> : <span className="eq-nada">Sin correo</span>}
            </Atributo>
            <Atributo icono={AtSign} nombre="Otros correos">
              <div className="eq-otros-correos">
                {(p.otros_correos ?? []).map((c) => (
                  <span key={c.correo} className="eq-otro-correo">
                    <a href={`mailto:${c.correo}`}>{c.correo}</a>
                    {c.unido
                      ? <span className="eq-de-bitrix" title="Es el correo de un usuario unido a esta persona">usuario unido</span>
                      : editable && p.persona_id && <button type="button" className="eq-dato" aria-label={`Quitar ${c.correo}`} title="Quitar" disabled={ocupado}
                          onClick={() => void hacer(() => quitarOtroCorreo(cuenta!, p.persona_id!, c.correo), () => setAviso({ texto: `Quitado ${c.correo}.`, deshacer: () => void hacer(() => ponerOtroCorreo(cuenta!, p.persona_id!, {}, c.correo), () => setAviso({ texto: 'Deshecho.' })) }))}>
                          <X size={12} aria-hidden />
                        </button>}
                  </span>
                ))}
                {falloCorreos
                  ? <span className="eq-error" role="alert">No se han podido leer: {falloCorreos}</span>
                  : editable
                    ? <Editable valor={null} vacio="Añadir correo" etiqueta="Otro correo" tipo="email" largo={254}
                        alGuardar={(v) => { if (v) void hacer(() => ponerOtroCorreo(cuenta!, p.persona_id ?? null, base(), v), (r) => { setAviso({ texto: `Añadido ${r.correo}.` }); if (r.clave !== p.clave) alAbrir(r.clave) }) }} />
                    : !p.otros_correos?.length && <span className="eq-nada">Ninguno</span>}
              </div>
              {editable && <p className="eq-nota">Solo informativos: no dan acceso ni reciben avisos.</p>}
            </Atributo>
            <Atributo icono={Phone} nombre="Teléfono">{p.telefono ? <><a href={`tel:${tel}`}>{p.telefono}</a><DeBitrix /></> : <span className="eq-nada">Sin teléfono ni extensión</span>}</Atributo>
            <Atributo icono={Smartphone} nombre="Móvil">
              {editable && sePuedeCambiar(p, 'movil')
                ? <Editable valor={p.movil} vacio="Poner móvil" etiqueta="Móvil" tipo="tel" alGuardar={(v) => cambiar({ movil: v })} />
                : p.movil ? <><a href={`tel:${p.movil}`}>{p.movil}</a>{deBitrix('movil') && <DeBitrix />}</> : <span className="eq-nada">Sin móvil</span>}
            </Atributo>
            {editable && (deBitrix('nombre') || deBitrix('cargo')) && (
              <p className="eq-nota"><Briefcase size={12} aria-hidden /> El nombre{deBitrix('cargo') ? ' y el cargo vienen' : ' viene'} de Bitrix24: se cambian allí.</p>
            )}
          </div>
        </section>

        <section className="eq-panel-bloque" aria-label="En el despacho">
          <h3>En el despacho</h3>
          <div className="crm-attrs">
            <Atributo icono={Building2} nombre="Departamento">
              {editable && !deBaja && departamentos.length > 0
                ? <select className="eq-select" value={p.departamento_id ?? ''} disabled={ocupado} aria-label="Departamento"
                    onChange={(e) => {
                      const nuevo = e.target.value || null
                      const antes = p.departamento_por_bitrix ? null : p.departamento_id ?? null
                      void hacer(() => ponerDepartamento(cuenta!, p.clave, nuevo), (r) => {
                        void qc.invalidateQueries({ queryKey: ['crm', cuenta, 'departamentos'] })
                        setAviso({ texto: r.texto, deshacer: () => void hacer(() => ponerDepartamento(cuenta!, p.clave, antes), () => setAviso({ texto: 'Deshecho.' })) })
                        const clave = p.clave.startsWith('b:') ? 'p:' + r.persona : p.clave
                        if (clave !== p.clave) alAbrir(clave)
                      })
                    }}>
                    <option value="">{p.departamento_bitrix && conBitrix ? 'El que le toca por Bitrix24' : 'Sin departamento'}</option>
                    {arbol(departamentos).map((n) => <option key={n.id} value={n.id}>{nombreConCamino(n)}</option>)}
                  </select>
                : p.departamento ?? <span className="eq-nada">Sin departamento</span>}
              {p.departamento_por_bitrix && conBitrix && <span className="eq-de-bitrix" title={`En Bitrix24 está en ${p.departamento_bitrix ?? 'su departamento'}`}>por Bitrix24</span>}
            </Atributo>
            {cuenta && !deBaja && p.grupo === 'equipo' && (
              <Atributo icono={ListChecks} nombre="Lo que lleva">
                <Responsabilidades cuenta={cuenta} clave={p.clave} nombre={p.nombre} editable={editable && !p.clave.startsWith('b:')} ocupado={ocupado} hacer={hacer} avisar={setAviso} />
              </Atributo>
            )}
            {p.departamento && (
              <Atributo icono={Crown} nombre="Lo dirige">
                {p.es_jefe ? 'Lo dirige esta persona' : jefe
                  ? <button className="eq-persona-mini" onClick={() => alAbrir(jefe.clave)}><Cara persona={jefe} tam={20} titulo={false} />{jefe.nombre}</button>
                  : <span className="eq-nada">{p.departamentos_propios || !conBitrix ? 'Sin responsable' : 'Sin responsable en Bitrix24'}</span>}
              </Atributo>
            )}
            <Atributo icono={KeyRound} nombre="Acceso">{p.con_acceso ? 'Tiene usuario en Sumied' : p.clave.startsWith('b:') ? 'Solo está en Bitrix24: no tiene usuario en Sumied' : 'No entra en Sumied'}</Atributo>
            {p.user_id && (
              <Atributo icono={Shield} nombre="Rol en Nexo">
                {editable && !deBaja
                  ? <select className="eq-select" value={p.rol ?? ROL_POR_DEFECTO} disabled={ocupado} aria-label="Rol en Nexo"
                      onChange={(e) => cambiar({ rol: e.target.value as RolCrm }, `Ahora es ${nombreDeRol(e.target.value as RolCrm, roles)} en Nexo.`)}>
                      {roles.map((r) => <option key={r.clave} value={r.clave}>{r.nombre} · {resumenRol(r)}</option>)}
                    </select>
                  : nombreDeRol(p.rol, roles)}
              </Atributo>
            )}
          </div>
          {otros.length > 0 && (
            <>
              <h4><Users size={13} aria-hidden />Compañeros del departamento ({otros.length})</h4>
              <div className="eq-companeros">
                {otros.map((o) => (
                  <button key={o.clave} className="eq-persona-mini" onClick={() => alAbrir(o.clave)}><Cara persona={o} tam={24} titulo={false} />{o.nombre ?? 'Sin nombre'}</button>
                ))}
              </div>
            </>
          )}
        </section>

        {conBitrix && <section className="eq-panel-bloque" aria-label="Bitrix24">
          <h3>Bitrix24</h3>
          <div className="crm-attrs">
            {p.bitrix_id
              ? <Atributo icono={Hash} nombre="Número de usuario">Usuario {p.bitrix_id} de Bitrix24{textoUnion(p) && <span className="eq-nada"> · {textoUnion(p)}</span>}</Atributo>
              : <Atributo icono={Hash} nombre="Bitrix24"><span className="eq-nada">No está unida a nadie de Bitrix24</span></Atributo>}
            {p.bitrix_id && <Atributo icono={Clock} nombre="Última conexión">{visto ?? <span className="eq-nada">Sin conexión registrada</span>}</Atributo>}
          </div>
          {editable && !deBaja && <Unir p={p} equipo={equipo} ocupado={ocupado} alUnir={(datos, texto) => {
            // Una persona solo de Bitrix24 se une a alguien de Sumied: se guarda en la persona de ese alguien.
            if (p.clave.startsWith('b:')) {
              const otra = equipo.find((x) => x.clave === datos.con)
              if (!otra) return
              void hacer(() => guardarPersona(cuenta!, otra.persona_id ?? null, { ...(otra.persona_id ? {} : { user_id: otra.user_id }), bitrix_id: p.bitrix_id }),
                (r) => { setAviso({ texto }); alAbrir(r.clave) })
            } else {
              void cambiar({ bitrix_id: datos.bitrix ?? '' }, texto)
            }
          }} />}
          <p className="eq-nota">Lo que llega de Bitrix24 se copia cada 5 minutos y aquí solo se lee. En Bitrix24 no se cambia nada.</p>
        </section>}

        {editable && !deBaja && !p.clave.startsWith('b:') && (
          <Baja p={p} cuenta={cuenta!} recibe={recibe} ocupado={ocupado} alDarDeBaja={(a, sinEntrada) => hacer(async () => {
            const r = await darDeBaja(cuenta!, p.clave, a)
            if (sinEntrada && p.usuario_id) await quitarEntrada(cuenta!, p.usuario_id)
            return r
          }, (r) => setAviso({
            texto: textoBaja(r, sinEntrada),
            deshacer: () => void hacer(async () => {
              const d = await deshacerBaja(cuenta!, r.id)
              if (sinEntrada && p.usuario_id) await devolverEntrada(cuenta!, p.usuario_id)
              return d
            }, (d) => setAviso({ texto: textoDeshacer(r.nombre, d.vuelven, d.se_quedan) })),
          }))} />
        )}
      </aside>
    </div>
    </div></div>,
    document.body,
  )
}

function DeBitrix() {
  return <span className="eq-de-bitrix" title="Viene de Bitrix24: se cambia allí">de Bitrix24</span>
}

/** Un dato que se cambia pulsándolo: Intro guarda, Esc deja como estaba. Vacío = quitarlo (salvo el nombre). */
function Editable({ valor, vacio, etiqueta, alGuardar, tipo = 'text', grande = false, largo = 80 }: {
  valor: string | null; vacio: string; etiqueta: string; alGuardar: (v: string | null) => void; tipo?: string; grande?: boolean; largo?: number
}) {
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState(valor ?? '')
  if (!editando) {
    return (
      <button type="button" className={`eq-dato${valor ? '' : ' eq-dato-vacio'}${grande ? ' eq-dato-grande' : ''}`} title={`Cambiar ${etiqueta.toLowerCase()}`}
        onClick={() => { setTexto(valor ?? ''); setEditando(true) }}>
        <span>{valor ?? vacio}</span><Pencil size={12} className="eq-dato-lapiz" aria-hidden />
      </button>
    )
  }
  const guardar = () => {
    const v = texto.trim()
    setEditando(false)
    if (v === (valor ?? '')) return
    if (!v && etiqueta === 'Nombre') return
    alGuardar(v || null)
  }
  return (
    <span className="eq-editar">
      <input autoFocus type={tipo} value={texto} aria-label={etiqueta} maxLength={largo} onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); guardar() } if (e.key === 'Escape') { e.preventDefault(); setEditando(false) } }} />
      <button type="button" className="eq-boton eq-boton-chico eq-boton-accion" onClick={guardar}>Guardar</button>
    </span>
  )
}

/** Unir con Bitrix24 (o deshacer una unión hecha a mano). */
function Unir({ p, equipo, ocupado, alUnir }: {
  p: PersonaEquipo; equipo: readonly PersonaEquipo[]; ocupado: boolean
  alUnir: (d: { bitrix?: string | null; con?: string }, texto: string) => void
}) {
  const [elegida, setElegida] = useState('')
  if (p.bitrix_id && !p.clave.startsWith('b:')) {
    if (p.union_bitrix !== 'manual') return null
    return <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => alUnir({ bitrix: null }, 'Ya no está unida con Bitrix24.')}><Link2 size={13} aria-hidden />Deshacer la unión</button>
  }
  const opciones: ReactNode[] = p.clave.startsWith('b:')
    ? sinUnirDeSumied(equipo).map((o) => <option key={o.clave} value={o.clave}>{o.nombre ?? 'Sin nombre'}</option>)
    : sinUnirDeBitrix(equipo).map((o) => <option key={o.clave} value={o.bitrix_id ?? ''}>{o.nombre ?? 'Sin nombre'}{o.cargo ? ` · ${o.cargo}` : ''}</option>)
  if (!opciones.length) return null
  const que = p.clave.startsWith('b:') ? 'Unir con alguien de Sumied' : 'Unir con su usuario de Bitrix24'
  return (
    <div className="eq-unir">
      <select className="eq-select" value={elegida} onChange={(e) => setElegida(e.target.value)} aria-label={que} disabled={ocupado}>
        <option value="">{que}…</option>
        {opciones}
      </select>
      <button className="eq-boton eq-boton-chico" disabled={!elegida || ocupado}
        onClick={() => alUnir(p.clave.startsWith('b:') ? { con: elegida } : { bitrix: elegida }, 'Unida. Lo de Bitrix24 manda en su ficha y se ve marcado.')}>
        <Link2 size={13} aria-hidden />Unir
      </button>
    </div>
  )
}

/** Dar de baja: se ve lo que tiene, se elige a quién pasa, y si se le quita también la entrada a Sumied. */
function Baja({ p, cuenta, recibe, ocupado, alDarDeBaja }: {
  p: PersonaEquipo; cuenta: string; recibe: PersonaEquipo[]; ocupado: boolean; alDarDeBaja: (a: string | null, sinEntrada: boolean) => void
}) {
  const [abierta, setAbierta] = useState(false)
  const [a, setA] = useState('')
  const [sinEntrada, setSinEntrada] = useState(true)
  const suyo = useQuery({
    queryKey: ['crm', cuenta, 'lo-suyo', p.user_id], enabled: abierta && !!p.user_id,
    queryFn: () => leerLoSuyo(cuenta, p.user_id!),
  })
  const total = suyo.data ? totalDe(suyo.data) : 0
  const lo = suyo.data ? textoLoSuyo(suyo.data) : null
  const falta = !!p.user_id && (!suyo.data || (total > 0 && !a))
  return (
    <section className="eq-panel-bloque" aria-label="Dar de baja">
      <h3>Baja</h3>
      {!abierta
        ? <button className="eq-boton eq-boton-chico" onClick={() => setAbierta(true)}><UserMinus size={13} aria-hidden />Dar de baja…</button>
        : (
          <div className="eq-baja">
            {p.user_id && suyo.isLoading && <p className="eq-nota">Mirando lo que tiene a su nombre…</p>}
            {suyo.isError && <p className="eq-error" role="alert">{(suyo.error as Error).message}</p>}
            {(!p.user_id || suyo.data) && <p>{lo ? `Tiene ${lo}. Todo pasa a la persona que elijas, en el mismo paso.` : 'No tiene nada a su nombre en Nexo.'}</p>}
            {total > 0 && (
              <label className="eq-campo"><span>Pasa todo a</span>
                <select value={a} onChange={(e) => setA(e.target.value)}>
                  <option value="">Elige a quién…</option>
                  {recibe.map((r) => <option key={r.clave} value={r.user_id ?? ''}>{r.nombre ?? 'Sin nombre'}</option>)}
                </select>
              </label>
            )}
            {p.con_acceso && p.usuario_id && (
              <label className="eq-casilla"><input type="checkbox" checked={sinEntrada} onChange={(e) => setSinEntrada(e.target.checked)} /><span>Quitarle también la entrada a Sumied</span></label>
            )}
            {p.con_acceso && !p.usuario_id && <p className="eq-nota">Su entrada a Sumied se quita en Administración › Usuarios.</p>}
            <p className="eq-nota">No se borra nada y se puede deshacer.{p.bitrix_id || p.de_bitrix?.length ? ' Lo copiado de Bitrix24 no se mueve.' : ''}</p>
            <div className="eq-alta-pie">
              <button className="eq-boton" onClick={() => setAbierta(false)}>Cancelar</button>
              <button className="eq-boton eq-boton-peligro" disabled={falta || ocupado} onClick={() => alDarDeBaja(total > 0 ? a : null, p.con_acceso && !!p.usuario_id && sinEntrada)}>
                Dar de baja
              </button>
            </div>
          </div>
        )}
    </section>
  )
}

function DeshacerBaja({ p, ocupado, alDeshacer }: { p: PersonaEquipo; ocupado: boolean; alDeshacer: (volverEntrada: boolean) => void }) {
  const [volver, setVolver] = useState(true)
  const puedeVolver = !!p.usuario_id && !p.con_acceso
  return (
    <div className="eq-baja">
      {puedeVolver && <label className="eq-casilla"><input type="checkbox" checked={volver} onChange={(e) => setVolver(e.target.checked)} /><span>Devolverle la entrada a Sumied</span></label>}
      <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => alDeshacer(puedeVolver && volver)}><Undo2 size={13} aria-hidden />Deshacer la baja</button>
    </div>
  )
}
