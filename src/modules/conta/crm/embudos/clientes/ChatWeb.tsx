// src/modules/conta/crm/embudos/clientes/ChatWeb.tsx
//
// CHW1 · Embudos › Chat web: el chat que el despacho pone en su web. Quien escribe entra como ficha en el paso elegido y como conversación en la
// Bandeja, donde se le contesta. Lo cambia y lo enciende un administrador; el código lo copia cualquiera.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Copy, ExternalLink, Inbox, Trash2 } from 'lucide-react'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import { rutaConta } from '@/config/navegacion'
import type { Hacer } from '../PanelEmbudo'
import * as api from './api'
import { chatDe, chatNuevo, codigoChat, faltaEnChat, paraGuardarChat, urlChat, type BorradorChat, type ChatWeb as Chat } from './chatWeb'
import type { PasoDestino } from './Formularios'
import Horario from './Horario'
import type { EmpresaCobro } from './presupuesto'

interface Props {
  cuenta: string; esAdmin: boolean; personas: PersonaChat[]; pasos: readonly PasoDestino[]
  /** 'ver', 'nuevo' o el id del que se edita. */
  cual: string; abrir: (cual: string | null) => void; hacer: Hacer; ocupado: boolean
}

export default function ChatWeb(p: Props) {
  const chatsQ = useQuery({ queryKey: ['crm', p.cuenta, 'chats-web'], queryFn: () => api.leerChatsWeb(p.cuenta) })
  const empresasQ = useQuery({ queryKey: ['crm', p.cuenta, 'presupuesto-formas'], queryFn: () => api.leerFormas(p.cuenta), staleTime: 60_000 })
  const fallo = chatsQ.error ?? empresasQ.error
  if (fallo) return <div className="tar crm-cuerpo"><div className="tar-aviso" data-tono="falta" role="alert">{fallo.message}</div><button type="button" className="tar-boton" onClick={() => p.abrir(null)}>Volver</button></div>
  if (!chatsQ.data || !empresasQ.data || !p.pasos.length) return <p className="tar-gris" style={{ padding: 24 }}>Abriendo el chat…</p>
  const releer = async () => { await chatsQ.refetch() }
  const c = chatsQ.data.find((x) => x.id === p.cual) ?? null
  if (p.esAdmin && (p.cual === 'nuevo' || c)) return <Editor key={p.cual} {...p} c={c} empresas={empresasQ.data} releer={releer} />
  return <Ver {...p} chats={chatsQ.data} empresas={empresasQ.data} releer={releer} />
}

function Ver({ cuenta, esAdmin, personas, pasos, abrir, hacer, ocupado, chats, empresas, releer }: Props & { chats: Chat[]; empresas: EmpresaCobro[]; releer: () => Promise<void> }) {
  const origen = window.location.origin
  const copiar = (texto: string, dicho: string) => void hacer(async () => {
    try { await navigator.clipboard.writeText(texto) } catch { throw new Error('El navegador no ha dejado copiarlo. Selecciónalo y cópialo a mano.') }
    return dicho
  })
  return (
    <div className="ede">
      <header className="cln-cab"><div className="cln-cab-linea">
        <button type="button" className="tar-icono tf-cuadro" aria-label="Volver a Embudos" title="Volver a Embudos" onClick={() => abrir(null)}><ArrowLeft size={17} /></button>
        <h1 className="for-titulo">Chat web</h1>
        {chats.length > 0 && <Link className="tar-boton" to={rutaConta('crm?canal=web')}><Inbox size={14} aria-hidden />Ver las conversaciones</Link>}
      </div></header>
      {!chats.length && (
        <section className="cln-tarjeta for-vacio"><h2>Que te escriban desde tu web</h2>
          <p>Un globo abajo a la derecha de tu web. Quien escribe entra solo en el embudo, tú contestas desde Conversaciones y lo lee sin salir de la página. Si se va, le sigues por correo.</p>
          {esAdmin ? <button type="button" className="tar-boton principal" onClick={() => abrir('nuevo')}>Preparar el chat</button> : <p className="tar-gris">Lo prepara un administrador del despacho.</p>}</section>
      )}
      <ul className="for-lista">{chats.map((c) => {
        const paso = pasos.find((x) => x.id === c.paso_id), quien = personas.find((x) => x.user_id === c.responsable_id)?.nombre, codigo = codigoChat(origen, c.token)
        return (
          <li key={c.id} className="cln-tarjeta" data-apagada={!c.activo}>
            <div className="for-cab">
              <div><h2>{empresas.find((e) => e.id === c.empresa_id)?.nombre ?? 'Tu empresa'}</h2>
                <p className="tar-gris">{c.activo ? (c.abierto ? 'Encendido, y ahora hay alguien' : 'Encendido, ahora fuera de horas') : 'Apagado'} · {c.visitas ? `${c.visitas === 1 ? 'Ha escrito 1 persona' : `Han escrito ${c.visitas} personas`}, la última el ${new Date(c.ultima_at!).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}` : 'Aún no ha escrito nadie'}</p></div>
              {esAdmin && <input type="checkbox" role="switch" className="ede-switch" aria-label="Chat encendido" title={c.activo ? 'Encendido' : 'Apagado'} checked={c.activo} disabled={ocupado}
                onChange={(e) => { const activo = e.target.checked; void hacer(async () => { await api.guardarChatWeb(cuenta, paraGuardarChat({ ...chatDe(c), activo }, () => c.embudo_id)); await releer(); return activo ? 'Chat encendido. Sale en tu web en cuanto pegues el código.' : 'Chat apagado: el globo ya no sale en tu web.' }) }} />}
            </div>
            <p>{paso ? <>Quien escribe va a «{paso.nombre}», de {paso.embudo}{quien ? `, y lo atiende ${quien}` : ''}.</> : <span className="ede-ojo">El paso al que iba ya no está. Edítalo y elige otro.</span>}</p>
            <div className="for-codigo"><p>Pega esto una vez en tu web, antes de <code>&lt;/body&gt;</code>. Si la web te la lleva otra persona, mándaselo tal cual:</p>
              <textarea readOnly className="tar-input" rows={2} aria-label="Código para la web" value={codigo} onFocus={(e) => e.target.select()} /></div>
            <div className="for-botones">
              <button type="button" className="tar-boton" onClick={() => copiar(codigo, 'Código copiado.')}><Copy size={14} aria-hidden />Copiar el código</button>
              {c.activo && <a className="tar-boton" href={urlChat(origen, c.token)} target="_blank" rel="noopener"><ExternalLink size={14} aria-hidden />Probarlo</a>}
              {esAdmin && <button type="button" className="tar-boton" onClick={() => abrir(c.id)}>Editar</button>}
            </div>
          </li>
        )
      })}</ul>
    </div>
  )
}

function Editor({ cuenta, personas, pasos, abrir, hacer, ocupado, c, empresas, releer }: Props & { c: Chat | null; empresas: EmpresaCobro[]; releer: () => Promise<void> }) {
  const [inicial] = useState<BorradorChat>(() => (c ? chatDe(c) : chatNuevo(empresas[0]?.id ?? '', pasos[0].id)))
  const [b, setB] = useState(inicial)
  const [aviso, setAviso] = useState<string | null>(null)
  const [saliendo, setSaliendo] = useState(false)
  const [quitando, setQuitando] = useState(false)
  const cambiado = b !== inicial, embudos = [...new Map(pasos.map((x) => [x.embudo_id, x.embudo]))]
  const poner = (x: Partial<BorradorChat>) => { setB({ ...b, ...x }); setAviso(null); setSaliendo(false) }
  const guardar = () => {
    const mal = faltaEnChat(b)
    if (mal) return setAviso(mal)
    void hacer(async () => {
      await api.guardarChatWeb(cuenta, paraGuardarChat(b, (x) => pasos.find((y) => y.id === x)?.embudo_id ?? null)); await releer()
      return c ? 'Chat guardado.' : 'Chat preparado y apagado. Enciéndelo cuando quieras y pega el código en tu web.'
    }).then((ok) => { if (ok) abrir('ver') })
  }
  const quitar = () => void hacer(async () => { await api.guardarChatWeb(cuenta, { id: c!.id, quitar: true }); await releer(); return 'Chat quitado de tu web. Las conversaciones siguen en Conversaciones.' }).then((ok) => { if (ok) abrir('ver'); else setQuitando(false) })
  return (
    <div className="ede">
      <header className="cln-cab"><div className="cln-cab-linea">
        <button type="button" className="tar-icono tf-cuadro" aria-label="Volver al chat" title="Volver al chat" onClick={() => (cambiado ? setSaliendo(true) : abrir('ver'))}><ArrowLeft size={17} /></button>
        <h1 className="for-titulo">{c ? 'Editar el chat' : 'Preparar el chat'}</h1>
        {c && <button type="button" className="tar-boton" onClick={() => setQuitando(true)}><Trash2 size={14} aria-hidden />Quitar el chat</button>}
        <button type="button" className="tar-boton principal" disabled={ocupado || (!!c && !cambiado)} onClick={guardar}>{ocupado ? 'Guardando…' : c ? 'Guardar cambios' : 'Crear el chat'}</button></div>
        {saliendo && <div className="tar-aviso" data-tono="duda" role="alert"><span>Hay cambios sin guardar.</span><button type="button" className="tar-boton" onClick={() => abrir('ver')}>Salir sin guardar</button><button type="button" className="tar-boton" onClick={() => setSaliendo(false)}>Seguir aquí</button></div>}
        {quitando && c && <div className="tar-aviso" data-tono="duda" role="alert"><span>El globo deja de salir en tu web. Las conversaciones siguen.</span><button type="button" className="tar-boton" disabled={ocupado} onClick={quitar}>Sí, quitarlo</button><button type="button" className="tar-boton" onClick={() => setQuitando(false)}>No</button></div>}
        {aviso && <div className="tar-aviso" data-tono="falta" role="alert">{aviso}</div>}</header>
      <div className="ede-tres for-tres">
        <section className="cln-tarjeta" aria-label="Lo que ve quien entra"><h2>Lo que ve quien entra</h2>
          <label className="tn-campo"><span>Título</span><input className="tar-input" value={b.titulo} maxLength={60} onChange={(e) => poner({ titulo: e.target.value })} /></label>
          <label className="tn-campo"><span>Saludo</span><textarea className="tar-input" rows={3} maxLength={300} value={b.saludo} onChange={(e) => poner({ saludo: e.target.value })} /></label>
          <label className="tn-campo"><span>Fuera de horas</span><textarea className="tar-input" rows={3} maxLength={300} value={b.fuera} onChange={(e) => poner({ fuera: e.target.value })} /></label>
          <label className="tn-campo"><span>Tu política de privacidad</span><input className="tar-input" type="url" value={b.privacidad} maxLength={300} placeholder="https://tuweb.es/privacidad" onChange={(e) => poner({ privacidad: e.target.value })} /></label>
          {empresas.length > 1 && <label className="tn-campo"><span>De qué empresa es la web</span><select className="tar-select" value={b.empresa_id} onChange={(e) => poner({ empresa_id: e.target.value })}>{empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></label>}
        </section>
        <section className="cln-tarjeta" aria-label="Cuándo hay alguien"><h2>Cuándo hay alguien</h2>
          <Horario horario={b.horario} alCambiar={(horario) => poner({ horario })} />
          <p className="tar-gris">Fuera de esas horas y en festivo también pueden escribir: les dice lo de «Fuera de horas».</p>
        </section>
        <section className="cln-tarjeta" aria-label="Quién lo atiende"><h2>Quién lo atiende</h2>
          <label className="tn-campo"><span>La ficha va a</span><select className="tar-select" value={pasos.some((x) => x.id === b.paso_id) ? b.paso_id : ''} onChange={(e) => poner({ paso_id: e.target.value })}><option value="" disabled>Elegir paso</option>
            {embudos.map(([id, n]) => <optgroup key={id} label={n}>{pasos.filter((x) => x.embudo_id === id).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</optgroup>)}</select></label>
          <label className="tn-campo"><span>La lleva</span><select className="tar-select" value={b.responsable_id ?? ''} onChange={(e) => poner({ responsable_id: e.target.value || null })}><option value="">Nadie todavía</option>{personas.map((x) => <option key={x.user_id} value={x.user_id}>{x.nombre}</option>)}</select></label>
          <ul className="for-pasa"><li>Pide el nombre, un correo o teléfono y que acepte que trates sus datos.</li><li>Si ya tiene ficha en ese embudo, va a la suya. Si no, se crea.</li><li>Avisa a quien la lleva. Si no hay nadie, a ti.</li><li>Nada se contesta solo.</li></ul>
        </section>
      </div>
    </div>
  )
}
