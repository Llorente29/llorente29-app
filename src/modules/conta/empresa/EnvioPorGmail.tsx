// src/modules/conta/empresa/EnvioPorGmail.tsx
//
// R23s · El Gmail de la empresa, dentro de «Envío de facturas a clientes» (Ajustes › Ejercicio). Tres estados, cada uno
// con su frase y su botón:
//   · sin conectar: «Conectar con Google». Sumied pide un único permiso, enviar correo; no lee el correo. Si Julio aún no
//     ha dado de alta Sumied en Google, el botón no va y se dice qué falta;
//   · conectado: desde qué dirección sale (la de la cuenta o una de sus «Enviar como») y el correo de prueba para
//     comprobarlo; ya comprobado, «Conectado con Google · sale desde … · Cambiar · Desconectar»;
//   · hay que volver a conectar: Google ha retirado el permiso o ha caducado. No sale nada hasta entonces.
// La vuelta de Google (/correo/google/vuelta) trae aquí google_code y google_state, y se termina la conexión al abrir.
// En pantalla, palabras de la calle: conectar, sale desde, respuestas, desconectar.
// A16 · Conectado, además, el nombre que ve el cliente como remitente (vacío: el de la empresa), con quién y cuándo.

import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Resultado } from '@/modules/conta/empresa/campos'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { NOMBRE_REMITENTE_MAX, revisarNombreRemitente } from '@/modules/conta/empresa/nombreRemitente'
import {
  CLAVE_VUELTA_GOOGLE, comprobarDesdeGmail, gmail, guardarNombreRemitente, PARAM_GOOGLE_CODIGO, PARAM_GOOGLE_ERROR, PARAM_GOOGLE_ESTADO, type AjusteEnvio,
} from '@/modules/conta/services/enviarFacturasService'

const NO_VERIFICADA = 'Al entrar, Google puede avisar de que «Google no ha verificado esta aplicación»: es normal mientras Google revisa Sumied. Pulsa «Configuración avanzada» y después «Ir a Sumied».'

function Sobre() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M4 7l8 6 8-6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** A16 · «Nombre que verá el cliente como remitente»: solo el nombre visible en «De»; la factura y el texto del correo
 *  siguen con el de la empresa. */
function NombreRemitente({ companyId, a, quien, alCambiar }: { companyId: string; a: AjusteEnvio; quien: string | null; alCambiar: () => void }) {
  const g = a.gmail
  const guardado = g.nombreRemitente ?? ''
  const [escrito, setEscrito] = useState<string | null>(null)
  const valor = escrito ?? guardado
  const revisado = revisarNombreRemitente(valor)
  const cambiado = revisado.ok && (revisado.nombre ?? '') !== guardado
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)

  async function guardar() {
    setOcupado(true); setHecho(null); setFallo(null)
    try { setHecho((await guardarNombreRemitente(companyId, valor, quien)).frase); setEscrito(null); alCambiar() }
    catch (e) { setFallo(e instanceof Error ? e.message : String(e)) }
    finally { setOcupado(false) }
  }

  const visto = revisado.ok ? revisado.nombre : null
  return (
    <div className="a16-nombre" data-prueba="gmail-nombre">
      <div className="cx-campo">
        <label htmlFor="a16-nombre">Nombre que verá el cliente como remitente</label>
        <div className="r23s-fila">
          <input id="a16-nombre" className="cx-input" type="text" value={valor} maxLength={NOMBRE_REMITENTE_MAX + 20} autoComplete="organization"
            onChange={(e) => { setEscrito(e.target.value); setHecho(null); setFallo(null) }} disabled={ocupado} aria-invalid={!revisado.ok}
            aria-describedby="a16-nombre-ayuda" data-prueba="gmail-nombre-campo" />
          <button type="button" className="cx-boton" disabled={ocupado || !cambiado} onClick={() => { void guardar() }} data-prueba="gmail-nombre-guardar">Guardar</button>
        </div>
      </div>
      <p id="a16-nombre-ayuda" className="r23s-nota">Si lo dejas vacío, sale el nombre de la empresa.</p>
      {!revisado.ok && <p className="r23s-nota cxt-ambar" role="alert">{revisado.porque}</p>}
      {visto && g.desde && (
        <p className="a16-asi" data-prueba="gmail-nombre-asi">Así lo verá el cliente: <strong>{visto}</strong> <span>&lt;{g.desde}&gt;</span></p>
      )}
      {g.nombreRemitenteAt && !escrito && (
        <p className="r23s-nota">Cambiado el {fechaLarga(g.nombreRemitenteAt.slice(0, 10))}{g.nombreRemitentePor ? ` (${g.nombreRemitentePor})` : ''}.</p>
      )}
      <Resultado hecho={hecho} fallo={fallo} />
    </div>
  )
}

export function EnvioPorGmail({ companyId, a, quien, alCambiar }: { companyId: string; a: AjusteEnvio; quien: string | null; alCambiar: () => void }) {
  const location = useLocation()
  const navigate = useNavigate()
  const g = a.gmail
  const [alta, setAlta] = useState<{ ok: boolean; texto: string } | null>(null)
  // Lo escrito; null: aún nada, se enseña la dirección guardada.
  const [escrito, setDesde] = useState<string | null>(null)
  const desde = escrito ?? g.desde ?? ''
  const [cambiando, setCambiando] = useState(false)
  const [desconectando, setDesconectando] = useState(false)
  // Lo que trae la dirección al volver de Google (se lee una vez, al abrir).
  const [vuelta] = useState(() => {
    const q = new URLSearchParams(location.search)
    const code = q.get(PARAM_GOOGLE_CODIGO), state = q.get(PARAM_GOOGLE_ESTADO), error = q.get(PARAM_GOOGLE_ERROR)
    if (!code && !error) return null
    return error || !code || !state ? { vale: false as const } : { vale: true as const, code, state }
  })
  const [ocupado, setOcupado] = useState(vuelta?.vale === true)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(vuelta && !vuelta.vale ? 'No has aceptado en Google: no ha cambiado nada. Vuelve a pulsar «Conectar con Google» cuando quieras.' : null)
  const vueltaHecha = useRef(false)

  // ¿Está Sumied dado de alta en Google? Sin eso, «Conectar con Google» no puede ir.
  useEffect(() => {
    let vivo = true
    gmail('estado', { empresa: companyId }).then((r) => { if (vivo) setAlta(r.ok ? { ok: r.alta === true, texto: '' } : { ok: false, texto: r.texto }) })
    return () => { vivo = false }
  }, [companyId])

  // La vuelta de Google: se termina la conexión una vez y se quitan los parámetros de la dirección.
  useEffect(() => {
    if (!vuelta || vueltaHecha.current) return
    vueltaHecha.current = true
    const q = new URLSearchParams(location.search)
    q.delete(PARAM_GOOGLE_CODIGO); q.delete(PARAM_GOOGLE_ESTADO); q.delete(PARAM_GOOGLE_ERROR)
    navigate({ pathname: location.pathname, search: q.toString() }, { replace: true })
    if (!vuelta.vale) return
    void gmail('vuelta', { code: vuelta.code, state: vuelta.state })
      .then((r) => { if (r.ok) setHecho(r.texto); else setFallo(r.texto); alCambiar() })
      .finally(() => setOcupado(false))
  }, [vuelta, location.search, location.pathname, navigate, alCambiar])

  async function hacer(f: () => Promise<{ ok: boolean; texto: string }>) {
    setOcupado(true); setHecho(null); setFallo(null)
    try { const r = await f(); if (r.ok) setHecho(r.texto); else setFallo(r.texto); alCambiar() }
    catch (e) { setFallo(e instanceof Error ? e.message : String(e)) }
    finally { setOcupado(false) }
  }
  async function conectar() {
    setOcupado(true); setHecho(null); setFallo(null)
    const r = await gmail('conectar', { empresa: companyId, origen: window.location.origin })
    if (r.ok && r.url) {
      try { localStorage.setItem(CLAVE_VUELTA_GOOGLE, window.location.pathname) } catch { /* sin almacén: la vuelta lo dirá */ }
      window.location.assign(r.url)
      return
    }
    setFallo(r.texto); setOcupado(false)
  }
  const mandarPrueba = () => hacer(async () => { const r = await gmail('desde', { empresa: companyId, desde }); if (r.ok) { setCambiando(false); setDesde(null) } return r })
  const comprobar = (bien: boolean) => hacer(async () => { const r = await comprobarDesdeGmail(companyId, bien, quien); return { ok: true, texto: r.frase } })
  const desconectar = () => hacer(async () => { setDesconectando(false); setCambiando(false); return gmail('desconectar', { empresa: companyId }) })

  const sinAlta = alta !== null && !alta.ok
  const comprobada = g.estado === 'conectada' && !!g.desde && !!g.comprobadoAt && !cambiando
  const estado = g.estado === 'reconectar'
    ? { texto: 'Hay que volver a conectar', tono: 'duda' }
    : g.estado === 'conectada' ? { texto: comprobada ? 'Conectado' : 'Conectado · falta la dirección', tono: comprobada ? 'bien' : 'duda' } : { texto: 'Sin conectar', tono: 'neutro' }
  const responder = a.responderA ?? g.desde

  const botonConectar = (texto: string) => (
    <div className="r23s-fila">
      <button type="button" className="cx-boton" disabled={ocupado || sinAlta || alta === null} onClick={() => { void conectar() }} data-prueba="gmail-conectar">{texto}</button>
    </div>
  )

  return (
    <div className="r23s-gmail" data-estado={g.estado} data-prueba="gmail-tarjeta">
      <div className="r23s-cabeza">
        <span className="r23s-logo"><Sobre /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="r23s-titulo">Gmail de la empresa</p>
          {comprobada
            ? <p className="r23s-linea" data-prueba="gmail-conectado">Conectado con Google · sale desde <strong>{g.desde}</strong></p>
            : <p className="r23s-linea">Las facturas salen desde el correo de la empresa y quedan en su carpeta «Enviados».</p>}
        </div>
        <span className="r23s-estado" data-tono={estado.tono} data-prueba="gmail-estado">{estado.texto}</span>
      </div>

      <div className="r23s-cuerpo">
        {g.estado === 'sin_conectar' && (
          <>
            <p>Entra con la cuenta de Google del correo de la empresa y acepta un solo permiso: <strong>enviar correo</strong>. Sumied no puede leer tu correo.</p>
            {botonConectar('Conectar con Google')}
            {sinAlta
              ? <p className="r23s-nota cxt-ambar" role="note" data-prueba="gmail-sin-alta">{alta?.texto || 'Aún no se puede conectar: falta dar de alta Sumied en Google (lo hace Julio una vez, en Google Cloud, y pega su id y su clave en los secretos del servidor).'}</p>
              : <p className="r23s-nota">{NO_VERIFICADA}</p>}
          </>
        )}

        {g.estado === 'reconectar' && (
          <>
            <p data-prueba="gmail-reconectar">Google ya no deja a Sumied enviar desde este Gmail (se ha quitado el permiso o ha caducado). <strong>No se envía ninguna factura hasta que vuelvas a conectar.</strong></p>
            {botonConectar('Volver a conectar')}
            <p className="r23s-nota">{NO_VERIFICADA}</p>
          </>
        )}

        {g.estado === 'conectada' && comprobada && (
          <>
            <p className="r23s-nota">Comprobado{g.comprobadoAt ? ` el ${fechaLarga(g.comprobadoAt.slice(0, 10))}` : ''}{g.comprobadoPor ? ` (${g.comprobadoPor})` : ''}. Las respuestas de los clientes van a <strong>{responder}</strong>.</p>
            {!desconectando
              ? (
                <div className="r23s-fila">
                  <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => { setCambiando(true); setHecho(null); setFallo(null) }} data-prueba="gmail-cambiar">Cambiar</button>
                  <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => setDesconectando(true)} data-prueba="gmail-desconectar">Desconectar</button>
                </div>
              )
              : (
                <div className="r23s-prueba" role="alertdialog" aria-label="Desconectar el Gmail">
                  <p>¿Desconectar? Sumied dejará de poder enviar desde este Gmail y no saldrá ninguna factura hasta que se vuelva a conectar.</p>
                  <div className="r23s-fila" style={{ marginTop: 8 }}>
                    <button type="button" className="cx-boton" disabled={ocupado} onClick={() => { void desconectar() }}>Sí, desconectar</button>
                    <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => setDesconectando(false)}>No</button>
                  </div>
                </div>
              )}
          </>
        )}

        {g.estado === 'conectada' && !comprobada && (
          <>
            <div className="cx-campo">
              <label htmlFor="r23s-desde">¿Desde qué dirección salen las facturas?</label>
              <div className="r23s-fila">
                <input id="r23s-desde" className="cx-input" type="email" value={desde} placeholder="facturas@tuempresa.es" onChange={(e) => setDesde(e.target.value)} disabled={ocupado} data-prueba="gmail-desde" />
                <button type="button" className="cx-boton" disabled={ocupado || !desde.trim()} onClick={() => { void mandarPrueba() }} data-prueba="gmail-probar">Mandar correo de prueba</button>
              </div>
            </div>
            <p className="r23s-nota">La de la cuenta con la que has entrado o una de sus direcciones «Enviar como» (en Gmail: Configuración › Cuentas). Te llega un correo de prueba para comprobar que sale con ella.</p>
            {g.pruebaAt && g.desde && !cambiando && (
              <div className="r23s-prueba" data-prueba="gmail-comprobar">
                <p>Te he mandado un correo de prueba a <strong>{g.pruebaPara}</strong>. Ábrelo: ¿en «De» pone <strong>{g.desde}</strong>?</p>
                <div className="r23s-fila" style={{ marginTop: 8 }}>
                  <button type="button" className="cx-boton" disabled={ocupado} onClick={() => { void comprobar(true) }} data-prueba="gmail-bien">Sí, ha llegado bien</button>
                  <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => { void comprobar(false) }}>No, pone otra dirección</button>
                </div>
              </div>
            )}
            <div className="r23s-fila">
              {cambiando && <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => { setCambiando(false); setDesde(null) }}>Dejarlo como estaba</button>}
              <button type="button" className="r23i-enlace" disabled={ocupado} onClick={() => setDesconectando(true)}>Desconectar</button>
            </div>
            {desconectando && (
              <div className="r23s-prueba" role="alertdialog" aria-label="Desconectar el Gmail">
                <p>¿Desconectar? Sumied dejará de poder enviar desde este Gmail.</p>
                <div className="r23s-fila" style={{ marginTop: 8 }}>
                  <button type="button" className="cx-boton" disabled={ocupado} onClick={() => { void desconectar() }}>Sí, desconectar</button>
                  <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => setDesconectando(false)}>No</button>
                </div>
              </div>
            )}
          </>
        )}
        <Resultado hecho={hecho} fallo={fallo} />
        {g.estado === 'conectada' && <NombreRemitente companyId={companyId} a={a} quien={quien} alCambiar={alCambiar} />}
      </div>
    </div>
  )
}
