// src/modules/conta/crm/clientes/ficha/v4/ContactosFicha.tsx
//
// Ficha v4 · Columna izquierda, bajo la cabecera: «Personas de contacto» (cada una en dos líneas: nombre y papel; debajo, el
// dato del canal con su icono en verde) y «Datos», con copiar en un clic y el aviso con contenido («NIF copiado»). Con los
// datos que ya existen (conta_crm_fuente y customer_fiscal, ya leídos por la ficha): aquí no se lee nada nuevo. Cambiar un
// dato sigue en «Más › Datos», como hoy.
import { useState } from 'react'
import { Copy, Mail, MessageCircle, Phone, Plus } from 'lucide-react'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import { useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import type { DatoLado, PersonaContacto } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'

const VISIBLES = 4

export function PersonasContacto({ personas, ir }: { personas: PersonaContacto[]; ir: (id: string) => void }) {
  const [todas, setTodas] = useState(false)
  const lista = todas ? personas : personas.slice(0, VISIBLES)
  return (
    <section className="f4-bloque" aria-labelledby="f4-personas-t">
      <header className="f4-bloque-cab">
        <h2 id="f4-personas-t">Personas de contacto</h2>
        {personas.length > 0 && <span className="f4-cuenta">{personas.length}</span>}
        <button type="button" className="f4-icono f4-alder" onClick={() => ir('personas')} aria-label="Añadir o cambiar personas" title="Añadir o cambiar personas"><Plus size={15} aria-hidden /></button>
      </header>
      {personas.length === 0 && <p className="f4-tenue f4-vacio">Sin personas de contacto en Bitrix24, GoCardless ni DiezREC.</p>}
      <ul className="f4-personas">
        {lista.map((p) => (
          <li key={p.clave} className="f4-persona">
            <span className={`eq-cara eq-cara-${colorDe(p.clave)} f4-persona-cara`} aria-hidden>{iniciales(p.nombre)}</span>
            <div className="f4-persona-texto">
              <div className="f4-persona-l1"><b title={p.nombre}>{p.nombre}</b><span className="f4-tenue" title={p.papel}>{p.papel}</span></div>
              <div className="f4-persona-l2" title={p.correo && p.canal === 'telefono' ? `Correo: ${p.correo}` : undefined}>
                {p.dato ? <>{p.dato}{p.canal === 'telefono' ? <MessageCircle size={13} className="f4-canal" aria-label="Tiene teléfono" /> : <Mail size={13} className="f4-canal" aria-label="Tiene correo" />}</>
                  : <span className="f4-tenue">Sin teléfono ni correo</span>}
              </div>
            </div>
            <span className="f4-persona-acciones">
              {p.telefono && <a className="f4-icono" href={`tel:${p.telefono}`} aria-label={`Llamar a ${p.nombre}`} title={`Llamar · ${p.telefono}`}><Phone size={14} aria-hidden /></a>}
              {p.correo && <a className="f4-icono" href={`mailto:${p.correo}`} aria-label={`Escribir un correo a ${p.nombre}`} title={`Correo · ${p.correo}`}><Mail size={14} aria-hidden /></a>}
            </span>
          </li>
        ))}
      </ul>
      {personas.length > VISIBLES && (
        <button type="button" className="f4-enlace" onClick={() => setTodas(!todas)}>{todas ? 'Ver menos' : `Ver las ${personas.length}`}</button>
      )}
    </section>
  )
}

export function DatosLado({ datos, ir }: { datos: DatoLado[]; ir: (id: string) => void }) {
  const avisar = useAviso()
  const [vacios, setVacios] = useState(false)
  const [resto, setResto] = useState(false)
  const visibles = (xs: DatoLado[]) => (vacios ? xs : xs.filter((d) => d.valor))
  const principales = visibles(datos.filter((d) => d.principal))
  const demas = visibles(datos.filter((d) => !d.principal))
  const lista = resto ? [...principales, ...demas] : principales
  const nVacios = datos.length - datos.filter((d) => d.valor).length
  const copiar = (d: DatoLado) => {
    if (!d.valor) { ir('datos'); return }
    void navigator.clipboard?.writeText(d.valor).then(() => avisar(`${d.etiqueta} copiado`), () => avisar(`No se ha podido copiar: ${d.etiqueta.toLowerCase()}.`, { mal: true }))
  }
  const titulo = (d: DatoLado) => (d.valor ? `Copiar ${d.etiqueta.toLowerCase()}${d.fuente ? ` · de: ${d.fuente}` : ''}` : 'Añadir en Más › Datos')
  return (
    <section className="f4-bloque" aria-label="Datos del cliente">
      <header className="f4-bloque-cab">
        <h2 id="f4-datos-t">Datos</h2>
        {nVacios > 0 && <button type="button" className="f4-enlace-tenue f4-alder" aria-pressed={vacios} onClick={() => setVacios(!vacios)}>{vacios ? 'Ocultar vacíos' : 'Mostrar vacíos'}</button>}
      </header>
      <dl className="f4-datos">
        {lista.map((d) => (
          <div key={d.id} className="f4-dato" data-dato={d.id}>
            <dt>{d.etiqueta}</dt>
            <dd>
              <button type="button" className="f4-dato-valor" onClick={() => copiar(d)} title={titulo(d)}>
                <span className={!d.valor ? 'f4-tenue' : d.rojo ? 'f4-rojo' : ''}>{d.valor ?? 'Sin dato · Añadir'}</span>
                {d.valor && <Copy size={12} className="f4-dato-copiar" aria-hidden />}
              </button>
            </dd>
          </div>
        ))}
      </dl>
      {/* Revisión 2 (20/12) · Los dos enlaces en una fila, con aire entre ellos (f4-datos-enlaces). */}
      <div className="f4-datos-enlaces">
        {demas.length > 0 && <button type="button" className="f4-enlace" aria-expanded={resto} onClick={() => setResto(!resto)}>{resto ? 'Ver menos datos' : `Ver los ${demas.length} datos`}</button>}
        <button type="button" className="f4-enlace" onClick={() => ir('datos')}>Cambiar un dato</button>
      </div>
    </section>
  )
}
