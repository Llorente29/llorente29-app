// src/modules/conta/conector/Permiso.tsx
//
// IAN1 · «¿Dejas que Claude lea en Sumied?»: la página a la que llega la persona al conectar su IA. Usa la sesión de Sumied
// que ya hay en este navegador; si no la hay, lo dice y espera a que entre. El nombre de la IA sale de la dirección a la que
// se vuelve (comprobada por el servidor), no de lo que la aplicación diga de sí misma. Solo se vuelve a una dirección dada
// de alta: si la petición no vale, no se manda a la persona a ningún sitio.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { leerSolicitud, volverCon } from '../../../../supabase/functions/_shared/conector/oauth.ts'
import { permitir, verPermiso, type PermisoPedido } from './api'

type Paso = { es: 'leyendo' } | { es: 'sin-sesion' } | { es: 'mal'; texto: string } | { es: 'preguntar'; p: PermisoPedido } | { es: 'volviendo' }

export default function Permiso() {
  const s = useMemo(() => leerSolicitud(new URLSearchParams(window.location.search)), [])
  const [paso, setPaso] = useState<Paso>(() => (s ? { es: 'leyendo' } : { es: 'mal', texto: 'La petición de la IA no vale. Vuelve a empezar desde ella.' }))
  const [aviso, setAviso] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const mirar = useCallback(async (): Promise<Paso> => {
    if (!s) return { es: 'mal', texto: 'La petición de la IA no vale. Vuelve a empezar desde ella.' }
    const sesion = await supabase?.auth.getSession()
    if (!sesion?.data.session) return { es: 'sin-sesion' }
    try { return { es: 'preguntar', p: await verPermiso(s.cliente, s.vuelta) } }
    catch (e) { return { es: 'mal', texto: e instanceof Error ? e.message : 'Sumied no ha podido contestar.' } }
  }, [s])

  useEffect(() => {
    let vivo = true
    mirar().then((x) => { if (vivo) setPaso(x) })
    return () => { vivo = false }
  }, [mirar])

  async function yaHeEntrado() {
    setAviso(null)
    const x = await mirar()
    if (x.es === 'sin-sesion') setAviso('Todavía no hay ninguna sesión de Sumied en este navegador.')
    setPaso(x)
  }

  async function si(p: PermisoPedido) {
    if (!s || ocupado) return
    setOcupado(true); setAviso(null)
    try {
      const codigo = await permitir(p.despacho.id, s.cliente, s.vuelta, s.reto)
      setPaso({ es: 'volviendo' })
      window.location.assign(volverCon(s, { code: codigo }))
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se ha podido dar el permiso.')
    } finally { setOcupado(false) }
  }

  function no() {
    if (!s) return
    setPaso({ es: 'volviendo' })
    window.location.assign(volverCon(s, { error: 'access_denied' }))
  }

  return (
    <main className="cn">
      <img src="/marcas/sumied/sumied-logo-horizontal.svg" alt="Sumied" className="cn-logo" />
      <section className="cn-caja" aria-live="polite">
        {paso.es === 'leyendo' && <p>Leyendo la petición…</p>}
        {paso.es === 'volviendo' && <p>Volviendo a tu IA…</p>}
        {paso.es === 'mal' && <><h1>No se puede conectar</h1><p role="alert">{paso.texto}</p></>}
        {paso.es === 'sin-sesion' && (
          <>
            <h1>Entra en Sumied</h1>
            <p>Para conectar tu IA hace falta que entres con tu usuario. Entra en otra pestaña y vuelve aquí.</p>
            <div className="cn-botones">
              <a className="cn-boton cn-segundo" href="/" target="_blank" rel="noopener">Entrar en Sumied</a>
              <button type="button" className="cn-boton" onClick={() => { void yaHeEntrado() }}>Ya he entrado</button>
            </div>
          </>
        )}
        {paso.es === 'preguntar' && (paso.p.porque_no
          ? <><h1>No se puede conectar todavía</h1><p role="alert">{paso.p.porque_no}</p><div className="cn-botones"><button type="button" className="cn-boton cn-segundo" onClick={no}>Volver a mi IA</button></div></>
          : (
            <>
              <h1>¿Dejas que {paso.p.ia === 'Un programa de este ordenador' ? 'un programa de este ordenador' : paso.p.ia} lea en Sumied?</h1>
              <p>Despacho: <b>{paso.p.despacho.nombre}</b></p>
              <ul>
                <li>Podrá buscar clientes, ver su ficha, ver lo que deben, uno a uno o en lista, preparar el correo de cobro pendiente y ver las facturas de compra y de venta de su contabilidad. No envía nada. Lo mismo que ves tú, y nada más.</li>
                <li>No podrá cambiar, borrar ni enviar nada.</li>
                <li>Los DNI, NIF, IBAN y números de la Seguridad Social le llegan tapados. En las facturas, también los nombres de particulares y autónomos.</li>
                <li>Lo que le preguntes sobre un cliente llega a tu IA. Sumied apunta qué consultas hace.</li>
              </ul>
              <p className="cn-nota">Solo si acabas de pedirlo tú desde tu IA. Lo cortas cuando quieras en Administración › Configuración › Conexión con tu IA.</p>
              <div className="cn-botones">
                <button type="button" className="cn-boton cn-segundo" disabled={ocupado} onClick={no}>No</button>
                <button type="button" className="cn-boton" disabled={ocupado} onClick={() => { void si(paso.p) }}>{ocupado ? 'Conectando…' : 'Sí, conectar'}</button>
              </div>
            </>
          ))}
        {aviso && <p className="cn-mal" role="alert">{aviso}</p>}
      </section>
    </main>
  )
}
