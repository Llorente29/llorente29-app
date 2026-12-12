// src/modules/conta/crm/equipo/EquipoPage.tsx
//
// CRM08 · «Equipo»: las personas del despacho con su cara, cargo, departamento y cómo localizarlas (proyecto «CRM y
// Renta», plan para cerrar la distancia con los líderes, paso 1). Salen de Sumied y de la copia de Bitrix24 (solo
// lectura: aquí no se cambia nada de Bitrix24). Las desactivadas y las cuentas que no son personas se ven aparte, no se
// esconden (regla 7). En /conta/crm/equipo.
import { useMemo, useState } from 'react'
import { Building2, Camera, KeyRound, Mail, Phone, Search, Smartphone, Users } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { buscar, porDepartamento, resumenEquipo, vistoHace, type PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import './equipo.css'

export default function EquipoPage() {
  const { accountId: cuenta } = useCuentaConta()
  const q = useEquipo(cuenta)
  const [texto, setTexto] = useState('')
  const lista = useMemo(() => buscar(q.equipo, texto), [q.equipo, texto])
  const bloques = useMemo(() => porDepartamento(lista), [lista])
  const personas = q.equipo.filter((p) => p.grupo === 'equipo')

  return (
    <div className="eq">
      <header className="eq-cabecera">
        <div>
          <h1>Equipo</h1>
          <p>{q.isLoading ? 'Cargando el equipo…' : resumenEquipo(q.equipo)} Los datos llegan de Bitrix24 cada 5 minutos; aquí solo se leen.</p>
        </div>
        <label className="eq-buscar">
          <Search size={15} aria-hidden />
          <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre, cargo, departamento o teléfono" aria-label="Buscar en el equipo" />
        </label>
      </header>

      {q.isError && <p className="eq-error" role="alert">No se ha podido leer el equipo: {(q.error as Error).message}</p>}

      {!q.isLoading && personas.length > 0 && (
        <section className="eq-totales" aria-label="Resumen del equipo">
          <Total icono={<Users size={18} />} tono="azul" cifra={personas.length} texto="personas" />
          <Total icono={<Building2 size={18} />} tono="violeta" cifra={new Set(personas.map((p) => p.departamento_id).filter(Boolean)).size} texto="departamentos" />
          <Total icono={<KeyRound size={18} />} tono="verde" cifra={personas.filter((p) => p.con_acceso).length} texto="con acceso a Sumied" />
          <Total icono={<Camera size={18} />} tono="turquesa" cifra={personas.filter((p) => p.foto_ruta).length} texto="con foto" />
        </section>
      )}

      {!q.isLoading && !q.isError && q.equipo.length === 0 && (
        <div className="eq-vacio">
          <Users size={28} aria-hidden />
          <b>Aún no hay nadie en el equipo</b>
          <span>Las personas de Sumied salen aquí solas. Si la cuenta copia Bitrix24, sus usuarios llegan con foto, cargo y departamento en la próxima pasada (cada 5 minutos).</span>
        </div>
      )}
      {!q.isLoading && q.equipo.length > 0 && lista.length === 0 && (
        <div className="eq-vacio"><b>Nadie encaja con «{texto}»</b><span>Prueba con otra parte del nombre, el cargo o el departamento.</span></div>
      )}

      {bloques.map((b) => (
        <section key={b.id} className={`eq-bloque${b.id === 'desactivado' || b.id === 'sistema' ? ' eq-bloque-apagado' : ''}`} aria-label={b.titulo}>
          <h2 className="eq-bloque-titulo">{b.titulo} <span className="eq-num">{b.personas.length}</span></h2>
          <div className="eq-rejilla">{b.personas.map((p) => <Tarjeta key={p.clave} p={p} />)}</div>
        </section>
      ))}
    </div>
  )
}

function Total({ icono, tono, cifra, texto }: { icono: React.ReactNode; tono: string; cifra: number; texto: string }) {
  return <div className="eq-total"><span className={`eq-total-icono eq-i-${tono}`} aria-hidden>{icono}</span><div><b>{cifra.toLocaleString('es-ES')}</b><span>{texto}</span></div></div>
}

function Tarjeta({ p }: { p: PersonaEquipo }) {
  const visto = vistoHace(p.ultima_conexion)
  return (
    <article className="eq-tarjeta">
      <div className="eq-persona">
        <Cara persona={p} tam={52} titulo={false} />
        <div>
          <div className="eq-nombre">{p.nombre ?? 'Sin nombre'}</div>
          <div className="eq-cargo">{p.cargo ?? (p.grupo === 'sistema' ? 'Cuenta de un canal o de sistema' : 'Sin cargo en Bitrix24')}</div>
        </div>
      </div>
      <div className="eq-chips">
        {p.departamento && <span className="eq-chip eq-chip-dep"><Building2 size={12} aria-hidden />{p.departamento}</span>}
        {p.es_jefe && <span className="eq-chip eq-chip-jefe">Dirige el departamento</span>}
        {p.con_acceso
          ? <span className="eq-chip eq-chip-acceso"><KeyRound size={12} aria-hidden />Entra en Sumied</span>
          : <span className="eq-chip eq-chip-sin">Sin acceso a Sumied</span>}
      </div>
      {(p.telefono || p.movil || p.correo || visto) && (
        <div className="eq-datos">
          {p.telefono && <span className="eq-dato"><Phone size={14} aria-label="Teléfono" /><a href={`tel:${p.telefono.replace(/^ext\.\s*/, '')}`}>{p.telefono}</a></span>}
          {p.movil && <span className="eq-dato"><Smartphone size={14} aria-label="Móvil" /><a href={`tel:${p.movil}`}>{p.movil}</a></span>}
          {p.correo && <span className="eq-dato"><Mail size={14} aria-label="Correo" /><a href={`mailto:${p.correo}`}>{p.correo}</a></span>}
          {visto && <span className="eq-dato eq-dato-gris">{visto}</span>}
        </div>
      )}
    </article>
  )
}
