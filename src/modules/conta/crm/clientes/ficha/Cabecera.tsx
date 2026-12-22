// src/modules/conta/crm/clientes/ficha/Cabecera.tsx
//
// Ficha v4 · C v4.2, PR 1 (esqueleto). La cabecera de la columna izquierda (antes FD3, a lo ancho): quién es, su estado y
// qué le llevamos, con lo que ya hay en la base.
//   · nombre (hasta tres líneas, entero al pasar el ratón) y, debajo, el NIF con su botón de copiar («NIF … copiado»);
//   · forma jurídica, ciudad y «cliente desde». El CNAE no está en la base: no se pinta ni se inventa;
//   · un solo estado con su insignia (Suspendido, Activo · N urgentes, Activo · al día) y «…» con lo de siempre;
//   · los avatares del equipo (FD10), con «Contable · Nombre» al pasar el ratón y al enfocar, y «N servicios» como enlace;
//   · las cuatro cifras en una línea (Al mes, Debe, Plazo, Contacto), con el detalle en el tooltip;
//   · los accesos WhatsApp, Correo, Llamar y Nuevo, que hacen lo mismo que hacían.
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Ban, Copy, ExternalLink, Mail, MessageCircle, MoreHorizontal, Phone, Plus, SlidersHorizontal } from 'lucide-react'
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
import { cifraCompacta, correoDe, destinosWhatsApp, formaRedundante, nombreSinCorte, telefonoDe, type DestinoWhatsApp, type EstadoUnico, type PersonaContacto } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'
import { conversacionWhatsApp } from '@/modules/conta/crm/clientes/ficha/v4/listaDeOrigen'

/** Una de las cuatro cifras de la cabecera. */
export interface CifraCabecera { id: string; etiqueta: string; valor: string; tip: string; rojo?: boolean; vacia?: boolean; alPulsar?: () => void
  /** Una segunda línea, en rojo: lo vencido que no cabe en el valor («1 vencido»). */
  extra?: string
  /** Una segunda línea neutra: de dónde sale el valor («según contrato»). */
  pie?: string }

interface Props {
  ctx: ContextoFicha
  /** Ficha v4 · PR 2: las personas de contacto, para «¿A quién escribes por WhatsApp?» cuando hay más de un teléfono. */
  personas?: readonly PersonaContacto[]
  clave: DatosClave
  /** «Cliente desde mar 2021 (5 años)», ya redactado, o null. */
  desde: string | null
  responsable: string | null
  marcas: { soloRenta: boolean; porque: string | null; archivado: boolean }
  estado: EstadoUnico
  /** Lo que se ve al pulsar el estado: por qué tiene ese estado (FD3) o, si está suspendido, desde cuándo y cuánto debe. */
  detalleEstado: ReactNode
  cifras: CifraCabecera[]
  ir: (seccion: string) => void
  /** N y el «Nuevo»: abre el cuadro de escribir de Actividad. */
  alEscribir: () => void
  /** FD16 · Abre el cajón «Personalizar la ficha». Solo se pasa a quien administra el CRM. */
  alPersonalizar?: () => void
}

export function Cabecera({ ctx, personas = [], clave, desde, responsable, marcas, estado, detalleEstado, cifras, ir, alEscribir, alPersonalizar }: Props) {
  const avisar = useAviso()
  const [nuevo, setNuevo] = useState(false)
  const [aQuien, setAQuien] = useState(false)
  const [mas, setMas] = useState(false)
  const [verEstado, setVerEstado] = useState(false)
  const nombre = ctx.nombre
  const f = ctx.fiscal
  const forma = formaJuridica(f?.entity_kind)
  const servicios = ctx.resumen?.servicios ?? []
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
  // WhatsApp: a SU conversación de WhatsApp (la más reciente de sus fichas); si no tiene, a la Bandeja buscando su nombre.
  const [buscandoWa, setBuscandoWa] = useState(false)
  const destinos = destinosWhatsApp({ nombre, telefono }, personas)
  // A una persona de contacto: a la Bandeja buscando su número (su conversación es la de ese teléfono).
  const aDestino = (d: DestinoWhatsApp) => { setAQuien(false); if (d.delCliente) void abrirWhatsApp(); else navegar(rutaConta(`crm?bandeja=todas&busca=${encodeURIComponent(d.telefono)}`)) }
  const abrirWhatsApp = async () => {
    if (buscandoWa) return
    setBuscandoWa(true)
    try {
      const id = await conversacionWhatsApp(ctx.cuenta, ctx.datos.registros.map((r) => r.id))
      navegar(id ? rutaConta(`crm?conversacion=${encodeURIComponent(id)}`) : rutaConta(`crm?bandeja=todas&busca=${encodeURIComponent(nombre)}`))
    } catch (e) {
      avisar(`No se ha podido abrir su conversación: ${(e as Error).message}`, { mal: true })
    } finally { setBuscandoWa(false) }
  }
  const alta = desde ? `Cliente desde ${desde}` : ctx.datos.party?.created_at
    ? `En Sumied desde ${new Date(ctx.datos.party.created_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', month: 'long', year: 'numeric' })}` : null
  return (
    <header className="f4-cab" aria-label="Cabecera del cliente">
      <div className="f4-cab-id">
        <span className={`f4-avatar eq-cara-${colorDe(ctx.partyId)}`} aria-hidden>{iniciales(nombre)}</span>
        <div className="f4-cab-marcas">
          {marcas.soloRenta && <Chip tono="cielo" titulo={marcas.porque ?? undefined}>Solo renta</Chip>}
          {marcas.archivado && <Chip tono="gris">Archivado</Chip>}
        </div>
      </div>
      <h1 className="f4-nombre" title={nombre}>{nombreSinCorte(nombre)}</h1>
      <div className="f4-cab-linea">
        {clave.nif
          ? <span className="f4-nif">{clave.nif}<button type="button" className="f4-copiar" onClick={copiar} aria-label={`Copiar el NIF ${clave.nif}`} title="Copiar el NIF · C"><Copy size={12} aria-hidden /></button></span>
          : <button type="button" className="f4-enlace" onClick={() => ir('datos')}>Sin NIF · Añadir</button>}
        {lugar.map((p) => <span key={p} className="f4-sep">{p}</span>)}
      </div>
      {alta && <div className="f4-cab-linea f4-tenue">{alta}</div>}

      <div className="f4-cab-estado">
        <button type="button" className={`f4-estado f4-estado-${estado.tono}`} title={estado.detalle ?? 'Por qué tiene este estado'} aria-expanded={verEstado}
          aria-label={`Estado: ${estado.texto}. Ver por qué`} onClick={() => setVerEstado(!verEstado)}>
          {estado.tono === 'suspendido' ? <Ban size={12} aria-hidden /> : <span className="f4-punto" aria-hidden />}{estado.texto}
        </button>
        <div className="fc-menu f4-alder">
          <button type="button" className="f4-icono" aria-label="Más acciones" title="Más acciones" aria-expanded={mas} onClick={() => { setMas(!mas); setNuevo(false) }}><MoreHorizontal size={16} aria-hidden /></button>
          {mas && (
            <div className="fc-menu-lista f4-menu-der" role="menu">
              {alPersonalizar && <button role="menuitem" onClick={() => { setMas(false); alPersonalizar() }}><SlidersHorizontal size={13} aria-hidden />Personalizar ficha</button>}
              {clave.enlaceCrm && <a role="menuitem" href={clave.enlaceCrm} target="_blank" rel="noreferrer noopener"><ExternalLink size={13} aria-hidden />Abrir en Bitrix24</a>}
              <Link role="menuitem" to={rutaConta('crm/clientes/duplicados')}>Unir con…</Link>
            </div>
          )}
        </div>
      </div>

      {verEstado && <div className="f4-estado-pop" role="region" aria-label="Detalle del estado">{detalleEstado}</div>}

      <div className="f4-equipo">
        {pildoras.length > 0 && (
          <span className="f4-caras" role="list" aria-label="Quién lo lleva">
            {pildoras.map((p) => {
              const per = persona(p.userId)
              const quien = `${p.areas.join(', ')} · ${per?.nombre ?? 'Persona sin nombre'}`
              return (
                <button key={p.userId} type="button" role="listitem" className="f4-cara" title={quien} aria-label={quien} onClick={() => ir('responsables')}>
                  <Cara persona={per} nombre={per?.nombre ?? 'Persona sin nombre'} tam={22} titulo={false} />
                </button>
              )
            })}
          </span>
        )}
        {pildoras.length === 0 && !resp.isLoading && (responsable
          ? <span className="f4-cara-b24" title="Viene de Bitrix24; se cambia allí"><span className={`eq-cara eq-cara-${colorDe(responsable)} f4-cara-mini`} aria-hidden>{iniciales(responsable)}</span>{responsable}</span>
          : <button type="button" className="f4-enlace" onClick={() => ir('responsables')}>＋ Asignar responsable</button>)}
        {pildoras.length > 0 || responsable ? <span className="f4-sep-punto" aria-hidden>·</span> : null}
        <button type="button" className="f4-enlace" onClick={() => ir('contratado')} title={servicios.join(' · ') || undefined}>
          {servicios.length ? `${servicios.length} ${servicios.length === 1 ? 'servicio' : 'servicios'}` : '＋ Servicio'}
        </button>
      </div>

      <dl className="f4-cifras" aria-label="Cifras del cliente">
        {cifras.map((c) => {
          // Revisión 2 (D1) · Con céntimos, la cifra compacta («310 €») y el exacto en el title y en la etiqueta accesible.
          const corto = cifraCompacta(c.valor)
          const tip = corto !== c.valor ? `${c.valor} · ${c.tip}` : c.tip
          const dentro = <><dt>{c.etiqueta}</dt><dd className={`${c.rojo ? 'f4-rojo' : ''}${c.vacia ? ' f4-tenue' : ''}`}>{corto}</dd>{c.extra && <dd className="f4-cifra-extra">{c.extra}</dd>}{c.pie && <dd className="f4-cifra-pie">{c.pie}</dd>}</>
          return c.alPulsar
            ? <button key={c.id} type="button" className="f4-cifra" data-cifra={c.id} data-exacto={corto !== c.valor ? c.valor : undefined} title={tip} onClick={c.alPulsar} aria-label={`${c.etiqueta}: ${c.valor}${c.extra ? ` (${c.extra})` : ''}${c.pie ? ` (${c.pie})` : ''}. ${c.tip}`}>{dentro}</button>
            : <div key={c.id} className="f4-cifra" data-cifra={c.id} data-exacto={corto !== c.valor ? c.valor : undefined} title={tip}>{dentro}</div>
        })}
      </dl>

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
                  <button key={d.clave} role="menuitem" autoFocus={i === 0} className="f4-aquien-op" onClick={() => aDestino(d)}>
                    <span className="f4-aquien-av" aria-hidden>{iniciales(d.nombre)}</span>
                    <span className="f4-aquien-tx"><b>{d.nombre}</b><small>{d.papel} · {d.telefono}</small></span>
                    {i === 0 && <span className="f4-aquien-pref">{d.delCliente ? 'el de la ficha' : 'primero'}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : telefono
          ? <button type="button" className="f4-acceso" onClick={() => void abrirWhatsApp()} disabled={buscandoWa} title={`WhatsApp al ${telefono}: abre su conversación en la Bandeja`}><MessageCircle size={16} aria-hidden /><span className="f4-acceso-et">WhatsApp</span></button>
          : <span className="f4-acceso f4-acceso-sin" role="link" aria-disabled="true" title="No tiene teléfono apuntado: no se le puede escribir por WhatsApp"><MessageCircle size={16} aria-hidden /><span className="f4-acceso-et">WhatsApp</span></span>}
        {correo
          ? <a className="f4-acceso" href={`mailto:${correo}`} title={correo}><Mail size={16} aria-hidden /><span className="f4-acceso-et">Correo</span></a>
          : <span className="f4-acceso f4-acceso-sin" role="link" aria-disabled="true" title="No tiene correo apuntado"><Mail size={16} aria-hidden /><span className="f4-acceso-et">Correo</span></span>}
        {telefono
          ? <a className="f4-acceso" href={`tel:${telefono}`} title={telefono}><Phone size={16} aria-hidden /><span className="f4-acceso-et">Llamar</span></a>
          : <span className="f4-acceso f4-acceso-sin" role="link" aria-disabled="true" title="No tiene teléfono apuntado"><Phone size={16} aria-hidden /><span className="f4-acceso-et">Llamar</span></span>}
        <div className="fc-menu f4-acceso-caja">
          <button type="button" className="f4-acceso" aria-expanded={nuevo} onClick={() => { setNuevo(!nuevo); setMas(false) }} title="Nota · N"><Plus size={16} aria-hidden /><span className="f4-acceso-et">Nuevo</span></button>
          {nuevo && (
            <div className="fc-menu-lista f4-menu-der" role="menu">
              <button role="menuitem" onClick={() => { setNuevo(false); alEscribir() }}>Nota, llamada o tarea</button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
