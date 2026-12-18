// src/modules/conta/crm/clientes/ficha/Cabecera.tsx
//
// FD3 · La cabecera de la ficha (definición §4.0): quién es, qué le llevamos y quién del despacho lo lleva.
// NIF copiable que confirma, forma jurídica en español, chips de servicios y (FD10) quién lo lleva: hasta 4 píldoras con cara
// y área; sin responsables en Sumied, el de Bitrix24 como píldora con su origen.
// Lo que la base aún no tiene (actividad, CNAE, alta de la actividad, forma exacta) no se pinta ni se inventa.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, Mail, MessageCircle, MoreHorizontal, Phone, Plus, SlidersHorizontal } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import { useResponsables } from '@/modules/conta/crm/clientes/ficha/useResponsables'
import { pildorasCabecera } from '@/modules/conta/crm/clientes/ficha/modeloResponsables'
import type { DatosClave } from '@/modules/conta/crm/clientes/ficha/modelo'
import { formaJuridica } from '@/modules/conta/crm/clientes/ficha/modeloCabecera'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

interface Props {
  ctx: ContextoFicha
  clave: DatosClave
  /** «Cliente desde mar 2021 (5 años)», ya redactado, o null. */
  desde: string | null
  responsable: string | null
  marcas: { soloRenta: boolean; porque: string | null; archivado: boolean }
  ir: (seccion: string) => void
  /** FD16 · Abre el cajón «Personalizar la ficha». Solo se pasa a quien administra el CRM. */
  alPersonalizar?: () => void
}

export function Cabecera({ ctx, clave, desde, responsable, marcas, ir, alPersonalizar }: Props) {
  const avisar = useAviso()
  const [nuevo, setNuevo] = useState(false)
  const [mas, setMas] = useState(false)
  const nombre = ctx.nombre
  const f = ctx.fiscal
  const forma = formaJuridica(f?.entity_kind)
  const servicios = ctx.resumen?.servicios ?? []
  const copiar = () => {
    const n = clave.nif
    if (!n) return
    void navigator.clipboard?.writeText(n)
    avisar(`NIF ${n} copiado`)
  }
  const resp = useResponsables(ctx.cuenta, ctx.partyId)
  const { persona } = useEquipo(ctx.cuenta)
  const pildoras = pildorasCabecera(resp.data ?? [])
  const irAResponsables = () => {
    const el = document.getElementById('fc-responsables')
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.focus({ preventScroll: true })
  }
  const partes = [forma, f?.fiscal_city].filter((x): x is string => !!x)
  return (
    <header className="fc-cab">
      <span className={`eq-cara eq-cara-${colorDe(ctx.partyId)} fc-cara`} aria-hidden>{iniciales(nombre)}</span>
      <div className="fc-cab-texto">
        <div className="fc-cab-nombre">
          <h1 className="fc-nombre">{nombre}</h1>
          {marcas.soloRenta && <Chip tono="cielo" titulo={marcas.porque ?? undefined}>Solo renta</Chip>}
          {marcas.archivado && <Chip tono="gris">Archivado</Chip>}
        </div>
        <div className="fc-cab-linea">
          {clave.nif
            ? <button type="button" className="cl-nif fc-copiar" title="Copiar el NIF" onClick={copiar}>{clave.nif}</button>
            : <button type="button" className="fc-sin-nif" onClick={() => ir('datos')}>Sin NIF · Añadir</button>}
          {partes.map((p) => <span key={p} className="fc-tenue fc-cab-sep">{p}</span>)}
          <span className="fc-tenue fc-cab-sep">{desde ? <>Cliente desde <b>{desde}</b></> : <>En Sumied desde {ctx.datos.party?.created_at ? new Date(ctx.datos.party.created_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', month: 'long', year: 'numeric' }) : 'fecha sin dato'}</>}</span>
        </div>
        <div className="fc-chips">
          {servicios.length > 0
            ? servicios.map((s) => <button key={s} type="button" className="fc-chip-boton" onClick={() => ir('contratado')}><Chip tono="azul">{s}</Chip></button>)
            : <button type="button" className="fc-chip-boton" onClick={() => ir('contratado')}><Chip tono="gris">Sin servicios contratados · ＋ Servicio</Chip></button>}
          {pildoras.length > 0 && pildoras.map((p) => {
            const per = persona(p.userId)
            return <button key={p.userId} type="button" className="fc-pildora fc-pildora-boton" title="Quién lo lleva" onClick={irAResponsables}>
              <Cara persona={per} nombre={per?.nombre ?? 'Persona sin nombre'} tam={20} titulo={false} />{per?.nombre ?? 'Persona sin nombre'}<span className="fc-tenue">{p.areas.join(', ')}</span></button>
          })}
          {pildoras.length === 0 && !resp.isLoading && (responsable
            ? <span className="fc-pildora" title="Viene de Bitrix24; se cambia allí"><span className={`eq-cara eq-cara-${colorDe(responsable)} fc-pildora-cara`} aria-hidden>{iniciales(responsable)}</span>{responsable}<span className="fc-tenue">Bitrix24</span></span>
            : <button type="button" className="fc-pildora fc-pildora-vacia fc-pildora-boton" onClick={irAResponsables}>＋ Asignar responsable</button>)}
        </div>
      </div>
      <div className="fc-cab-botones">
        <Link className="eq-boton" to={rutaConta('crm')} title="Los WhatsApp se envían desde la Bandeja"><MessageCircle size={14} aria-hidden />WhatsApp</Link>
        {clave.correos[0] && <a className="eq-boton" href={`mailto:${clave.correos[0]}`}><Mail size={14} aria-hidden />Correo</a>}
        {clave.telefonos[0] && <a className="eq-boton" href={`tel:${clave.telefonos[0]}`}><Phone size={14} aria-hidden />Llamar</a>}
        {alPersonalizar && <button type="button" className="eq-boton" onClick={alPersonalizar} title="Elige qué secciones salen en esta ficha, en qué orden y cuáles van plegadas"><SlidersHorizontal size={14} aria-hidden />Personalizar</button>}
        <div className="fc-menu">
          <button className="eq-boton eq-boton-principal" aria-expanded={nuevo} onClick={() => { setNuevo(!nuevo); setMas(false) }}><Plus size={14} aria-hidden />Nuevo</button>
          {nuevo && (
            <div className="fc-menu-lista" role="menu">
              <button role="menuitem" onClick={() => { setNuevo(false); ir('actividad') }}>Nota, llamada o tarea</button>
            </div>
          )}
        </div>
        <div className="fc-menu">
          <button className="eq-boton" aria-label="Más acciones" aria-expanded={mas} onClick={() => { setMas(!mas); setNuevo(false) }}><MoreHorizontal size={14} aria-hidden /></button>
          {mas && (
            <div className="fc-menu-lista" role="menu">
              {clave.enlaceCrm && <a role="menuitem" href={clave.enlaceCrm} target="_blank" rel="noreferrer noopener"><ExternalLink size={13} aria-hidden />Abrir en Bitrix24</a>}
              <Link role="menuitem" to={rutaConta('crm/clientes/duplicados')}>Unir con…</Link>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
