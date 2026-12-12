// src/modules/conta/crm/equipo/PanelPersona.tsx
//
// CRM10 · La ficha completa de una persona del equipo (Julio, 12/12: «al pinchar se debería desplegar y ver todos los
// datos»). A la derecha en ordenador; a pantalla entera en el móvil. Todo lo que se sabe de ella: foto grande, cargo,
// departamento y quién lo dirige, compañeros, cómo localizarla, si entra en Sumied y su última conexión en Bitrix24.
// Solo lectura: lo de Bitrix24 no se cambia aquí. Esc o la X lo cierran.
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Building2, Clock, Crown, Hash, KeyRound, Mail, Phone, Smartphone, Users, X } from 'lucide-react'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import { companeros, vistoHace, type PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { Atributo, Chip } from '@/modules/conta/crm/piel/Piel'
import { useForma } from '@/modules/conta/crm/piel/forma'

export default function PanelPersona({ p, equipo, alCerrar, alAbrir }: {
  p: PersonaEquipo; equipo: readonly PersonaEquipo[]; alCerrar: () => void; alAbrir: (clave: string) => void
}) {
  const [forma] = useForma()
  const cerrar = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    cerrar.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [alCerrar])

  const { jefe, otros } = companeros(equipo, p)
  const visto = vistoHace(p.ultima_conexion)
  const tel = p.telefono?.replace(/^ext\.\s*/, '') ?? null

  // CRM10b · Fuera de la ventana del marco (en el body), para quedar por encima de su barra; con los tokens y la piel del CRM.
  return createPortal(
    <div className="cx"><div className="crm-piel crm-flotante" data-tema={forma.tema} data-densidad={forma.densidad}>
    <div className="eq-velo" onClick={alCerrar}>
      <aside className="eq-panel" role="dialog" aria-modal="true" aria-label={`Ficha de ${p.nombre ?? 'la persona'}`} onClick={(e) => e.stopPropagation()}>
        <button ref={cerrar} className="eq-panel-cerrar" onClick={alCerrar} aria-label="Cerrar la ficha"><X size={18} /></button>

        <header className="eq-panel-cabeza">
          <Cara persona={p} tam={88} titulo={false} />
          <h2>{p.nombre ?? 'Sin nombre'}</h2>
          <div className="eq-cargo">{p.cargo ?? (p.grupo === 'sistema' ? 'Cuenta de un canal o de sistema' : 'Sin cargo en Bitrix24')}</div>
          <div className="eq-panel-chips">
            {p.departamento && <Chip tono="violeta" icono={Building2}>{p.departamento}</Chip>}
            {p.es_jefe && <Chip tono="ambar" icono={Crown}>Dirige el departamento</Chip>}
            {p.con_acceso ? <Chip tono="verde" icono={KeyRound}>Entra en Sumied</Chip> : <Chip tono="gris">Sin acceso a Sumied</Chip>}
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

        <section className="eq-panel-bloque" aria-label="Contacto">
          <h3>Contacto</h3>
          <div className="crm-attrs">
            <Atributo icono={Mail} nombre="Correo">{p.correo ? <a href={`mailto:${p.correo}`}>{p.correo}</a> : <span className="eq-nada">Sin correo</span>}</Atributo>
            <Atributo icono={Phone} nombre="Teléfono">{p.telefono ? <a href={`tel:${tel}`}>{p.telefono}</a> : <span className="eq-nada">Sin teléfono ni extensión</span>}</Atributo>
            <Atributo icono={Smartphone} nombre="Móvil">{p.movil ? <a href={`tel:${p.movil}`}>{p.movil}</a> : <span className="eq-nada">Sin móvil</span>}</Atributo>
          </div>
        </section>

        <section className="eq-panel-bloque" aria-label="En el despacho">
          <h3>En el despacho</h3>
          <div className="crm-attrs">
            <Atributo icono={Building2} nombre="Departamento">{p.departamento ?? <span className="eq-nada">Sin departamento</span>}</Atributo>
            {p.departamento && (
              <Atributo icono={Crown} nombre="Lo dirige">
                {p.es_jefe ? 'Lo dirige esta persona' : jefe
                  ? <button className="eq-persona-mini" onClick={() => alAbrir(jefe.clave)}><Cara persona={jefe} tam={20} titulo={false} />{jefe.nombre}</button>
                  : <span className="eq-nada">Sin responsable en Bitrix24</span>}
              </Atributo>
            )}
            <Atributo icono={KeyRound} nombre="Acceso">{p.con_acceso ? 'Tiene usuario en Sumied' : 'Solo está en Bitrix24: no tiene usuario en Sumied'}</Atributo>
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

        <section className="eq-panel-bloque" aria-label="Bitrix24">
          <h3>Bitrix24</h3>
          <div className="crm-attrs">
            <Atributo icono={Clock} nombre="Última conexión">{visto ?? <span className="eq-nada">Sin conexión registrada</span>}</Atributo>
            {p.bitrix_id && <Atributo icono={Hash} nombre="Número de usuario">Usuario {p.bitrix_id} de Bitrix24</Atributo>}
          </div>
          <p className="eq-nota">Estos datos llegan de Bitrix24 cada 5 minutos y aquí solo se leen. Para cambiarlos, se cambian en Bitrix24.</p>
        </section>
      </aside>
    </div>
    </div></div>,
    document.body,
  )
}
