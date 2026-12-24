// src/modules/conta/crm/embudos/clientes/Plantillas.tsx
//
// EMB9 · Embudos › Plantillas: los documentos del despacho (la hoja de encargo, una carta…), con huecos que se rellenan desde cada ficha. La
// lista y el editor de una, con cómo queda al lado. Las cambia un administrador; las usa cualquiera, desde Documentos de una ficha.
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import type { Hacer } from '../PanelEmbudo'
import * as api from './api'
import FirmaDeEmpresa from './FirmaDeEmpresa'
import { DE_SERIE, huecosDe, huecosMal, rellenar, type EmpresaDoc, type FirmaEmpresa, type HojaDoc, type Plantilla, type PresupuestoDoc } from './documento'
import type { Campo } from './modelo'
import VistaDocumento from './VistaDocumento'

interface Props { cuenta: string; objetoId: string; esAdmin: boolean; /** 'lista', 'nueva', 'nueva-0' (de serie) o el id de la que se edita. */ cual: string; abrir: (cual: string | null) => void; hacer: Hacer; ocupado: boolean }

export default function Plantillas(p: Props) {
  const { cuenta, cual, abrir } = p
  const plantillasQ = useQuery({ queryKey: ['crm', cuenta, 'documento-plantillas'], queryFn: () => api.leerPlantillasDoc(cuenta) })
  const camposQ = useQuery({ queryKey: ['crm', cuenta, 'formularios-campos', p.objetoId], queryFn: () => api.leerCampos(cuenta, p.objetoId) })
  const empresasQ = useQuery({ queryKey: ['crm', cuenta, 'documento-empresas'], queryFn: () => api.leerEmpresasDoc(cuenta), staleTime: 60_000 })
  const firmasQ = useQuery({ queryKey: ['crm', cuenta, 'documento-firmas'], queryFn: () => api.leerFirmasEmpresa(cuenta) })
  const fallo = plantillasQ.error ?? camposQ.error ?? empresasQ.error ?? firmasQ.error
  if (fallo) return <div className="tar crm-cuerpo"><div className="tar-aviso" data-tono="falta" role="alert">{fallo.message}</div><button type="button" className="tar-boton" onClick={() => abrir(null)}>Volver</button></div>
  if (!plantillasQ.data || !camposQ.data || !empresasQ.data || !firmasQ.data) return <p className="tar-gris" style={{ padding: 24 }}>Abriendo las plantillas…</p>
  const releer = async () => { await plantillasQ.refetch() }
  const x = plantillasQ.data.find((y) => y.id === cual) ?? null, serie = /^nueva-(\d)$/.exec(cual)
  if (p.esAdmin && (x || cual.startsWith('nueva'))) return <Editor key={cual} {...p} x={x} serie={serie ? DE_SERIE[Number(serie[1])] ?? null : null} campos={camposQ.data} empresas={empresasQ.data} releer={releer} />
  return <Lista {...p} plantillas={plantillasQ.data} empresas={empresasQ.data} firmas={firmasQ.data} releerFirmas={async () => { await firmasQ.refetch() }} />
}

function Lista({ esAdmin, abrir, hacer, ocupado, plantillas, empresas, firmas, releerFirmas }: Props & { plantillas: Plantilla[]; empresas: EmpresaDoc[]; firmas: (FirmaEmpresa & { company_id: string })[]; releerFirmas: () => Promise<void> }) {
  const libres = DE_SERIE.map((s, i) => ({ ...s, i })).filter((s) => !plantillas.some((x) => x.nombre === s.nombre))
  return (
    <div className="ede">
      <header className="cln-cab">
        <div className="cln-cab-linea">
          <button type="button" className="tar-icono tf-cuadro" aria-label="Volver a Embudos" title="Volver a Embudos" onClick={() => abrir(null)}><ArrowLeft size={17} /></button>
          <h1 className="for-titulo">Plantillas de documento</h1>
          {esAdmin && <button type="button" className="tar-boton principal" onClick={() => abrir('nueva')}><Plus size={15} aria-hidden />Nueva plantilla</button>}
        </div>
      </header>
      {!plantillas.length && <section className="cln-tarjeta for-vacio"><h2>Escribe el documento una vez</h2>
        <p>Pon huecos donde va el nombre, el NIF o el presupuesto. Desde cada ficha sale relleno, en PDF, y listo para mandar a firmar.</p>
        {!esAdmin && <p className="tar-gris">Las crea un administrador del despacho.</p>}</section>}
      {plantillas.length > 0 && <ul className="for-lista">
        {plantillas.map((x) => (
          <li key={x.id} className="cln-tarjeta"><div className="for-cab"><div><h2>{x.nombre}</h2><p className="tar-gris">Cambiada el {new Date(x.cambiado_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}. Se usa desde Documentos, en cada ficha.</p></div>
            {esAdmin && <button type="button" className="tar-boton" aria-label={`Editar ${x.nombre}`} onClick={() => abrir(x.id)}>Editar</button>}</div></li>
        ))}
      </ul>}
      {esAdmin && libres.length > 0 && <section className="doc-serie" aria-label="Para empezar"><h2>Para empezar</h2>
        <ul className="for-lista">{libres.map((s) => (
          <li key={s.nombre} className="cln-tarjeta"><div className="for-cab"><div><h3>{s.nombre}</h3><p className="tar-gris">{s.que} Repásala antes de usarla: el texto es tuyo.</p></div>
            <button type="button" className="tar-boton" aria-label={`Partir de ${s.nombre}`} onClick={() => abrir(`nueva-${s.i}`)}>Partir de esta</button></div></li>))}</ul></section>}
      {empresas.length > 0 && <section className="doc-serie" aria-label="Quién firma por tu empresa"><h2>Quién firma por tu empresa</h2>
        <p className="tar-gris">Sale en el cuadro de firmas, en todos los documentos que lo lleven. El logo, el color y los datos son los de Ajustes, en Tu empresa.</p>
        <ul className="for-lista">{empresas.map((e) => <FirmaDeEmpresa key={e.id} empresa={{ id: e.id, nombre: e.trade_name || e.legal_name }} firma={firmas.find((f) => f.company_id === e.id) ?? null} esAdmin={esAdmin} hacer={hacer} ocupado={ocupado} releer={releerFirmas} />)}</ul></section>}
    </div>
  )
}

const EJEMPLO: PresupuestoDoc = { concepto: 'Asesoría mensual y alta', importe_cent: 14_520, lineas: [
  { nombre: 'Asesoría mensual', detalle: 'IVA, IRPF y consultas', cantidad: 1, precio_cent: 6_000, con_iva: false, iva: 21, descuento: 0, periodo: 'mes' }, { nombre: 'Alta', detalle: 'En Hacienda y en la Seguridad Social', cantidad: 1, precio_cent: 6_000, con_iva: false, iva: 21, descuento: 0, periodo: 'vez' }] }

function Editor({ cuenta, abrir, hacer, ocupado, x, serie, campos, empresas, releer }: Props & { empresas: EmpresaDoc[]; x: Plantilla | null; serie: (typeof DE_SERIE)[number] | null; campos: Campo[]; releer: () => Promise<void> }) {
  const [inicial] = useState({ nombre: x?.nombre ?? serie?.nombre ?? '', cuerpo: x?.cuerpo ?? serie?.cuerpo ?? '' })
  const [b, setB] = useState(inicial)
  const [aviso, setAviso] = useState<string | null>(null)
  const [saliendo, setSaliendo] = useState(false)
  const [quitando, setQuitando] = useState(false)
  const caja = useRef<HTMLTextAreaElement>(null)
  const cambiado = b !== inicial, huecos = huecosDe(campos)
  const poner = (c: Partial<typeof b>) => { setB({ ...b, ...c }); setAviso(null); setSaliendo(false) }
  // La vista enseña el nombre de cada hueco, entre corchetes, y un presupuesto de ejemplo.
  const vista = rellenar(b.cuerpo, Object.fromEntries(huecos.map((h) => [h.clave, `[${h.nombre}]`])), campos).texto

  const membreteQ = useQuery({ queryKey: ['crm', cuenta, 'documento-membrete', empresas[0]?.id], queryFn: () => api.leerMembrete(cuenta, empresas[0]), enabled: empresas.length > 0 })
  const hoja: HojaDoc | null = membreteQ.data ? { membrete: membreteQ.data, cliente: { nombre: '[Nombre del cliente]', nif: '[NIF]', lineas: ['[Dirección]'] }, presupuesto: EJEMPLO, fecha: '[Hoy]', pie: `${b.nombre || 'Documento'} de [Nombre del cliente]` } : null

  /** Mete el hueco donde está el cursor; las tablas y las firmas van solas en su línea. */
  const meter = (clave: string) => {
    const c = caja.current, a = c?.selectionStart ?? b.cuerpo.length, z = c?.selectionEnd ?? a
    const antes = b.cuerpo.slice(0, a), tras = b.cuerpo.slice(z)
    const que = ['presupuesto', 'trabajos', 'firmas'].includes(clave) ? `${antes && !antes.endsWith('\n') ? '\n' : ''}{${clave}}${tras.startsWith('\n') ? '' : '\n'}` : `{${clave}}`
    poner({ cuerpo: antes + que + tras })
    requestAnimationFrame(() => { c?.focus(); c?.setSelectionRange(a + que.length, a + que.length) })
  }
  const guardar = () => {
    if (!b.nombre.trim()) return setAviso('Ponle un nombre a la plantilla.')
    if (!b.cuerpo.trim()) return setAviso('Escribe el texto del documento.')
    const mal = huecosMal(b.cuerpo, campos)
    if (mal.length) return setAviso(`Hay un hueco que no existe: ${mal.map((m) => `{${m}}`).join(', ')}. Bórralo o elige uno de la lista.`)
    void hacer(async () => { await api.guardarPlantillaDoc(cuenta, { ...(x && { id: x.id }), nombre: b.nombre.trim(), cuerpo: b.cuerpo }); await releer(); return x ? `«${b.nombre.trim()}» guardada.` : `«${b.nombre.trim()}» creada. Se usa desde Documentos, en cada ficha.` })
      .then((ok) => { if (ok) abrir('lista') })
  }
  const quitar = () => void hacer(async () => { await api.guardarPlantillaDoc(cuenta, { id: x!.id, quitar: true }); await releer(); return `«${x!.nombre}» se ha quitado. Los documentos ya hechos siguen en cada ficha.` }).then((ok) => { if (ok) abrir('lista'); else setQuitando(false) })

  return (
    <div className="ede">
      <header className="cln-cab">
        <div className="cln-cab-linea">
          <button type="button" className="tar-icono tf-cuadro" aria-label="Volver a Plantillas" title="Volver a Plantillas" onClick={() => (cambiado ? setSaliendo(true) : abrir('lista'))}><ArrowLeft size={17} /></button>
          <input className="ede-nombre" autoFocus={!b.nombre} value={b.nombre} maxLength={120} aria-label="Nombre de la plantilla" placeholder="Nombre de la plantilla, por ejemplo Hoja de encargo" onChange={(e) => poner({ nombre: e.target.value })} />
          {x && <button type="button" className="tar-boton" onClick={() => setQuitando(true)}><Trash2 size={14} aria-hidden />Quitar la plantilla</button>}
          <button type="button" className="tar-boton principal" disabled={ocupado || (!!x && !cambiado)} onClick={guardar}>{ocupado ? 'Guardando…' : x ? 'Guardar cambios' : 'Crear plantilla'}</button>
        </div>
        {saliendo && <div className="tar-aviso" data-tono="duda" role="alert"><span>Hay cambios sin guardar.</span><button type="button" className="tar-boton" onClick={() => abrir('lista')}>Salir sin guardar</button><button type="button" className="tar-boton" onClick={() => setSaliendo(false)}>Seguir aquí</button></div>}
        {quitando && x && <div className="tar-aviso" data-tono="duda" role="alert"><span>«{x.nombre}» deja de salir en las fichas. Los documentos ya hechos siguen.</span><button type="button" className="tar-boton" disabled={ocupado} onClick={quitar}>Sí, quitarla</button><button type="button" className="tar-boton" onClick={() => setQuitando(false)}>No</button></div>}
        {aviso && <div className="tar-aviso" data-tono="falta" role="alert">{aviso}</div>}
      </header>
      <div className="doc-dos">
        <section className="cln-tarjeta" aria-label="El texto">
          <div className="doc-barra"><h2>El texto</h2>
            <select className="tar-select" aria-label="Poner un hueco" value="" onChange={(e) => meter(e.target.value)}><option value="" disabled>Poner un hueco…</option>
              {([['cliente', 'Del cliente'], ['despacho', 'De tu despacho']] as const).map(([de, n]) => <optgroup key={de} label={n}>{huecos.filter((h) => h.de === de).map((h) => <option key={h.clave} value={h.clave}>{h.nombre}</option>)}</optgroup>)}</select></div>
          <textarea ref={caja} className="tar-input doc-texto" aria-label="Texto del documento" maxLength={60000} value={b.cuerpo} onChange={(e) => poner({ cuerpo: e.target.value })} />
          <p className="tar-gris">Empieza una línea con «# » para el título, «## » para un apartado y «- » para un punto. Una fila de tabla se escribe «| Trabajo | En qué consiste |», y lo que va entre ** y ** sale en negrita.</p>
        </section>
        <section className="cln-tarjeta" aria-label="Cómo queda"><h2>Cómo queda</h2>{membreteQ.isError ? <p className="tar-error" role="alert">{membreteQ.error.message}</p> : hoja ? <VistaDocumento texto={vista} hoja={hoja} /> : <p className="tar-gris">Preparando tu hoja…</p>}</section>
      </div>
    </div>
  )
}
