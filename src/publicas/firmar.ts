// src/publicas/firmar.ts
//
// EMB7 · La página para FIRMAR un documento de una ficha del CRM, sin cuenta (firmar.html?t=<enlace>): la hoja de encargo u otro PDF. Como
// mandato.ts, es una entrada aparte de Vite, sin la app ni React, porque la abre el cliente desde el móvil.
//
//   · Lee el documento con el enlace (conta_crm_firma_ver, anon), lo baja del almacén y comprueba que su huella es la del que se mandó.
//   · Para firmar hay que abrirlo antes, escribir nombre y DNI, NIE o pasaporte y marcar que se acepta (conta_crm_firmar). La base apunta
//     quién, cuándo, desde qué dirección y con qué navegador.
//   · Firmado, enseña la constancia y el documento, para guardarlos.
// Todo lo que viene de la base se pinta como TEXTO (textContent), nunca como HTML. La recorre scripts/crm/capturas-emb1/pagina-firma.mjs.

const URL_BASE = import.meta.env.VITE_SUPABASE_URL as string | undefined
const CLAVE = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

interface Documento {
  estado: 'por_firmar' | 'borrador' | 'firmado' | 'caducado' | 'anulado' | 'no_existe'
  empresa?: string | null; color?: string | null; titulo?: string; archivo?: string; huella?: string; caduca?: string; ruta?: string | null; descarga?: string | null
  firmado?: { at: string; nombre: string; documento: string; cargo: string | null }
}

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
const fecha = (iso: string, conHora = false) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', year: 'numeric', ...(conHora && { hour: '2-digit', minute: '2-digit', second: '2-digit' }) }).format(new Date(iso))

/** El PDF, si es exactamente el que se mandó. */
async function bajar(d: Documento): Promise<string> {
  const ruta = d.ruta!.split('/').map(encodeURIComponent).join('/')
  const r = await fetch(`${URL_BASE}/storage/v1/object/sign/conta-crm/${ruta}?token=${encodeURIComponent(d.descarga!)}`).catch(() => null)
  if (!r?.ok) throw new Error('No se ha podido abrir el documento. Inténtalo de nuevo en un momento.')
  const contenido = await r.arrayBuffer()
  const huella = [...new Uint8Array(await crypto.subtle.digest('SHA-256', contenido))].map((x) => x.toString(16).padStart(2, '0')).join('')
  if (huella !== d.huella) throw new Error('El documento no es el que te mandaron, así que no se puede firmar. Avisa a quien te lo mandó.')
  return URL.createObjectURL(new Blob([contenido], { type: 'application/pdf' }))
}

/** El botón que abre el documento, o por qué no se puede. `alAbrir` se llama cuando la persona lo abre. */
function botonDocumento(d: Documento, clase: string, alAbrir?: () => void): HTMLElement {
  const zona = el('div', null, { class: 'no-imprimir' })
  const pintar = () => {
    zona.replaceChildren(el('p', 'Preparando el documento…', { class: 'ayuda' }))
    bajar(d).then((url) => {
      const a = el('a', 'Abrir el documento', { class: `boton ${clase}`.trim(), href: url, target: '_blank', rel: 'noopener' })
      a.addEventListener('click', () => alAbrir?.())
      zona.replaceChildren(a)
    }, (e: Error) => {
      const otra = el('button', 'Volver a intentarlo', { type: 'button', class: 'segundo' })
      otra.addEventListener('click', pintar)
      zona.replaceChildren(el('p', e.message, { class: 'aviso', 'data-tono': 'mal', role: 'alert' }), otra)
    })
  }
  pintar()
  return zona
}

function cabecera(d: Documento, raiz: HTMLElement, sub: string) {
  if (d.color && /^#[0-9a-f]{6}$/i.test(d.color)) raiz.style.setProperty('--marca', d.color)
  raiz.replaceChildren(el('p', d.empresa, { class: 'empresa' }), el('h1', d.titulo), el('p', sub, { class: 'sub' }))
}

function firmado(d: Documento, raiz: HTMLElement, ahora: boolean) {
  const f = d.firmado!
  document.title = 'Documento firmado'
  cabecera(d, raiz, 'Constancia de firma electrónica')
  if (ahora) raiz.prepend(el('p', `Firmado. ${d.empresa ?? 'Quien te lo mandó'} ya lo sabe. Guarda esta constancia si la quieres tener.`, { class: 'aviso no-imprimir', 'data-tono': 'bien', role: 'status' }))
  const caja = el('section', null, { class: 'caja' }), dl = el('dl')
  for (const [k, v] of [['Firmado por', f.nombre], ['DNI, NIE o pasaporte', f.documento], ...(f.cargo ? [['En calidad de', f.cargo]] : []), ['Fecha y hora', `${fecha(f.at, true)}, hora de Madrid`], ['Archivo', d.archivo ?? '']]) dl.append(el('dt', k), el('dd', v))
  dl.append(el('dt', 'Huella del documento'), el('dd', d.huella, { class: 'huella' }))
  caja.append(dl)
  const imprimir = el('button', 'Guardar o imprimir la constancia', { type: 'button', class: 'no-imprimir segundo' })
  imprimir.addEventListener('click', () => window.print())
  raiz.append(caja, d.descarga ? botonDocumento(d, '') : el('p', `Para tener el documento otra vez, pídeselo a ${d.empresa ?? 'quien te lo mandó'}.`, { class: 'ayuda no-imprimir' }), imprimir)
  if (ahora) window.scrollTo(0, 0)
}

function formulario(d: Documento, raiz: HTMLElement, token: string) {
  let abierto = false
  cabecera(d, raiz, `Te lo manda ${d.empresa ?? 'tu asesoría'} para que lo firmes. Tienes hasta el ${fecha(d.caduca!)}.`)
  const leer = el('section', null, { class: 'caja' })
  leer.append(el('h2', '1. Léelo'), botonDocumento(d, 'segundo', () => { abierto = true; if (fallo.dataset.de === 'leer') fallo.hidden = true }))

  const form = el('form', null, { class: 'caja', novalidate: '' })
  const campo = (id: string, atributos: Record<string, string> = {}) => el('input', null, { type: 'text', id, maxlength: '140', ...atributos })
  const nombre = campo('nombre', { autocomplete: 'name' }), dni = campo('dni', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: '20' }), cargo = campo('cargo', { autocomplete: 'organization-title', maxlength: '100', placeholder: 'Por ejemplo, administradora' })
  const acepto = el('input', null, { type: 'checkbox', id: 'acepto' }), marca = el('label', null, { class: 'marca', for: 'acepto' })
  marca.append(acepto, el('span', 'He leído el documento y lo acepto.'))
  const fallo = el('p', null, { class: 'aviso', 'data-tono': 'mal', role: 'alert', hidden: '' })
  const boton = el('button', 'Firmar', { type: 'submit' })
  form.append(el('h2', '2. Fírmalo'), el('label', 'Nombre y apellidos', { for: 'nombre' }), nombre, el('label', 'DNI, NIE o pasaporte', { for: 'dni' }), dni,
    el('label', 'Tu cargo, si firmas por una empresa', { for: 'cargo' }), cargo, marca, fallo, boton,
    el('p', 'Al firmar quedan apuntados tu nombre, tu documento, la fecha y la hora, y la dirección de internet y el navegador desde los que firmas.', { class: 'ayuda', style: 'margin-top:12px' }))

  const decir = (texto: string, de = '', donde?: HTMLElement) => {
    fallo.textContent = texto; fallo.hidden = false; fallo.dataset.de = de
    for (const x of [nombre, dni]) x.toggleAttribute('aria-invalid', false)
    if (donde) { if (donde !== acepto) donde.setAttribute('aria-invalid', 'true'); donde.focus() }
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const limpio = dni.value.replace(/[^A-Za-z0-9]/g, '')
    if (!abierto) return decir('Abre el documento antes de firmarlo.', 'leer')
    if (nombre.value.trim().length < 3) return decir('Escribe tu nombre y tus apellidos.', '', nombre)
    if (limpio.length < 5 || !/\d/.test(limpio)) return decir('Escribe tu DNI, NIE o pasaporte.', '', dni)
    if (!acepto.checked) return decir('Para firmar, marca que has leído el documento y lo aceptas.', '', acepto)
    fallo.hidden = true; boton.disabled = true; boton.textContent = 'Firmando…'
    llamar<Documento>('conta_crm_firmar', { p_token: token, p_nombre: nombre.value.trim(), p_documento: dni.value.trim(), p_cargo: cargo.value.trim() || null, p_huella: d.huella, p_acepto: true })
      .then((r) => firmado(r, raiz, true), (x: Error) => { decir(x.message); boton.disabled = false; boton.textContent = 'Firmar' })
  })
  raiz.append(leer, form)
}

async function arrancar() {
  const raiz = document.getElementById('firmar')!, token = new URLSearchParams(window.location.search).get('t') ?? ''
  const solo = (texto: string) => raiz.replaceChildren(el('h1', 'Firmar un documento'), el('p', texto, { class: 'aviso', 'data-tono': 'mal', role: 'alert', style: 'margin-top:12px' }))
  if (!/^[0-9a-f]{64}$/.test(token)) return solo('Este enlace no está completo. Ábrelo otra vez desde el mensaje.')
  try {
    const d = await llamar<Documento>('conta_crm_firma_ver', { p_token: token })
    if (d.estado === 'por_firmar' || d.estado === 'borrador') formulario(d, raiz, token)
    else if (d.estado === 'firmado') firmado(d, raiz, false)
    else solo(d.estado === 'caducado' ? `Este enlace ha caducado. Pide otro a ${d.empresa ?? 'quien te lo mandó'}.` : d.estado === 'anulado' ? `Este enlace ya no vale. Si te han mandado otro más nuevo, usa ese; si no, habla con ${d.empresa ?? 'quien te lo mandó'}.` : 'Este enlace no existe. Ábrelo otra vez desde el mensaje.')
  } catch (x) { solo((x as Error).message) }
}

void arrancar()
