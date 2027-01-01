// src/modules/conta/crm/clientes/ficha/Cabecera.tsx
//
// La cabecera de la ficha, a todo lo ancho: quién es (nombre, estado, NIF con copiar, ciudad, quién lo lleva y desde cuándo),
// los accesos WhatsApp, Correo, Llamar y Nuevo, y las cifras. El CNAE no está en la base: no se pinta ni se inventa.
// Lo que solo pinta (IdentidadCliente, CifrasCliente) está en v4/PiezasCabecera.tsx para poder usarlo en otro sitio.
import { telefonoBonito, telefonoParaLlamar } from '@/modules/conta/crm/modelo'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Copy, Mail, MessageCircle, Phone, Plus } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { iniciales } from '@/modules/conta/crm/equipo/modelo'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import { useResponsables } from '@/modules/conta/crm/clientes/ficha/useResponsables'
import { pildorasCabecera } from '@/modules/conta/crm/clientes/ficha/modeloResponsables'
import type { DatosClave } from '@/modules/conta/crm/clientes/ficha/modelo'
import { formaJuridica } from '@/modules/conta/crm/clientes/ficha/modeloCabecera'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { CifrasCliente, IdentidadCliente, type CifraCabecera } from '@/modules/conta/crm/clientes/ficha/v4/PiezasCabecera'
import { correoDe, destinosWhatsApp, formaRedundante, telefonoDe, type DestinoWhatsApp, type EstadoUnico, type PersonaContacto } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'
import { EntrarEnSuContabilidad } from '@/modules/conta/fichaCliente/EntrarEnSuContabilidad'
import { conversacionDe } from '@/modules/conta/crm/whatsapp/api'
import { conversacionWhatsApp } from '@/modules/conta/crm/clientes/ficha/v4/listaDeOrigen'

interface Props {
  ctx: ContextoFicha
  /** Ficha v4 · PR 2: las personas de contacto, para «¿A quién escribes por WhatsApp?» cuando hay más de un teléfono. */
  personas?: readonly PersonaContacto[]
  clave: DatosClave
  /** «Cliente desde mar 2021 (5 años)», ya redactado, o null. */
  desde: string | null
  responsable: string | null
  marcas: { soloRenta: boolean; porque: string | null }
  estado: EstadoUnico
  /** Lo que se ve al pulsar el estado: por qué tiene ese estado (FD3) o, si está suspendido, desde cuándo y cuánto debe. */
  detalleEstado: ReactNode
  cifras: CifraCabecera[]
  ir: (seccion: string) => void
  /** N y el «Nuevo»: abre el cuadro de escribir de Actividad. */
  alEscribir: () => void
  /** WAPL · Lo mismo, en WhatsApp y a ese teléfono. */
  alEscribirWa: (telefono: string) => void
}

export function Cabecera({ ctx, personas = [], clave, desde, responsable, marcas, estado, detalleEstado, cifras, ir, alEscribir, alEscribirWa }: Props) {
  const avisar = useAviso()
  const [nuevo, setNuevo] = useState(false)
  const [aQuien, setAQuien] = useState(false)
  const [verEstado, setVerEstado] = useState(false)
  const nombre = ctx.nombre
  const f = ctx.fiscal
  const forma = formaJuridica(f?.entity_kind)
  const copiar = () => {
    const n = clave.nif
    if (!n) return
    void navigator.clipboard?.writeText(n).then(() => avisar(`NIF ${n} copiado`), () => avisar('No se ha podido copiar el NIF.', { mal: true }))
  }
  const resp = useResponsables(ctx.cuenta, ctx.partyId)
  const { persona } = useEquipo(ctx.cuenta)
  const pildoras = pildorasCabecera(resp.data ?? [])
  // La forma jurídica no se repite si el nombre ya la dice («…, S.L.»).
  const lugar = [formaRedundante(nombre) ? null : forma, f?.fiscal_city].filter((x): x is string => !!x)
  // Teléfono y correo, de la MISMA fuente que «Datos» (regla 30): los fiscales y, si no hay, los de su ficha del CRM.
  const telefono = telefonoDe(ctx.fiscal, clave)
  const correo = correoDe(ctx.fiscal, clave)
  const navegar = useNavigate()
  // WhatsApp: a SU conversación de WhatsApp (la más reciente de sus fichas); si no tiene, a escribirle.
  const [buscandoWa, setBuscandoWa] = useState(false)
  const destinos = destinosWhatsApp({ nombre, telefono }, personas)
  // WAPL · Si con ese teléfono no hay conversación, se escribe desde aquí mismo.
  const abrirWhatsApp = async (d: Pick<DestinoWhatsApp, 'telefono' | 'delCliente'>) => {
    setAQuien(false)
    if (buscandoWa) return
    setBuscandoWa(true)
    try {
      const id = (d.delCliente ? await conversacionWhatsApp(ctx.cuenta, ctx.datos.registros.map((r) => r.id)) : null) ?? (await conversacionDe(ctx.cuenta, d.telefono))?.id
      if (id) navegar(rutaConta(`crm?conversacion=${encodeURIComponent(id)}`)); else alEscribirWa(d.telefono)
    } catch (e) {
      avisar(`No se ha podido abrir su conversación: ${(e as Error).message}`, { mal: true })
    } finally { setBuscandoWa(false) }
  }
  const alta = desde ? `Cliente desde ${desde}` : ctx.datos.party?.created_at
    ? `En Sumied desde ${new Date(ctx.datos.party.created_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', month: 'long', year: 'numeric' })}` : null
  const lleva = pildoras.map((p) => ({ id: p.userId, areas: p.areas.join(', '), per: persona(p.userId) }))
  return (
    <header className="f4-cab" aria-label="Cabecera del cliente">
      <div className="f4-cab-arriba">
        <IdentidadCliente id={ctx.partyId} nombre={nombre} estado={estado} verEstado={verEstado} alVerEstado={() => setVerEstado(!verEstado)}
          marcas={marcas.soloRenta && <Chip tono="cielo" titulo={marcas.porque ?? undefined}>Solo renta</Chip>}>
          {clave.nif
            ? <span className="f4-nif">{clave.nif}<button type="button" className="f4-copiar" onClick={copiar} aria-label={`Copiar el NIF ${clave.nif}`} title="Copiar el NIF · C"><Copy size={13} aria-hidden /></button></span>
            : <button type="button" className="f4-enlace" onClick={() => ir('datos')}>Sin NIF · Añadir</button>}
          {lleva.length > 0 ? (
            <span className="f4-equipo">Lo lleva
              <span className="f4-caras" role="list" aria-label="Quién lo lleva">
                {lleva.map((x) => {
                  const quien = `${x.areas} · ${x.per?.nombre ?? 'Persona sin nombre'}`
                  return (
                    <button key={x.id} type="button" role="listitem" className="f4-cara" title={quien} aria-label={quien} onClick={() => ir('responsables')}>
                      <Cara persona={x.per} nombre={x.per?.nombre ?? 'Persona sin nombre'} tam={22} titulo={false} />
                    </button>
                  )
                })}
              </span>
              {lleva.length === 1 && <button type="button" className="f4-enlace-tenue" onClick={() => ir('responsables')}>{lleva[0].per?.nombre ?? 'Persona sin nombre'}</button>}
            </span>
          ) : !resp.isLoading && (responsable
            ? <span title="Viene de Bitrix24; se cambia allí">Lo lleva {responsable}</span>
            : <button type="button" className="f4-enlace" onClick={() => ir('responsables')}>Asignar responsable</button>)}
          {lugar.map((p) => <span key={p}>{p}</span>)}
          {alta && <span>{alta}</span>}
        </IdentidadCliente>
        <div className="f4-accesos">
          {/* Sin el dato, el acceso sale apagado y dice por qué (no desaparece: los cuatro siempre en su sitio). */}
          {destinos.length > 1 ? (
            <div className="fc-menu f4-acceso-caja">
              <button type="button" className="f4-acceso" aria-expanded={aQuien} aria-haspopup="menu" onClick={() => { setAQuien(!aQuien); setNuevo(false) }} disabled={buscandoWa}
                title={`WhatsApp: ${destinos.length} teléfonos, elige a quién`}><MessageCircle size={16} aria-hidden /><span className="f4-acceso-et">WhatsApp</span></button>
              {aQuien && (
                <div className="fc-menu-lista f4-aquien" role="menu" aria-label="¿A quién escribes por WhatsApp?" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setAQuien(false) } }}>
                  <p className="f4-aquien-t">¿A quién escribes por WhatsApp?</p>
                  {destinos.map((d, i) => (
                    <button key={d.clave} role="menuitem" autoFocus={i === 0} className="f4-aquien-op" onClick={() => void abrirWhatsApp(d)}>
                      <span className="f4-aquien-av" aria-hidden>{iniciales(d.nombre)}</span>
                      <span className="f4-aquien-tx"><b>{d.nombre}</b><small>{d.papel} · {d.telefono}</small></span>
                      {i === 0 && <span className="f4-aquien-pref">{d.delCliente ? 'el de la ficha' : 'primero'}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : telefono
            ? <button type="button" className="f4-acceso" onClick={() => void abrirWhatsApp({ telefono, delCliente: true })} disabled={buscandoWa} title={`WhatsApp al ${telefonoBonito(telefono)}: abre su conversación`}><MessageCircle size={16} aria-hidden /><span className="f4-acceso-et">WhatsApp</span></button>
            : <span className="f4-acceso f4-acceso-sin" role="link" aria-disabled="true" title="No tiene teléfono apuntado: no se le puede escribir por WhatsApp"><MessageCircle size={16} aria-hidden /><span className="f4-acceso-et">WhatsApp</span></span>}
          {correo
            ? <a className="f4-acceso" href={`mailto:${correo}`} title={correo}><Mail size={16} aria-hidden /><span className="f4-acceso-et">Correo</span></a>
            : <span className="f4-acceso f4-acceso-sin" role="link" aria-disabled="true" title="No tiene correo apuntado"><Mail size={16} aria-hidden /><span className="f4-acceso-et">Correo</span></span>}
          {telefono
            ? <a className="f4-acceso" href={telefonoParaLlamar(telefono)} title={telefonoBonito(telefono)}><Phone size={16} aria-hidden /><span className="f4-acceso-et">Llamar</span></a>
            : <span className="f4-acceso f4-acceso-sin" role="link" aria-disabled="true" title="No tiene teléfono apuntado"><Phone size={16} aria-hidden /><span className="f4-acceso-et">Llamar</span></span>}
          <EntrarEnSuContabilidad cuenta={ctx.cuenta} partyId={ctx.partyId} />
          <div className="fc-menu f4-acceso-caja">
            <button type="button" className="f4-acceso" aria-expanded={nuevo} onClick={() => { setNuevo(!nuevo); setAQuien(false) }} title="Nota · N"><Plus size={16} aria-hidden /><span className="f4-acceso-et">Nuevo</span></button>
            {nuevo && (
              <div className="fc-menu-lista f4-menu-der" role="menu">
                <button role="menuitem" onClick={() => { setNuevo(false); alEscribir() }}>Nota, llamada o tarea</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {verEstado && <div className="f4-estado-pop" role="region" aria-label="Detalle del estado">{detalleEstado}</div>}
      <CifrasCliente cifras={cifras} />
    </header>
  )
}
