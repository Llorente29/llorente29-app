// src/publicas/baja.ts
//
// EMB10 · «No quiero recibir más correos como este», desde el enlace que lleva cada envío (baja.html?t=<enlace>), sin cuenta. Abrirla no da de
// baja: los filtros de correo abren los enlaces solos. Se da con el botón, y se puede volver. Entrada aparte de Vite, sin la app ni React.
import { el, esLlave, llamar, ponerColor, soloDice } from './llamar'

interface Baja { estado: 'alta' | 'baja' | 'no_existe'; empresa?: string; color?: string | null; correo?: string }
const NO_ESTA = 'Este enlace no está completo o ya no vale. Ábrelo otra vez desde el correo.'

function pintar(raiz: HTMLElement, token: string, d: Baja, recien: boolean) {
  if (d.estado === 'no_existe') return soloDice(raiz, 'Correos', NO_ESTA)
  const fuera = d.estado === 'baja'
  ponerColor(raiz, d.color)
  const caja = el('div', null, { class: 'caja' }), fallo = el('p', null, { class: 'aviso', 'data-tono': 'mal', role: 'alert', hidden: '' })
  const boton = el('button', fuera ? 'Volver a recibirlos' : 'No quiero recibir más', { type: 'button', ...(fuera && { class: 'segundo' }) })
  caja.append(el('p', fuera ? `${d.empresa} no mandará más envíos a ${d.correo}.` : `Si sigues, ${d.empresa} no mandará más envíos a ${d.correo}.`),
    el('p', 'Lo que sea de un trámite tuyo te seguirá llegando.', { class: 'ayuda' }), boton, fallo)
  boton.addEventListener('click', () => {
    boton.disabled = true
    llamar<Baja>('conta_crm_envio_baja', { p_token: token, p_que: fuera ? 'volver' : 'baja' }).then((r) => pintar(raiz, token, r, true), (x: Error) => { fallo.textContent = x.message; fallo.hidden = false; boton.disabled = false })
  })
  raiz.replaceChildren(el('p', d.empresa, { class: 'empresa' }),
    ...(recien ? [el('p', fuera ? 'Hecho. Ya no recibirás más.' : 'Hecho. Vuelves a recibirlos.', { class: 'aviso', 'data-tono': 'bien', role: 'status' })] : []),
    el('h1', fuera ? 'No recibes estos correos' : '¿No quieres recibir más correos como este?', { style: 'margin-bottom:16px' }), caja)
}

async function arrancar() {
  const raiz = document.getElementById('baja')!, token = new URLSearchParams(window.location.search).get('t')
  if (!esLlave(token)) return soloDice(raiz, 'Correos', NO_ESTA)
  try { pintar(raiz, token, await llamar<Baja>('conta_crm_envio_baja', { p_token: token, p_que: 'ver' }), false) } catch (x) { soloDice(raiz, 'Correos', (x as Error).message) }
}

void arrancar()
