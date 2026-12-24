// src/publicas/cita.ts
//
// EMB11 · La página para RESERVAR una cita con el despacho, sin cuenta (cita.html?t=<agenda>), y para verla, cambiarla o anularla desde el
// enlace del correo (cita.html?c=<cita>). Se elige el día, la hora y se dejan los datos. Los huecos los da y los vuelve a mirar la base al
// reservar: si se acaba de ocupar, lo dice y enseña los que quedan. Entrada aparte de Vite, sin la app ni React.
// La recorre scripts/crm/capturas-emb1/pagina-cita.mjs.
import { enPalabras, otraHora, porDias } from './citaPuro'
import { el, esLlave, llamar, ponerColor, soloDice } from './llamar'

interface Datos {
  estado: 'abierta' | 'cerrada' | 'puesta' | 'pasada' | 'anulada' | 'no_existe'; empresa?: string; color?: string | null; titulo?: string; texto?: string | null; minutos?: number; sitio?: 'llamada' | 'oficina' | 'video'; zona?: string
  huecos?: string[]; cita?: { desde: string; hasta: string; con: string; donde: string }
}
const COMO = { llamada: 'por teléfono', oficina: 'en la oficina', video: 'por videollamada' }
const raiz = document.getElementById('cita')!
const q = new URLSearchParams(window.location.search)
const zonaDe = (d: Datos) => d.zona ?? 'Europe/Madrid'
const cabeza = (d: Datos, ...mas: HTMLElement[]) => { ponerColor(raiz, d.color); document.title = d.titulo ?? 'Reservar cita'; raiz.replaceChildren(el('p', d.empresa, { class: 'empresa' }), ...mas) }
const aviso = (texto: string, tono: 'bien' | 'mal') => el('p', texto, { class: 'aviso', 'data-tono': tono, role: tono === 'bien' ? 'status' : 'alert' })
const leer = (agenda: string | null, cita: string | null) => llamar<Datos>('conta_crm_cita_ver', { p_agenda: agenda, p_cita: cita })

/** El día y la hora. Al elegir una, `alElegir`. */
function elegirHueco(d: Datos, alElegir: (iso: string) => void): HTMLElement {
  const caja = el('section', null, { class: 'caja', 'aria-label': 'Elegir día y hora' }), dias = porDias(d.huecos ?? [], zonaDe(d))
  if (!dias.length) { caja.append(el('p', `Ahora mismo no queda ningún hueco libre. Prueba otro día o habla con ${d.empresa}.`)); return caja }
  const tira = el('div', null, { class: 'dias', role: 'group', 'aria-label': 'Días' }), horas = el('div', null, { class: 'horas', role: 'group' }), titulo = el('h2', 'Hora', { style: 'margin-top:8px' })
  const ver = (i: number) => {
    tira.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)))
    horas.setAttribute('aria-label', `Horas del ${dias[i].numero} de ${dias[i].mes}`)
    horas.replaceChildren(...dias[i].huecos.map((h) => { const b = el('button', h.hora, { type: 'button' }); b.addEventListener('click', () => alElegir(h.iso)); return b }))
  }
  dias.forEach((x, i) => { const b = el('button', null, { type: 'button' }); b.append(el('small', x.semana), el('b', x.numero), el('small', x.mes)); b.addEventListener('click', () => ver(i)); tira.append(b) })
  caja.append(el('h2', 'Día'), tira, titulo, horas)
  if (otraHora(zonaDe(d), dias[0].huecos[0].iso)) caja.append(el('p', `Las horas son las de ${zonaDe(d) === 'Atlantic/Canary' ? 'Canarias' : 'la península'}.`, { class: 'ayuda', style: 'margin:12px 0 0' }))
  ver(0)
  return caja
}

function reservar(d: Datos, agenda: string, dicho?: string) {
  const sub = el('p', `${d.minutos} minutos, ${COMO[d.sitio ?? 'llamada']}.${d.texto ? `\n${d.texto}` : ''}`, { class: 'sub texto' })
  cabeza(d, ...(dicho ? [aviso(dicho, 'mal')] : []), el('h1', d.titulo), sub, elegirHueco(d, (iso) => datosDe(d, agenda, iso)))
  window.scrollTo(0, 0)
}

/** Lo que va escribiendo: si le quitan la hora o elige otra, no lo escribe dos veces. */
const escrito: Record<string, string> = {}
const recordar = (i: HTMLInputElement | HTMLTextAreaElement) => { i.value = escrito[i.id] ?? ''; i.addEventListener('input', () => { escrito[i.id] = i.value }) }

function datosDe(d: Datos, agenda: string, iso: string) {
  const form = el('form', null, { class: 'caja', novalidate: '' }), otra = el('button', 'Elegir otra hora', { type: 'button', class: 'segundo' })
  const campo = (id: string, nombre: string, tipo: string, relleno: string, obligatorio: boolean) => {
    const l = el('label', nombre, { for: id }), i = el('input', null, { id, type: tipo, autocomplete: relleno, maxlength: '200' })
    if (!obligatorio) l.append(el('span', ' (opcional)', { class: 'opcional' }))
    recordar(i); form.append(l, i)
    return i
  }
  form.append(el('p', enPalabras(iso, zonaDe(d)), { class: 'elegida' }))
  const nombre = campo('nombre', 'Nombre y apellidos', 'text', 'name', true), correo = campo('correo', 'Correo electrónico', 'email', 'email', true), telefono = campo('telefono', 'Teléfono', 'tel', 'tel', d.sitio === 'llamada')
  const lNota = el('label', '¿De qué quieres hablar?', { for: 'nota' }), nota = el('textarea', null, { id: 'nota', maxlength: '1000' }); lNota.append(el('span', ' (opcional)', { class: 'opcional' }))
  recordar(nota)
  const trampa = el('input', null, { type: 'text', name: 'web', tabindex: '-1', autocomplete: 'off' }), oculta = el('div', null, { class: 'trampa', 'aria-hidden': 'true' }); oculta.append(trampa)
  const acepto = el('input', null, { type: 'checkbox', id: 'acepto' }), marca = el('label', null, { class: 'marca', for: 'acepto' }); marca.append(acepto, el('span', `Acepto que ${d.empresa ?? 'el despacho'} trate estos datos para atenderme.`))
  const fallo = el('p', null, { class: 'aviso', 'data-tono': 'mal', role: 'alert', hidden: '' }), boton = el('button', 'Reservar', { type: 'submit' })
  form.append(lNota, nota, oculta, marca, fallo, boton, otra)
  const decir = (t: string, donde?: HTMLElement) => { fallo.textContent = t; fallo.hidden = false; for (const x of [nombre, correo, telefono]) x.removeAttribute('aria-invalid'); if (donde) { donde.setAttribute('aria-invalid', 'true'); donde.focus() } }
  otra.addEventListener('click', () => reservar(d, agenda))
  form.addEventListener('input', () => { fallo.hidden = true })
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    if (nombre.value.trim().length < 2) return decir('Escribe tu nombre.', nombre)
    if (!/^\S+@\S+\.\S{2,}$/.test(correo.value.trim())) return decir('Revisa tu correo.', correo)
    if (d.sitio === 'llamada' && telefono.value.replace(/\D/g, '').length < 9) return decir('Escribe el teléfono al que te llamamos.', telefono)
    if (!acepto.checked) return decir('Marca que aceptas que tratemos tus datos para atenderte.', acepto)
    fallo.hidden = true; boton.disabled = true; boton.textContent = 'Reservando…'
    llamar<{ cita: string; correo: boolean }>('conta_crm_cita_reservar', { p_agenda: agenda, p_desde: iso, p_datos: { nombre: nombre.value, correo: correo.value, telefono: telefono.value, nota: nota.value }, p_acepto: true, p_trampa: trampa.value || null })
      .then(async (r) => {
        // La dirección pasa a ser la de su cita: si la guarda o la recarga, vuelve a ella.
        window.history.replaceState(null, '', `?c=${r.cita}`)
        suya(await leer(null, r.cita), r.cita, r.correo ? 'Hecho. Te lo hemos mandado también por correo.' : 'Hecho. Guarda esta página: desde aquí puedes cambiarla o anularla.')
      }).catch(async (x: Error) => {
        if (/acaba de ocupar/.test(x.message)) { const n = await leer(agenda, null).catch(() => null); if (n?.estado === 'abierta') return reservar(n, agenda, x.message) }
        decir(x.message); boton.disabled = false; boton.textContent = 'Reservar'
      })
  })
  cabeza(d, el('h1', d.titulo, { style: 'margin-bottom:16px' }), form)
  window.scrollTo(0, 0); nombre.focus({ preventScroll: true })
}

/** Su cita: cuándo es, y cambiarla o anularla. */
function suya(d: Datos, token: string, dicho?: string, tono: 'bien' | 'mal' = 'bien') {
  if (!d.cita) return soloDice(raiz, 'Tu cita', 'Esta cita no existe. Abre el enlace otra vez desde el correo.')
  const c = d.cita, caja = el('section', null, { class: 'caja' })
  caja.append(el('p', enPalabras(c.desde, zonaDe(d)), { class: 'elegida' }), el('p', `Con ${c.con}. ${c.donde}`, { class: 'texto' }))
  const titulo = { anulada: 'Tu cita está anulada', pasada: 'Tu cita ya ha pasado', puesta: 'Tu cita' }[d.estado as string] ?? 'Tu cita'
  if (d.estado === 'puesta') {
    const cambiar = el('button', 'Cambiar la hora', { type: 'button' }), anular = el('button', 'Anular la cita', { type: 'button', class: 'segundo' })
    cambiar.disabled = !d.huecos?.length
    if (cambiar.disabled) caja.append(el('p', `No quedan otros huecos libres. Si no puedes, anúlala o habla con ${d.empresa}.`, { class: 'ayuda' }))
    const pedir = (desde: string | null, bien: string) => llamar('conta_crm_cita_cambiar', { p_cita: token, p_desde: desde }).then(() => leer(null, token)).then((n) => suya(n, token, bien),
      async (x: Error) => suya(await leer(null, token).catch(() => d), token, x.message, 'mal'))
    cambiar.addEventListener('click', () => {
      const volver = el('button', 'Dejarla como está', { type: 'button', class: 'segundo' }); volver.addEventListener('click', () => suya(d, token))
      cabeza(d, el('h1', 'Elige otra hora'), el('p', `Ahora es el ${enPalabras(c.desde, zonaDe(d))}.`, { class: 'sub' }), elegirHueco(d, (iso) => { raiz.querySelectorAll('button').forEach((b) => { b.disabled = true }); void pedir(iso, 'Hecho. Tu cita ha cambiado.') }), volver)
      window.scrollTo(0, 0)
    })
    let seguro = false
    anular.addEventListener('click', () => { if (!seguro) { seguro = true; anular.textContent = 'Sí, anularla'; return } anular.disabled = true; cambiar.disabled = true; void pedir(null, 'Hecho. Tu cita está anulada.') })
    caja.append(cambiar, anular)
  }
  cabeza(d, ...(dicho ? [aviso(dicho, tono)] : []), el('h1', titulo, { style: 'margin-bottom:16px' }), caja)
  window.scrollTo(0, 0)
}

async function arrancar() {
  const agenda = q.get('t'), cita = q.get('c')
  if (!esLlave(cita ?? agenda)) return soloDice(raiz, 'Reservar cita', 'Este enlace no está completo. Ábrelo otra vez desde el mensaje.')
  try {
    const d = await leer(cita ? null : agenda, cita)
    if (d.estado === 'no_existe') return soloDice(raiz, 'Reservar cita', 'Este enlace no existe. Ábrelo otra vez desde el mensaje.')
    if (cita) return suya(d, cita)
    if (d.estado === 'cerrada') return soloDice(raiz, d.titulo ?? 'Reservar cita', `Ahora mismo no se puede reservar desde aquí. Habla con ${d.empresa ?? 'quien te mandó el enlace'}.`)
    reservar(d, agenda!)
  } catch (x) { soloDice(raiz, 'Reservar cita', (x as Error).message) }
}

void arrancar()
