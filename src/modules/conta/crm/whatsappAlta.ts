// src/modules/conta/crm/whatsappAlta.ts
//
// CW7 · La ventana de Meta del alta guiada de WhatsApp (registro integrado, versión 4, con coexistencia).
//   · leerAvisoAlta: lo que la ventana de Meta cuenta a Sumied por postMessage (puro, probado en unitarias).
//   · abrirAltaWa: carga el SDK de Meta, abre la ventana y espera a las dos cosas que hacen falta: el código (por el
//     FB.login) y la cuenta y el número elegidos (por el aviso). Devuelve todo junto, o un texto en palabras.
// El código vale 5 minutos y una sola vez: se manda enseguida a conta-crm-wa-alta, que es quien lo cambia.

export type AvisoAlta =
  | { tipo: 'fin'; wabaId: string; phoneNumberId: string; businessId: string | null; coexistencia: boolean }
  | { tipo: 'cancelado'; paso: string | null }
  | { tipo: 'error'; texto: string }

/** El aviso de la ventana de Meta. Solo vale si viene de facebook.com; lo demás, null. */
export function leerAvisoAlta(origen: string, datos: unknown): AvisoAlta | null {
  let host: string
  try { host = new URL(origen).host } catch { return null }
  if (!(host === 'facebook.com' || host.endsWith('.facebook.com'))) return null
  type Aviso = { type?: unknown; event?: unknown; data?: Record<string, unknown> & { error_message?: unknown } }
  let d: Aviso | null = null
  if (typeof datos === 'string') { try { d = JSON.parse(datos) as Aviso } catch { return null } } else if (datos && typeof datos === 'object') d = datos as Aviso
  if (!d || d.type !== 'WA_EMBEDDED_SIGNUP') return null
  const ev = String(d.event ?? '')
  if (ev === 'FINISH' || ev === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' || ev === 'FINISH_ONLY_WABA') {
    const x = d.data ?? {}
    const waba = x.waba_id ? String(x.waba_id) : ''
    const numero = x.phone_number_id ? String(x.phone_number_id) : ''
    if (!waba || !numero) return { tipo: 'error', texto: 'Meta no ha dicho qué número has elegido. Vuelve a empezar y elige un número.' }
    return { tipo: 'fin', wabaId: waba, phoneNumberId: numero, businessId: x.business_id ? String(x.business_id) : null,
      coexistencia: ev === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' }
  }
  if (ev === 'CANCEL') {
    const x = d.data ?? {}
    if (x.error_message) return { tipo: 'error', texto: `Meta: ${String(x.error_message)}` }
    return { tipo: 'cancelado', paso: x.current_step ? String(x.current_step) : null }
  }
  if (ev === 'ERROR') return { tipo: 'error', texto: `Meta: ${String(d.data?.error_message ?? 'algo ha fallado en el alta')}` }
  return null
}

interface FB {
  init(o: Record<string, unknown>): void
  login(cb: (r: { authResponse?: { code?: string } | null; status?: string }) => void, o: Record<string, unknown>): void
}
declare global { interface Window { FB?: FB; fbAsyncInit?: () => void } }

let cargando: Promise<FB> | null = null
function cargarSdk(appId: string, graph: string): Promise<FB> {
  if (window.FB) return Promise.resolve(window.FB)
  if (cargando) return cargando
  cargando = new Promise<FB>((ok, mal) => {
    window.fbAsyncInit = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version: graph })
      ok(window.FB!)
    }
    const s = document.createElement('script')
    s.src = 'https://connect.facebook.net/es_ES/sdk.js'
    s.async = true; s.defer = true; s.crossOrigin = 'anonymous'
    s.onerror = () => { cargando = null; mal(new Error('No se ha podido cargar la ventana de Meta. Mira si un bloqueador la frena y vuelve a probar.')) }
    document.body.appendChild(s)
  })
  return cargando
}

export type ResultadoAlta = { codigo: string; wabaId: string; phoneNumberId: string; businessId: string | null; coexistencia: boolean }

/** Abre la ventana de Meta y espera a que el despacho termine. Rechaza con un texto en palabras si no termina. */
export async function abrirAltaWa(d: { appId: string; ajusteId: string; graph: string }): Promise<ResultadoAlta> {
  const fb = await cargarSdk(d.appId, d.graph)
  return await new Promise<ResultadoAlta>((ok, mal) => {
    let codigo: string | null = null
    let fin: Extract<AvisoAlta, { tipo: 'fin' }> | null = null
    let acabado = false
    const terminar = (e?: Error) => {
      if (acabado) return
      if (e) { acabado = true; window.removeEventListener('message', oir); mal(e); return }
      if (codigo && fin) { acabado = true; window.removeEventListener('message', oir); ok({ codigo, ...fin }) }
    }
    const oir = (ev: MessageEvent) => {
      const a = leerAvisoAlta(ev.origin, ev.data)
      if (!a) return
      if (a.tipo === 'fin') { fin = a; terminar() }
      else if (a.tipo === 'cancelado') terminar(new Error(`Has cerrado la ventana de Meta antes de acabar${a.paso ? ` (paso: ${a.paso})` : ''}. No se ha conectado nada.`))
      else terminar(new Error(a.texto))
    }
    window.addEventListener('message', oir)
    fb.login((r) => {
      const c = r?.authResponse?.code
      if (c) {
        codigo = c; terminar()
        // CW8 · Con «Continuar» (la configuración de otra vez) Meta puede dar el código sin decir qué número se eligió:
        // sin ese aviso no se espera para siempre (el botón se quedaba colgado).
        setTimeout(() => terminar(new Error('Meta no ha dicho qué número has elegido. Vuelve a pulsar «Conectar WhatsApp» y, en la ventana, «Editar configuración» en vez de «Continuar».')), 20_000)
        return
      }
      // Sin código: o canceló, o el aviso de error ya llegó. Damos un momento al aviso por si trae el motivo.
      setTimeout(() => terminar(new Error('No se ha completado el alta en la ventana de Meta. No se ha conectado nada.')), 1500)
    }, {
      config_id: d.ajusteId,
      response_type: 'code',
      override_default_response_type: true,
      extras: { setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' },
    })
  })
}
