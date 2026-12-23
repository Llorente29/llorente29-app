// src/publicas/formulario.ts
//
// EMB8 · La página para RELLENAR un formulario del despacho, sin cuenta (formulario.html?t=<formulario>&f=<ficha>): crea la ficha o va a la
// suya. Como firmar.ts, es una entrada aparte de Vite, sin la app ni React, porque la abre el cliente desde el móvil. También se puede meter
// en una web (el código para pegar lo da Embudos › Formularios).
//
//   · Lee las preguntas con el enlace (conta_crm_formulario_ver, anon). No enseña nada de la ficha: quien lo abre puede ser cualquiera.
//   · Manda lo contestado (conta_crm_formulario_enviar). Lo valida la base; aquí solo se adelanta lo que falta, junto a su pregunta.
// Todo lo que viene de la base se pinta como TEXTO (textContent), nunca como HTML. La recorre scripts/crm/capturas-emb1/pagina-formulario.mjs.
import { leerRespuesta, type Pregunta } from './formularioPuro'

const URL_BASE = import.meta.env.VITE_SUPABASE_URL as string | undefined
const CLAVE = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

interface Formulario { estado: 'abierto' | 'cerrado' | 'no_existe'; empresa?: string | null; color?: string | null; titulo?: string; texto?: string | null; campos?: Pregunta[] }

async function llamar<T>(funcion: string, cuerpo: Record<string, unknown>): Promise<T> {
  if (!URL_BASE || !CLAVE) throw new Error('Esta página no está bien configurada. Avisa a quien te mandó el enlace.')
  const r = await fetch(`${URL_BASE}/rest/v1/rpc/${funcion}`, {
    method: 'POST', headers: { apikey: CLAVE, Authorization: `Bearer ${CLAVE}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
  }).catch(() => { throw new Error('No se ha podido conectar. Mira si tienes internet e inténtalo de nuevo.') })
  const datos = await r.json().catch(() => null) as unknown
  if (!r.ok) throw new Error((datos as { message?: string } | null)?.message || 'No se ha podido conectar. Inténtalo de nuevo en un momento.')
  return datos as T
}

function el<K extends keyof HTMLElementTagNameMap>(etiqueta: K, texto?: string | null, atributos: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const e = document.createElement(etiqueta)
  if (texto) e.textContent = texto
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v)
  return e
}

/** Una pregunta: lo que se ve, cómo se lee lo contestado y a dónde llevar si falta. */
function pregunta(c: Pregunta, i: number): { zona: HTMLElement[]; valor: () => string | string[]; foco: HTMLElement } {
  const id = `p${i}`, opcional = () => (c.obligatorio ? [] : [el('span', ' (opcional)', { class: 'opcional' })])
  const casillas = (tipo: 'radio' | 'checkbox', opciones: { clave: string; nombre: string }[]) => {
    const grupo = el('fieldset'), titulo = el('legend', c.etiqueta), hechas: HTMLInputElement[] = []
    titulo.append(...opcional()); grupo.append(titulo)
    for (const o of opciones) {
      const x = el('input', null, { type: tipo, name: id, value: o.clave }), l = el('label', null, { class: 'marca' })
      l.append(x, el('span', o.nombre)); grupo.append(l); hechas.push(x)
    }
    const marcadas = () => hechas.filter((x) => x.checked).map((x) => x.value)
    return { zona: [grupo], valor: () => (tipo === 'radio' ? marcadas()[0] ?? '' : marcadas()), foco: hechas[0] ?? grupo }
  }
  if (c.tipo === 'si_no') return casillas('radio', [{ clave: 'true', nombre: 'Sí' }, { clave: 'false', nombre: 'No' }])
  if (c.tipo === 'lista_multiple') return casillas('checkbox', c.opciones ?? [])
  const etiqueta = el('label', c.etiqueta, { for: id })
  etiqueta.append(...opcional())
  let caja: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
  if (c.tipo === 'lista') {
    caja = el('select', null, { id })
    caja.append(el('option', 'Elegir', { value: '' }), ...(c.opciones ?? []).map((o) => el('option', o.nombre, { value: o.clave })))
  } else if (c.tipo === 'texto_largo') caja = el('textarea', null, { id, maxlength: '4000' })
  else caja = el('input', null, {
    id, maxlength: '200', type: c.tipo === 'correo' ? 'email' : c.tipo === 'telefono' ? 'tel' : c.tipo === 'fecha' ? 'date' : 'text',
    ...(c.tipo === 'numero' || c.tipo === 'importe' ? { inputmode: 'decimal' } : {}),
    autocomplete: c.campo === 'titulo' ? 'name' : c.campo === 'correo' ? 'email' : c.campo === 'telefono' ? 'tel' : 'off',
  })
  return { zona: [etiqueta, caja], valor: () => caja.value, foco: caja }
}

function gracias(raiz: HTMLElement, d: Formulario, texto: string | null) {
  raiz.replaceChildren(el('p', d.empresa, { class: 'empresa' }), el('p', 'Enviado. Ya lo tenemos.', { class: 'aviso', 'data-tono': 'bien', role: 'status' }), el('p', texto || `${d.empresa ?? 'Tu asesoría'} se pondrá en contacto contigo.`, { class: 'texto' }))
  window.scrollTo(0, 0)
}

function abrir(raiz: HTMLElement, d: Formulario, token: string, ficha: string | null) {
  document.title = d.titulo ?? 'Formulario'
  if (d.color && /^#[0-9a-f]{6}$/i.test(d.color)) raiz.style.setProperty('--marca', d.color)
  raiz.replaceChildren(el('p', d.empresa, { class: 'empresa' }), el('h1', d.titulo), el('p', d.texto, { class: 'sub texto' }))
  const form = el('form', null, { class: 'caja', novalidate: '' }), hechas = (d.campos ?? []).map((c, i) => ({ c, ...pregunta(c, i) }))
  for (const h of hechas) form.append(...h.zona)
  const trampa = el('input', null, { type: 'text', name: 'web', tabindex: '-1', autocomplete: 'off' }), oculta = el('div', null, { class: 'trampa', 'aria-hidden': 'true' })
  oculta.append(trampa)
  const acepto = el('input', null, { type: 'checkbox', id: 'acepto' }), marca = el('label', null, { class: 'marca', for: 'acepto' })
  marca.append(acepto, el('span', `Acepto que ${d.empresa ?? 'el despacho'} trate estos datos para atenderme.`))
  const fallo = el('p', null, { class: 'aviso', 'data-tono': 'mal', role: 'alert', hidden: '' }), boton = el('button', 'Enviar', { type: 'submit' })
  form.append(oculta, marca, fallo, boton)
  const decir = (texto: string, donde?: HTMLElement) => {
    fallo.textContent = texto; fallo.hidden = false
    for (const h of hechas) h.foco.removeAttribute('aria-invalid')
    if (donde) { donde.setAttribute('aria-invalid', 'true'); donde.focus() }
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const datos: Record<string, unknown> = {}
    for (const h of hechas) {
      const r = leerRespuesta(h.c, h.valor())
      if ('falta' in r) return decir(r.falta, h.foco)
      if (r.valor !== null) datos[h.c.campo] = r.valor
    }
    if (!ficha && !datos.correo && !datos.telefono) return decir('Escribe tu correo o tu teléfono, para poder contestarte.', hechas.find((h) => h.c.campo === 'correo' || h.c.campo === 'telefono')?.foco)
    if (!acepto.checked) return decir('Marca que aceptas que tratemos tus datos para atenderte.', acepto)
    fallo.hidden = true; boton.disabled = true; boton.textContent = 'Enviando…'
    llamar<{ gracias: string | null }>('conta_crm_formulario_enviar', { p_token: token, p_datos: datos, p_acepto: true, p_ficha: ficha, p_trampa: trampa.value || null })
      .then((r) => gracias(raiz, d, r.gracias), (x: Error) => { decir(x.message); boton.disabled = false; boton.textContent = 'Enviar' })
  })
  raiz.append(form)
}

async function arrancar() {
  const raiz = document.getElementById('formulario')!, q = new URLSearchParams(window.location.search), token = q.get('t') ?? '', ficha = q.get('f')
  const solo = (texto: string) => raiz.replaceChildren(el('h1', 'Formulario'), el('p', texto, { class: 'aviso', 'data-tono': 'mal', role: 'alert', style: 'margin-top:12px' }))
  if (!/^[0-9a-f]{32}$/.test(token) || (ficha !== null && !/^[0-9a-f]{32}$/.test(ficha))) return solo('Este enlace no está completo. Ábrelo otra vez desde el mensaje.')
  try {
    const d = await llamar<Formulario>('conta_crm_formulario_ver', { p_token: token, p_ficha: ficha })
    if (d.estado === 'abierto') abrir(raiz, d, token, ficha)
    else solo(d.estado === 'cerrado' ? `Este formulario ya no está abierto. Habla con ${d.empresa ?? 'quien te lo mandó'}.` : 'Este formulario no existe. Ábrelo otra vez desde el mensaje.')
  } catch (x) { solo((x as Error).message) }
}

void arrancar()
