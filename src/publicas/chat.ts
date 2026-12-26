// src/publicas/chat.ts
//
// CHW1 · El chat de la web del despacho, para quien la visita (chat.html?t=<chat>&p=<página desde la que escribe>). Va en un marco que pone
// public/chat-web.js, o abierta sola desde un enlace. Sin cuenta, sin la app y sin React, como formulario.ts.
//   · Empieza con el nombre, un correo o teléfono y el mensaje (conta_crm_chat_web_empezar), que devuelven la llave de su conversación.
//   · La llave se guarda en este navegador: con ella sigue donde estaba (conta_crm_chat_web_seguir) y nadie más la ve.
// Todo lo que viene de la base se pinta como TEXTO (textContent). La recorre scripts/crm/capturas-emb1/pagina-chat.mjs.
import { cadaCuanto, cuando, faltaParaEmpezar, sinVer, type MensajeChat } from './chatPuro'
import { el, esLlave, llamar, ponerColor } from './llamar'

interface Chat { estado: 'abierto' | 'cerrado'; empresa?: string; color?: string | null; titulo?: string; saludo?: string; privacidad?: string | null; hay_alguien?: boolean }
interface Seguir { estado: 'abierto' | 'cerrado'; hay_alguien?: boolean; mensajes?: MensajeChat[] }

const raiz = document.getElementById('chat')!, q = new URLSearchParams(location.search), chat = q.get('t'), pagina = q.get('p')
const enMarco = window.parent !== window, NOMBRE = `sumied-chat:${chat}`
// Lo que se cuenta a la web del despacho no lleva nada de la conversación: solo si está listo y cuántas respuestas nuevas hay.
const contar = (d: Record<string, unknown>) => { if (enMarco) window.parent.postMessage(d, '*') }
const memoria = new Map<string, string>()
const leer = (k: string) => { try { return localStorage.getItem(k) ?? memoria.get(k) ?? null } catch { return memoria.get(k) ?? null } }
const guardar = (k: string, v: string | null) => {
  if (v === null) memoria.delete(k); else memoria.set(k, v)
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* Sin permiso para guardar: dura lo que la página abierta. */ }
}

let abierto = !enMarco, llave = leer(NOMBRE), datos: Chat, mensajes: MensajeChat[] = [], ultimo = Date.now(), reloj: ReturnType<typeof setTimeout> | undefined
let hilo: HTMLElement | null = null

function cabecera(): HTMLElement {
  const h = el('header'), t = el('div')
  t.append(el('h1', datos.titulo), el('p', `${datos.empresa ?? ''}${datos.hay_alguien ? ' · Ahora hay alguien' : ''}`)); h.append(t)
  if (enMarco) { const x = el('button', '×', { type: 'button', 'aria-label': 'Cerrar el chat' }); x.addEventListener('click', () => contar({ sumiedChat: 'cerrar' })); h.append(x) }
  return h
}
const globo = (texto: string, x?: MensajeChat): HTMLElement => {
  const m = el('div', texto, { class: 'm', ...(x?.mio && { 'data-mio': '' }) })
  if (x) m.append(el('small', [x.mio ? null : x.quien, cuando(x.at, new Date())].filter(Boolean).join(' · ')))
  return m
}

function empezar() {
  hilo = null
  const form = el('form', null, { class: 'datos', novalidate: '' }), fallo = el('p', null, { class: 'fallo', role: 'alert', hidden: '' }), boton = el('button', 'Enviar', { class: 'enviar', type: 'submit' })
  const texto = el('textarea', null, { id: 'texto', maxlength: '2000' }), nombre = el('input', null, { id: 'nombre', maxlength: '100', autocomplete: 'name' })
  const contacto = el('input', null, { id: 'contacto', maxlength: '200', autocomplete: 'email', inputmode: 'email' }), acepto = el('input', null, { id: 'acepto', type: 'checkbox' })
  const trampa = el('input', null, { tabindex: '-1', autocomplete: 'off', name: 'web' }), oculta = el('div', null, { class: 'trampa', 'aria-hidden': 'true' }), marca = el('label', null, { class: 'marca', for: 'acepto' })
  const dice = el('span', `Acepto que ${datos.empresa ?? 'el despacho'} trate estos datos para atenderme. `)
  if (datos.privacidad && /^https?:\/\//.test(datos.privacidad)) dice.append(el('a', 'Política de privacidad', { href: datos.privacidad, target: '_blank', rel: 'noopener' }))
  oculta.append(trampa); marca.append(acepto, dice)
  form.append(el('label', 'Tu mensaje', { for: 'texto' }), texto, el('label', 'Tu nombre', { for: 'nombre' }), nombre, el('label', 'Tu correo o tu teléfono', { for: 'contacto' }), contacto, oculta, marca, fallo, boton)
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const falta = faltaParaEmpezar({ nombre: nombre.value, contacto: contacto.value, texto: texto.value, acepto: acepto.checked })
    fallo.hidden = !falta
    if (falta) { fallo.textContent = falta.dice; ({ nombre, contacto, texto, acepto })[falta.caja].focus(); return }
    boton.disabled = true; boton.textContent = 'Enviando…'
    void llamar<{ llave: string }>('conta_crm_chat_web_empezar', { p_chat: chat, p_nombre: nombre.value, p_contacto: contacto.value, p_texto: texto.value, p_acepto: true, p_pagina: pagina, p_trampa: trampa.value || null })
      .then(async (r) => { llave = r.llave; guardar(NOMBRE, llave); guardar(`${NOMBRE}:vistos`, '0'); await seguir(); document.getElementById('escribir')?.focus() })
      .catch((x: Error) => { fallo.textContent = x.message; fallo.hidden = false; boton.disabled = false; boton.textContent = 'Enviar' })
  })
  const zona = el('div', null, { class: 'hilo', style: 'flex:none' }); zona.append(globo(datos.saludo ?? ''))
  raiz.replaceChildren(cabecera(), zona, form)
}

function conversar() {
  hilo = el('div', null, { class: 'hilo', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversación' })
  const form = el('form', null, { novalidate: '' }), linea = el('div', null, { class: 'linea' }), fallo = el('p', null, { class: 'fallo', role: 'alert', hidden: '' }), boton = el('button', 'Enviar', { class: 'enviar', type: 'submit' })
  const caja = el('textarea', null, { id: 'escribir', rows: '1', maxlength: '2000', 'aria-label': 'Tu mensaje', placeholder: 'Escribe tu mensaje' })
  const mandar = () => {
    const t = caja.value.trim()
    if (!t || boton.disabled) return
    boton.disabled = true; fallo.hidden = true
    void seguir(t).then(() => { caja.value = '' }).catch((x: Error) => { fallo.textContent = x.message; fallo.hidden = false }).finally(() => { boton.disabled = false; caja.focus() })
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); mandar() })
  caja.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); mandar() } })
  linea.append(caja, boton); form.append(linea, fallo)
  raiz.replaceChildren(cabecera(), hilo, form)
}

function pintar() {
  if (!hilo) conversar()
  const h = hilo!, abajo = h.scrollHeight - h.scrollTop - h.clientHeight < 60 || !h.childElementCount
  const ya = new Set([...h.children].map((x) => (x as HTMLElement).dataset.id))
  if (!h.childElementCount) h.append(globo(datos.saludo ?? ''))
  for (const m of mensajes) if (!ya.has(m.id)) { const g = globo(m.texto, m); g.dataset.id = m.id; h.append(g) }
  if (abajo) h.scrollTop = h.scrollHeight
}

async function seguir(texto?: string): Promise<void> {
  const r = await llamar<Seguir>('conta_crm_chat_web_seguir', { p_llave: llave, p_texto: texto ?? null, p_mira: abierto && !document.hidden })
  if (r.estado === 'cerrado') { llave = null; guardar(NOMBRE, null); empezar(); return }
  const ms = r.mensajes ?? []
  if (texto || ms.length !== mensajes.length) ultimo = Date.now()
  mensajes = ms; pintar()
  if (abierto) guardar(`${NOMBRE}:vistos`, String(ms.filter((m) => !m.mio).length))
  else contar({ sumiedChat: 'nuevos', n: sinVer(ms, Number(leer(`${NOMBRE}:vistos`)) || 0) })
  programar()
}
function programar() {
  clearTimeout(reloj)
  const cada = llave ? cadaCuanto(abierto && !document.hidden, Date.now() - ultimo) : null
  // Si una vez no conecta, se vuelve a probar: lo que se escribe ya dice su propio fallo.
  if (cada) reloj = setTimeout(() => { void seguir().catch(programar) }, cada)
}
const despertar = () => { ultimo = Date.now(); if (llave) void seguir().catch(programar) }

window.addEventListener('message', (e) => {
  if (!enMarco || e.source !== window.parent) return
  const que = (e.data as { sumiedChat?: string } | null)?.sumiedChat
  if (que !== 'abierto' && que !== 'cerrado') return
  abierto = que === 'abierto'
  if (abierto) { despertar(); setTimeout(() => (document.getElementById('escribir') ?? document.getElementById('texto'))?.focus(), 50) } else programar()
})
document.addEventListener('visibilitychange', () => { if (!document.hidden && abierto) despertar() })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') contar({ sumiedChat: 'cerrar' }) })

const cerrado = (dice: string) => { raiz.replaceChildren(el('p', dice, { class: 'aparte', role: 'alert' })); contar({ sumiedChat: 'cerrado' }) }
if (!esLlave(chat)) cerrado('Este enlace no está completo. Ábrelo otra vez desde la web.')
else void llamar<Chat>('conta_crm_chat_web_ver', { p_chat: chat }).then(async (d) => {
  if (d.estado !== 'abierto') { cerrado('Este chat no está abierto ahora mismo.'); return }
  datos = d; ponerColor(document.documentElement, d.color); document.title = d.titulo ?? 'Chat'
  if (llave) await seguir(); else empezar()
  contar({ sumiedChat: 'listo', color: d.color ?? null })
}).catch((x: Error) => cerrado(x.message))
