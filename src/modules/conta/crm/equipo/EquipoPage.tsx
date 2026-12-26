// src/modules/conta/crm/equipo/EquipoPage.tsx
//
// CRM08 · «Equipo»: las personas del despacho con su cara, cargo, departamento y cómo localizarlas (proyecto «CRM y
// Renta», plan para cerrar la distancia con los líderes, paso 1). Salen de Sumied y de la copia de Bitrix24 (solo
// lectura: aquí no se cambia nada de Bitrix24). Las desactivadas y las cuentas que no son personas se ven aparte, no se
// esconden (regla 7). En /conta/crm/equipo.
// CRM15 · El administrador del CRM monta el equipo: «Nueva persona», y en la ficha de cada una, cambiar, unir con
// Bitrix24 y dar de baja (con el traspaso de lo suyo). Las bajas se ven en su bloque.
// CRM16 · Dos pestañas: «Personas» y «Departamentos» (el árbol propio; ?pestana=departamentos la abre). Con
// departamentos propios, cada persona sale en el suyo y los bloques siguen el orden del árbol.
// CRM17 · Y «Roles» (?pestana=roles): qué ve y qué puede hacer cada rol.
// CRM18 · Y «Colas» (?pestana=colas): qué le llega a cada cola y cómo lo reparte entre su gente.
// CRM19 · Y «Horarios» (?pestana=horarios): el horario del despacho y de cada uno, y las ausencias con su suplente. En
// cada tarjeta de Personas, quién está fuera ahora y quién le cubre.
// CAR2 · Y «Carteras» (?pestana=carteras, con &cartera=<id>): grupos de clientes con un titular que puede cambiar.
// CRMORG3 · «Organigrama» (?pestana=organigrama, con ?vista=arbol|lista|equipos) sustituye a «Departamentos» (D1): el
// árbol de departamentos de antes sigue dentro, en «Equipos». La dirección vieja ?pestana=departamentos lleva allí.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Building2, CalendarOff, Camera, CheckCircle2, Clock, Crown, Inbox, Network, KeyRound, Mail, Phone, Search, Shield, Smartphone, Undo2, UserMinus, UserPlus, Users, X, Briefcase } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { buscar, conOtrosCorreos, porDepartamento, resumenEquipo, vistoHace, type PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import CarterasVista from '@/modules/conta/crm/equipo/CarterasVista'
import PanelPersona from '@/modules/conta/crm/equipo/PanelPersona'
import PanelAlta from '@/modules/conta/crm/equipo/PanelAlta'
import { leerDepartamentos, leerOtrosCorreos, puedoMontarEquipo } from '@/modules/conta/crm/equipo/api'
import DepartamentosVista, { type AvisoEquipo } from '@/modules/conta/crm/equipo/DepartamentosVista'
import OrganigramaVista, { BarraOrganigrama } from '@/modules/conta/crm/equipo/OrganigramaVista'
import { pestanaDeLaDireccion, type PestanaEquipo as Pestana, type VistaOrg } from '@/modules/conta/crm/equipo/organigrama'
import RolesVista from '@/modules/conta/crm/equipo/RolesVista'
import ColasVista from '@/modules/conta/crm/equipo/ColasVista'
import HorariosVista from '@/modules/conta/crm/equipo/HorariosVista'
import { leerHorarios } from '@/modules/conta/crm/equipo/api'
import { tonoDeTipo, type Fuera } from '@/modules/conta/crm/equipo/horarios'
import { useRoles } from '@/modules/conta/crm/equipo/useRoles'
import { ordenDeBloques } from '@/modules/conta/crm/equipo/departamentos'
import { Atributo, Cabecera, Chip, MarcoCrm, Total, Vacio } from '@/modules/conta/crm/piel/Piel'
import './equipo.css'


export default function EquipoPage() {
  const { accountId: cuenta } = useCuentaConta()
  const q = useEquipo(cuenta)
  const [texto, setTexto] = useState('')
  // CRM10 · La persona abierta (su ficha completa), por su clave.
  const [abierta, setAbierta] = useState<string | null>(null)
  // Sus otros correos (solo informativos): se ven en la ficha y el buscador los encuentra.
  const correosQ = useQuery({ queryKey: ['crm', cuenta, 'equipo', 'otros-correos'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerOtrosCorreos(cuenta!) })
  const conCorreos = useMemo(() => conOtrosCorreos(q.equipo, correosQ.data ?? []), [q.equipo, correosQ.data])
  const persona = conCorreos.find((p) => p.clave === abierta) ?? null
  const lista = useMemo(() => buscar(conCorreos, texto), [conCorreos, texto])
  const deps = useQuery({ queryKey: ['crm', cuenta, 'departamentos'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerDepartamentos(cuenta!) })
  const orden = useMemo(() => ordenDeBloques(deps.data?.propios ?? []), [deps.data?.propios])
  const bloques = useMemo(() => porDepartamento(lista, orden), [lista, orden])
  const [pestana, setPestanaEstado] = useState<Pestana>(() => pestanaDeLaDireccion(window.location.search).pestana)
  const [vistaOrg, setVistaOrgEstado] = useState<VistaOrg>(() => pestanaDeLaDireccion(window.location.search).vista)
  // La dirección vieja (?pestana=departamentos) se cambia por la nueva, sin dejar una entrada más en el historial.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('pestana') !== 'departamentos') return
    const u = new URL(window.location.href)
    u.searchParams.set('pestana', 'organigrama'); u.searchParams.set('vista', 'equipos')
    window.history.replaceState(window.history.state, '', u)
  }, [])
  const setVistaOrg = (v: VistaOrg) => {
    setVistaOrgEstado(v)
    const u = new URL(window.location.href)
    if (v !== 'organigrama') u.searchParams.set('vista', v); else u.searchParams.delete('vista')
    window.history.replaceState(window.history.state, '', u)
  }
  const roles = useRoles(cuenta)
  const horariosQ = useQuery({ queryKey: ['crm', cuenta, 'horarios'], enabled: !!cuenta, staleTime: 30_000, refetchInterval: 5 * 60_000, queryFn: () => leerHorarios(cuenta!) })
  const fueraDe = (u: string | null) => (u ? horariosQ.data?.fuera.find((f) => f.user_id === u) ?? null : null)
  const nombreDe = (u: string) => q.equipo.find((p) => p.user_id === u)?.nombre ?? 'alguien'
  const ausentesAhora = (horariosQ.data?.fuera ?? []).filter((f) => f.motivo !== 'horario').length
  const setPestana = (p: Pestana) => {
    setPestanaEstado(p)
    const u = new URL(window.location.href)
    if (p !== 'personas') u.searchParams.set('pestana', p); else u.searchParams.delete('pestana')
    if (p !== 'organigrama') u.searchParams.delete('vista')
    if (p !== 'carteras') u.searchParams.delete('cartera')
    window.history.replaceState(window.history.state, '', u)
  }
  // En el móvil las pestañas no caben y se deslizan: la abierta se trae a la vista (también al entrar por su dirección).
  const pestanasRef = useRef<HTMLDivElement>(null)
  useEffect(() => { pestanasRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' }) }, [pestana])
  const personas = q.equipo.filter((p) => p.grupo === 'equipo')
  const puedoQ = useQuery({ queryKey: ['crm', cuenta, 'puedo-equipo'], enabled: !!cuenta, staleTime: 10 * 60_000, queryFn: () => puedoMontarEquipo(cuenta!) })
  const puedo = puedoQ.data === true
  const [alta, setAlta] = useState(false)
  const [hecho, setHechoAviso] = useState<AvisoEquipo | null>(null)
  const setHecho = (t: string | null) => setHechoAviso(t ? { texto: t } : null)

  return (
    <MarcoCrm actual="equipo">
      <Cabecera titulo="Personas del despacho"
        sub={pestana === 'organigrama' ? 'Quién lleva qué en el despacho. De aquí sale el responsable de cada cliente.' : <>{q.isLoading ? 'Cargando el equipo…' : resumenEquipo(q.equipo)}{q.equipo.some((p) => !!p.bitrix_id) ? ' Lo que llega de Bitrix24 se copia cada 5 minutos y aquí solo se lee.' : ''}</>}
        derecha={(
          <>
            {pestana === 'organigrama' && <BarraOrganigrama vista={vistaOrg} alVista={setVistaOrg} puedo={puedo} alAusencias={() => setPestana('horarios')} />}
            {pestana === 'personas' && <label className="eq-buscar">
              <Search size={15} aria-hidden />
              <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre, cargo, departamento o teléfono" aria-label="Buscar en el equipo" />
            </label>}
            {puedo && pestana === 'personas' && <button className="eq-boton eq-boton-accion" onClick={() => { setHecho(null); setAlta(true) }}><UserPlus size={15} aria-hidden />Nueva persona</button>}
          </>
        )} />
      <div className="crm-cuerpo eq">
        {q.isError && <p className="eq-error" role="alert">No se ha podido leer el equipo: {(q.error as Error).message}</p>}
        {hecho && (
          <p className="eq-hecho" role="status"><CheckCircle2 size={16} aria-hidden /><span>{hecho.texto}</span>
            {hecho.deshacer && <button className="eq-boton eq-boton-chico" onClick={() => { const d = hecho.deshacer!; setHechoAviso(null); d() }}><Undo2 size={13} aria-hidden />Deshacer</button>}
            <button className="eq-panel-cerrar-chico" onClick={() => setHecho(null)} aria-label="Quitar el aviso"><X size={14} /></button></p>
        )}

        <div ref={pestanasRef} className="eq-pestanas" role="tablist" aria-label="Equipo">
          <button role="tab" className="eq-pestana" aria-selected={pestana === 'personas'} onClick={() => setPestana('personas')}>
            <Users size={15} aria-hidden />Personas <span className="eq-num" title="Todas las del equipo: las de Sumied, las de Bitrix24 y las fichas propias (el organigrama cuenta solo las fichas)">{personas.length}</span></button>
          <button role="tab" className="eq-pestana" aria-selected={pestana === 'organigrama'} onClick={() => setPestana('organigrama')}>
            <Network size={15} aria-hidden />Organigrama</button>
          <button role="tab" className="eq-pestana" aria-selected={pestana === 'carteras'} onClick={() => setPestana('carteras')}>
            <Briefcase size={15} aria-hidden />Carteras</button>
          <button role="tab" className="eq-pestana" aria-selected={pestana === 'roles'} onClick={() => setPestana('roles')}>
            <Shield size={15} aria-hidden />Roles <span className="eq-num">{roles.roles.length}</span></button>
          <button role="tab" className="eq-pestana" aria-selected={pestana === 'colas'} onClick={() => setPestana('colas')}>
            <Inbox size={15} aria-hidden />Colas</button>
          <button role="tab" className="eq-pestana" aria-selected={pestana === 'horarios'} onClick={() => setPestana('horarios')}>
            <CalendarOff size={15} aria-hidden />Horarios{ausentesAhora > 0 && <span className="eq-num" title="Ausentes ahora">{ausentesAhora} fuera</span>}</button>
        </div>

        {pestana === 'horarios' && cuenta && (
          <HorariosVista cuenta={cuenta} equipo={q.equipo} alAbrirPersona={setAbierta} alAviso={setHechoAviso} />
        )}

        {pestana === 'colas' && cuenta && (
          <ColasVista cuenta={cuenta} equipo={q.equipo} departamentos={deps.data?.propios ?? []} alAbrirPersona={setAbierta} alAviso={setHechoAviso} />
        )}

        {pestana === 'carteras' && cuenta && (
          <CarterasVista cuenta={cuenta} equipo={q.equipo} alAviso={setHechoAviso} />
        )}

        {pestana === 'roles' && cuenta && (
          <RolesVista cuenta={cuenta} puedo={puedo} equipo={q.equipo} alAbrirPersona={setAbierta} alAviso={setHechoAviso} />
        )}

        {pestana === 'organigrama' && cuenta && (
          <OrganigramaVista cuenta={cuenta} vista={vistaOrg} alVista={setVistaOrg} alAviso={setHechoAviso}
            equipos={<DepartamentosVista cuenta={cuenta} puedo={puedo} equipo={q.equipo} alAbrirPersona={setAbierta} alAviso={setHechoAviso} />} />
        )}

        {pestana === 'personas' && <>
        {!q.isLoading && personas.length > 0 && (
          <section className="crm-totales" aria-label="Resumen del equipo">
            <Total icono={Users} color="azul" etiqueta="Personas" cifra={personas.length} sub={`${q.equipo.length - personas.length} de baja, desactivadas o de sistema`} />
            <Total icono={Building2} color="violeta" etiqueta="Departamentos" alAbrir={() => { setVistaOrg('equipos'); setPestana('organigrama') }}
              cifra={deps.data?.propios.length || new Set(personas.map((p) => p.departamento_id).filter(Boolean)).size}
              sub={`${new Set(personas.map((p) => p.departamento_id).filter(Boolean)).size} con gente · ${personas.filter((p) => p.es_jefe).length} con responsable`} />
            <Total icono={KeyRound} color="verde" etiqueta="Con acceso a Sumied" cifra={personas.filter((p) => p.con_acceso).length}
              sub={`${personas.filter((p) => !p.con_acceso).length} sin entrada`} />
            <Total icono={Camera} color="rosa" etiqueta="Con foto" cifra={personas.filter((p) => p.foto_ruta).length}
              sub={`${personas.filter((p) => !p.foto_ruta).length} con sus iniciales`} />
          </section>
        )}

        {!q.isLoading && !q.isError && q.equipo.length === 0 && (
          <Vacio icono={Users} titulo="Aún no hay nadie en el equipo">
            Las personas de Sumied salen aquí solas. Si la cuenta copia Bitrix24, sus usuarios llegan con foto, cargo y departamento en la próxima pasada (cada 5 minutos).
          </Vacio>
        )}
        {!q.isLoading && q.equipo.length > 0 && lista.length === 0 && (
          <Vacio icono={Search} titulo={`Nadie encaja con «${texto}»`}>Prueba con otra parte del nombre, el cargo o el departamento.</Vacio>
        )}

        <div className="eq-bloques">
          {bloques.map((b) => (
            <section key={b.id} className={`eq-bloque${b.id === 'desactivado' || b.id === 'sistema' || b.id === 'baja' ? ' eq-bloque-apagado' : ''}`} aria-label={b.titulo}
              style={{ ['--eq-n' as string]: Math.min(b.personas.length, 4) }}>
              <h2 className="eq-bloque-titulo">{b.titulo} <span className="eq-num">{b.personas.length}</span></h2>
              <div className="eq-rejilla">{b.personas.map((p) => <Tarjeta key={p.clave} p={p} fuera={fueraDe(p.user_id)} nombreDe={nombreDe} alAbrir={() => setAbierta(p.clave)} />)}</div>
            </section>
          ))}
        </div>
        </>}
      </div>
      {persona && <PanelPersona p={persona} equipo={conCorreos} falloCorreos={correosQ.isError ? (correosQ.error as Error).message : null} alCerrar={() => setAbierta(null)} alAbrir={setAbierta} cuenta={cuenta} puedo={puedo} departamentos={deps.data?.propios ?? []} />}
      {alta && cuenta && <PanelAlta cuenta={cuenta} equipo={q.equipo} departamentos={deps.data?.propios ?? []} alCerrar={() => setAlta(false)} alCrear={(clave, t) => { setAlta(false); setHecho(t); setAbierta(clave) }} />}
    </MarcoCrm>
  )
}

function Tarjeta({ p, fuera, nombreDe, alAbrir }: { p: PersonaEquipo; fuera: Fuera | null; nombreDe: (u: string) => string; alAbrir: () => void }) {
  const visto = vistoHace(p.ultima_conexion)
  // Toda la tarjeta abre la ficha; los enlaces de dentro (llamar, escribir) siguen funcionando solos.
  return (
    <article className="crm-tarjeta eq-tarjeta" role="button" tabIndex={0} aria-label={`Ver la ficha de ${p.nombre ?? 'la persona'}`}
      onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) alAbrir() }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alAbrir() } }}>
      <div className="eq-persona">
        <Cara persona={p} tam={44} titulo={false} />
        <div>
          <div className="eq-nombre">{p.nombre ?? 'Sin nombre'}</div>
          <div className="eq-cargo">{p.cargo ?? (p.grupo === 'sistema' ? 'Cuenta de un canal o de sistema' : 'Sin cargo')}</div>
        </div>
      </div>
      <div className="crm-attrs">
        {/* El departamento ya lo dice el título del bloque: aquí, solo quién lo dirige. */}
        {p.es_jefe && <Atributo icono={Crown} nombre="Puesto"><Chip tono="ambar">Dirige el departamento</Chip></Atributo>}
        {fuera && <Atributo icono={CalendarOff} nombre="Ahora">
          <span className="eq-fuera"><Chip tono={fuera.motivo === 'horario' ? 'gris' : fuera.tipo ? tonoDeTipo(fuera.tipo) : 'ambar'}>{fuera.texto}</Chip>
            {fuera.cubre && <span className="eq-nota">le cubre {nombreDe(fuera.cubre)}</span>}</span></Atributo>}
        {p.grupo === 'baja' && <Atributo icono={UserMinus} nombre="Baja"><Chip tono="rojo">De baja en Sumied</Chip></Atributo>}
        <Atributo icono={KeyRound} nombre="Acceso">
          {p.con_acceso ? <Chip tono="verde">Entra en Sumied</Chip> : <Chip tono="gris">Sin acceso a Sumied</Chip>}
        </Atributo>
        {p.telefono && <Atributo icono={Phone} nombre="Teléfono"><a href={`tel:${p.telefono.replace(/^ext\.\s*/, '')}`}>{p.telefono}</a></Atributo>}
        {p.movil && <Atributo icono={Smartphone} nombre="Móvil"><a href={`tel:${p.movil}`}>{p.movil}</a></Atributo>}
        {p.correo && <Atributo icono={Mail} nombre="Correo"><a href={`mailto:${p.correo}`}>{p.correo}</a></Atributo>}
      </div>
      {visto && <div className="crm-pie"><Clock size={12} aria-hidden />{visto}</div>}
    </article>
  )
}
