// src/marca/EntrarDespacho.tsx
//
// Usuarios y entrada (Julio, 05/12) · La entrada de un despacho como la «Identificación de entrada en el sistema» de
// ERP10 (captura 20:13, maqueta 18a2): fecha y hora de entrada, y «Entrada como usuario» con el número o el nombre del
// usuario y su clave. El despacho sale de su dirección (qbo.sumied.com) o, en app.sumied.com, del último recordado en
// este ordenador. Lo que añade Sumied: el enlace o QR de primera entrada (?e=…), «¿No sabes tu despacho?» y «Entrar con
// correo» para quien entra como hasta hoy.
//
// La comprobación es de la función de borde conta-entrar (bloqueo, el mismo mensaje siempre). Aquí solo se pone la
// sesión que devuelve y se mira la cuenta como en la entrada con correo (check-account-status). La contraseña la pone el
// administrador en Administración › Usuarios (Julio, 05/12 00:22): se entra directo, sin «Activa tu cuenta».

import './tema.css'
import './entrar-despacho.css'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { rpcSinTipar } from '../lib/rpcSinTipar'
import { checkAccountStatus } from '../services/accountStatusService'
import { normalizarDireccion, porQueNoValeLaDireccion } from '../../supabase/functions/_shared/despacho.ts'
import { despachoDeEstaEntrada } from './despachoEntrada'

const CLAVE_DESPACHO = 'sumied.despacho'
const CLAVE_USUARIO = 'sumied.despacho.usuario'

function leer(k: string): string | null { try { return window.localStorage.getItem(k) } catch { return null } }
function guardar(k: string, v: string | null): void { try { if (v === null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v) } catch { /* sin almacenamiento */ } }

interface Respuesta { ok: boolean; mensaje?: string; sesion?: { access_token: string; refresh_token: string }; numero?: number; despacho?: { direccion: string; nombre: string } | null }

async function llamar(cuerpo: Record<string, unknown>): Promise<Respuesta> {
  if (!supabase) return { ok: false, mensaje: 'No hay conexión con el servidor.' }
  const { data, error } = await supabase.functions.invoke('conta-entrar', { body: cuerpo })
  if (error) return { ok: false, mensaje: 'No se ha podido entrar. Comprueba la conexión y vuelve a probar.' }
  return data as Respuesta
}

export default function EntrarDespacho() {
  const navigate = useNavigate()
  const inicial = despachoDeEstaEntrada(typeof window !== 'undefined' ? window.location.hostname : '', leer(CLAVE_DESPACHO))
  const [direccion, setDireccion] = useState<string>(inicial.direccion ?? '')
  const [leido, setLeido] = useState<{ direccion: string; nombre: string | null } | null>(null)
  const [usuario, setUsuario] = useState<string>(leer(CLAVE_USUARIO) ?? '')
  const [clave, setClave] = useState('')
  const [modo, setModo] = useState<'entrar' | 'olvido'>('entrar')
  const [correo, setCorreo] = useState('')
  const [fallo, setFallo] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const ahora = new Date()

  // El nombre del despacho, para que se vea dónde se entra.
  const dNorm = normalizarDireccion(direccion)
  const nombreDespacho = leido && leido.direccion === dNorm ? leido.nombre : null
  useEffect(() => {
    if (!dNorm || porQueNoValeLaDireccion(dNorm)) return
    let vivo = true
    const t = setTimeout(() => {
      void rpcSinTipar<{ nombre?: string } | null>('conta_despacho_por_direccion', { p_direccion: dNorm })
        .then((data) => { if (vivo) setLeido({ direccion: dNorm, nombre: data?.nombre ?? null }) })
        .catch(() => { if (vivo) setLeido({ direccion: dNorm, nombre: null }) })
    }, 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [dNorm])

  async function terminar(r: Respuesta) {
    if (!r.ok || !r.sesion || !supabase) { setFallo(r.mensaje ?? 'No se ha podido entrar.'); setClave(''); setEnviando(false); return }
    if (r.despacho?.direccion) guardar(CLAVE_DESPACHO, r.despacho.direccion)
    if (r.numero) guardar(CLAVE_USUARIO, String(r.numero))
    const { error } = await supabase.auth.setSession(r.sesion)
    if (error) { setFallo('No se ha podido abrir la sesión. Vuelve a probar.'); setEnviando(false); return }
    try {
      const estado = await checkAccountStatus()
      if (estado.status === 'ok') { navigate('/conta/inicio', { replace: true }); return }
      await supabase.auth.signOut()
      setFallo(estado.message ?? 'Tu acceso no está disponible. Habla con el administrador de tu despacho.')
    } catch {
      await supabase.auth.signOut()
      setFallo('No se ha podido comprobar tu cuenta. Vuelve a intentarlo en unos segundos.')
    }
    setEnviando(false)
  }

  // El enlace o QR de primera entrada: ?e=<código>.
  useEffect(() => {
    const codigo = new URLSearchParams(window.location.search).get('e')
    if (!codigo) return
    window.history.replaceState(null, '', window.location.pathname)
    void Promise.resolve().then(() => { setEnviando(true); return llamar({ accion: 'enlace', codigo }) }).then(terminar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setFallo(null)
    const d = normalizarDireccion(direccion)
    if (!d) { setFallo('Escribe la dirección de tu despacho.'); return }
    const porque = porQueNoValeLaDireccion(d)
    if (porque) { setFallo(porque); return }
    if (!usuario.trim()) { setFallo('Escribe tu número o tu nombre de usuario.'); return }
    if (!clave) { setFallo('Escribe tu clave.'); return }
    setEnviando(true)
    await terminar(await llamar({ accion: 'entrar', direccion: d, usuario: usuario.trim(), clave }))
  }

  async function pedirDespacho(e: FormEvent) {
    e.preventDefault()
    setFallo(null)
    const c = correo.trim().toLowerCase()
    if (!c.includes('@')) { setFallo('Escribe tu correo.'); return }
    setEnviando(true)
    const r = await llamar({ accion: 'olvide_despacho', correo: c })
    setEnviando(false)
    if (r.mensaje && r.ok) setHecho(`${r.mensaje} Mira también en el correo no deseado.`)
    else setFallo(r.mensaje ?? 'No se ha podido pedir.')
  }

  return (
    <div className="ed-fondo">
      <div className="ed-ventana" role="dialog" aria-label="Identificación de entrada en el sistema">
        <div className="ed-titulo">Identificación de entrada en el sistema</div>
        {modo === 'entrar' ? (
          <form className="ed-cuerpo" onSubmit={entrar} noValidate>
            <fieldset className="ed-grupo"><legend>Despacho</legend>
              {inicial.fija
                ? <div className="ed-despacho"><strong>{nombreDespacho ?? direccion}</strong><span>{direccion}.sumied.com</span></div>
                : <label className="ed-campo">Dirección de tu despacho
                    <span className="ed-dir"><input value={direccion} onChange={(e) => setDireccion(e.target.value)} placeholder="qbo" autoCapitalize="off" autoCorrect="off" spellCheck={false} disabled={enviando} /><span>.sumied.com</span></span>
                    {nombreDespacho && <span className="ed-nombre">{nombreDespacho}</span>}
                  </label>}
            </fieldset>
            <fieldset className="ed-grupo"><legend>Fecha y hora de entrada</legend>
              <div className="ed-fila">
                <label className="ed-campo">Fecha<input value={ahora.toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' })} readOnly /></label>
                <label className="ed-campo">Hora<input value={ahora.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })} readOnly /></label>
              </div>
            </fieldset>
            <fieldset className="ed-grupo"><legend>Entrada como usuario</legend>
              <div className="ed-fila">
                <label className="ed-campo ed-ancho">Número o nombre de usuario<input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="username" disabled={enviando} /></label>
                <label className="ed-campo">Contraseña<input type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" disabled={enviando} /></label>
              </div>
            </fieldset>
            {fallo && <div className="ed-fallo" role="alert">{fallo}</div>}
            <div className="ed-pie">
              <button type="button" className="ed-enlace" onClick={() => { setModo('olvido'); setFallo(null) }}>¿No sabes tu despacho?</button>
              <button type="button" className="ed-enlace" onClick={() => navigate('/login?correo=1')}>Entrar con correo</button>
              <button type="submit" className="ed-boton" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
            </div>
          </form>
        ) : (
          <form className="ed-cuerpo" onSubmit={pedirDespacho} noValidate>
            <p>Escribe el correo que tiene tu usuario y te mandamos la dirección de tu despacho y tu número. La clave no va en el correo.</p>
            <label className="ed-campo ed-ancho">Correo<input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="email" disabled={enviando || !!hecho} /></label>
            {fallo && <div className="ed-fallo" role="alert">{fallo}</div>}
            {hecho && <div className="ed-hecho" role="status">{hecho}</div>}
            <div className="ed-pie">
              <button type="button" className="ed-enlace" onClick={() => { setModo('entrar'); setHecho(null); setFallo(null) }}>Volver a entrar</button>
              {!hecho && <button type="submit" className="ed-boton" disabled={enviando}>{enviando ? 'Pidiendo…' : 'Mandármelo'}</button>}
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
