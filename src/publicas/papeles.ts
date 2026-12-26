// src/publicas/papeles.ts
//
// REN14 · La página en la que un cliente contesta lo de su renta y sube los papeles, sin cuenta (mi-renta.html#<llave>). Una entrada aparte de Vite,
// sin la app ni React, porque la abre el cliente desde el móvil.
//
//   · La llave va detrás de la almohadilla: el navegador no la manda al pedir la página, y no queda en los registros del servidor.
//   · Para entrar hacen falta también los cuatro últimos caracteres de su DNI. No se guardan en el móvil: al volver, se piden otra vez.
//   · REN16 · Cuando el despacho ya la tiene hecha, lo primero es el resultado y el precio, para aprobarla o preguntar. Pagar no se hace aquí todavía.
//   · Lo que escribe se guarda solo; «Enviar» se lo da al despacho. Todo pasa por la función de borde conta-renta-papeles.
// Todo lo que viene de la base se pinta como TEXTO (textContent), nunca como HTML. La recorre scripts/crm/capturas-emb1/pagina-papeles.mjs.
import { BYTES_PAPEL, CIVILES, COMUNIDADES_RENTA, leerRespuestas, loQueFalta, PREGUNTAS, SIN_RESPUESTAS, tipoDe, VIVIENDAS, type ClavePapel, type Familiar, type Pregunta, type Quien, type Respuestas } from '../../supabase/functions/_shared/renta/papeles.ts'
import { el, esLlave, ponerColor, soloDice } from './llamar'

const URL_BASE = import.meta.env.VITE_SUPABASE_URL as string | undefined
const CLAVE = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

interface Papel { id: string; pregunta: ClavePapel; nombre: string; bytes: number; visto: boolean }
/** Lo que el despacho le enseña para que lo apruebe (conta_renta_enlace_visto). */
interface Ensenada { id: string; resultado_cents: number; precio_cents: number; modalidad: 'individual' | 'conjunta'; nota: string | null; aprobado_at: string | null; duda: string | null; duda_at: string | null }
interface Visto { estado: string; /** REN24 · De una ya presentada. */ resultado_cents?: number; csv?: string; presentada_at?: string; justificante?: string | null; despacho?: string; color?: string | null; quedan?: number; nombre?: string | null; ejercicio?: number; caduca_at?: string; respuestas?: unknown; enviado_at?: string | null; papeles?: Papel[]; visto?: Ensenada | null }

async function pedir<T>(cuerpo: Record<string, unknown>): Promise<T> {
  if (!URL_BASE || !CLAVE) throw new Error('Esta página no está bien configurada. Avisa a quien te mandó el enlace.')
  const r = await fetch(`${URL_BASE}/functions/v1/conta-renta-papeles`, { method: 'POST', headers: { apikey: CLAVE, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
    .catch(() => { throw new Error('No se ha podido conectar. Mira si tienes internet e inténtalo de nuevo.') })
  const d = await r.json().catch(() => null) as ({ ok?: boolean; frase?: string } & T) | null
  if (!r.ok || !d?.ok) throw new Error(d?.frase || 'No se ha podido conectar. Inténtalo de nuevo en un momento.')
  return d
}
const YA_NO: Readonly<Record<string, string>> = {
  no_existe: 'Este enlace no existe. Ábrelo otra vez desde el mensaje.', caducado: 'Este enlace ha caducado. Pide otro a tu asesoría: lo que ya habías contestado sigue guardado.',
  bloqueado: 'Este enlace se ha bloqueado porque se han escrito mal los datos varias veces. Pide otro a tu asesoría.', cerrado: 'Tu renta ya está cerrada: no hace falta que mandes nada más.',
}
const dia = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' }).format(new Date(iso))
const tamano = (b: number) => (b < 1_000_000 ? `${Math.max(1, Math.round(b / 1000))} KB` : `${(b / 1_000_000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`)
const aviso = (tono: 'bien' | 'mal') => el('p', null, { class: 'aviso', 'data-tono': tono, role: tono === 'mal' ? 'alert' : 'status', hidden: '' })
let serie = 0

function campo(texto: string, caja: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, ayuda?: string): HTMLElement[] {
  caja.id = `c${serie++}`
  const l: HTMLElement[] = [el('label', texto, { for: caja.id }), caja]
  if (ayuda) { const a = el('p', ayuda, { class: 'ayuda', id: `${caja.id}a` }); caja.setAttribute('aria-describedby', a.id); l.push(a) }
  return l
}
function opciones<T extends string>(titulo: string, lista: readonly { clave: T; nombre: string }[], puesta: T | undefined, alElegir: (v: T) => void): HTMLFieldSetElement {
  const f = el('fieldset', null, { tabindex: '-1' }), caja = el('div', null, { class: 'opciones' }), nombre = `o${serie++}`
  for (const o of lista) {
    const x = el('input', null, { type: 'radio', name: nombre, value: o.clave }), l = el('label')
    x.checked = o.clave === puesta; x.addEventListener('change', () => { f.removeAttribute('aria-invalid'); alElegir(o.clave) }); l.append(x, el('span', o.nombre)); caja.append(l)
  }
  f.append(el('legend', titulo), caja)
  return f
}

function puerta(raiz: HTMLElement, t: string, v: Visto) {
  const form = el('form', null, { class: 'caja', novalidate: '' }), caja = el('input', null, { class: 'clave', maxlength: '6', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' }), fallo = aviso('mal'), boton = el('button', 'Entrar', { type: 'submit', class: 'grande' })
  const decir = (x: string) => { fallo.textContent = x; fallo.hidden = false; boton.disabled = false; boton.textContent = 'Entrar'; caja.focus() }
  form.append(...campo('Los cuatro últimos caracteres de tu DNI o NIE', caja, 'Tres números y la letra. Por ejemplo, de 00000000T serían 000T.'), fallo, boton)
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const clave = caja.value.replace(/[^0-9A-Za-z]/g, '').toUpperCase()
    if (clave.length !== 4) return decir('Escribe los cuatro: tres números y la letra.')
    fallo.hidden = true; boton.disabled = true; boton.textContent = 'Entrando…'
    pedir<Visto>({ accion: 'entrar', t, clave }).then((d) => {
      if (d.estado === 'dentro') return d.visto ? ensenar(raiz, t, clave, d, d.visto) : abrir(raiz, t, clave, d)
      if (d.estado === 'presentada') return presentada(raiz, d)
      if (d.estado === 'clave_mal') return decir(`No coincide. ${d.quedan === 1 ? 'Te queda 1 intento' : `Te quedan ${d.quedan} intentos`}.`)
      soloDice(raiz, 'Tu renta', YA_NO[d.estado] ?? YA_NO.no_existe)
    }).catch((x: Error) => decir(x.message))
  })
  raiz.replaceChildren(el('p', v.despacho, { class: 'empresa' }), el('h1', 'La documentación de tu renta'), el('p', 'Es para comprobar que eres tú.', { class: 'sub' }), form)
}

const euros = (cents: number) => `${(cents / 100).toLocaleString('es-ES', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions)} €`

// REN24 · Ya presentada en Hacienda: qué le sale, cuándo y su justificante.
function presentada(raiz: HTMLElement, d: Visto) {
  const caja = el('section', null, { class: 'caja' }), cuentas = el('dl'), r = d.resultado_cents ?? 0
  const linea = (que: string, cuanto: string) => cuentas.append(el('dt', que), el('dd', cuanto))
  linea(r > 0 ? 'A pagar' : r < 0 ? 'Te devuelven' : 'Resultado', r ? euros(Math.abs(r)) : 'Ni pagas ni te devuelven')
  if (d.presentada_at) linea('Presentada', `El ${dia(d.presentada_at)}`)
  if (d.csv) linea('Código de Hacienda', d.csv)
  caja.append(cuentas, d.justificante ? el('a', 'Descargar el justificante', { class: 'grande', href: d.justificante, rel: 'noreferrer' }) : el('p', 'Si necesitas el justificante en PDF, pídeselo a tu asesoría.', { class: 'sub' }))
  raiz.replaceChildren(el('p', d.despacho, { class: 'empresa' }), el('h1', `Tu renta de ${d.ejercicio} está presentada`), el('p', 'Ya está en Hacienda. Guarda el justificante.', { class: 'sub' }), caja)
}

// REN16 · El resultado, el precio y su visto bueno.
function ensenar(raiz: HTMLElement, t: string, clave: string, d: Visto, v: Ensenada) {
  const caja = el('section', null, { class: 'caja' }), cuentas = el('dl'), fallo = aviso('mal'), pagar = v.resultado_cents > 0, cero = v.resultado_cents === 0
  const linea = (que: string, cuanto: string) => cuentas.append(el('dt', que), el('dd', cuanto))
  linea('Cómo la presentamos', v.modalidad === 'conjunta' ? 'Conjunta' : 'Individual')
  linea('Nuestro trabajo, con IVA', euros(v.precio_cents))
  caja.append(el('p', cero ? 'No te sale nada a pagar ni a devolver' : pagar ? 'Te toca pagar a Hacienda' : 'Hacienda te devuelve', { style: 'margin:0' }), el('p', euros(Math.abs(v.resultado_cents)), { class: 'cifra' }), cuentas)
  if (v.nota) caja.append(el('p', v.nota, { class: 'nota' }))
  const contestar = (accion: 'aprobar' | 'duda', boton: HTMLButtonElement, mientras: string, x: Record<string, unknown> = {}) => {
    const decia = boton.textContent
    fallo.hidden = true; boton.disabled = true; boton.textContent = mientras
    pedir<Visto>({ accion, t, clave, visto: v.id, ...x }).then((q) => {
      if (q.estado !== 'dentro' || !q.visto) return soloDice(raiz, 'Tu renta', YA_NO[q.estado] ?? YA_NO.no_existe)
      ensenar(raiz, t, clave, d, q.visto)
    }).catch((y: Error) => { boton.disabled = false; boton.textContent = decia; fallo.textContent = y.message; fallo.hidden = false })
  }
  const zona = el('section', null, { class: 'caja' })
  if (v.aprobado_at) {
    zona.append(el('h2', 'Qué pasa ahora'), el('p', `${d.despacho ?? 'Tu asesoría'} la presentará a Hacienda con este resultado. Te dirá cómo pagar su trabajo${pagar ? ' y cómo se paga a Hacienda' : ''}.`))
  } else {
    const si = el('button', 'Apruebo mi renta y el precio', { type: 'button', class: 'grande' }), duda = el('textarea', null, { maxlength: '1000' }), preguntar = el('button', v.duda ? 'Cambiar mi duda' : 'Enviar mi duda', { type: 'button', class: 'segundo' })
    duda.value = v.duda ?? ''
    si.addEventListener('click', () => contestar('aprobar', si, 'Guardando…'))
    preguntar.addEventListener('click', () => {
      if (!duda.value.trim()) { fallo.textContent = 'Escribe tu duda.'; fallo.hidden = false; return duda.focus() }
      contestar('duda', preguntar, 'Enviando…', { duda: duda.value.trim() })
    })
    zona.append(el('h2', '¿Te parece bien?'), el('p', 'Al aprobarla, nos autorizas a presentarla a Hacienda con este resultado.'), si,
      ...campo('¿Tienes alguna duda antes?', duda), preguntar, fallo)
  }
  const otra = el('button', 'Ver lo que contesté o subir algo más', { type: 'button', class: 'segundo' })
  otra.addEventListener('click', () => abrir(raiz, t, clave, d))
  raiz.replaceChildren(el('p', d.despacho, { class: 'empresa' }), el('h1', `Tu renta de ${d.ejercicio} está lista`), el('p', d.nombre, { class: 'sub' }),
    ...(v.aprobado_at ? [el('p', `Aprobada el ${dia(v.aprobado_at)}. Gracias.`, { class: 'aviso', 'data-tono': 'bien', role: 'status' })]
      : v.duda_at ? [el('p', 'Hemos recibido tu duda. Te contestamos antes de presentar nada.', { class: 'aviso', 'data-tono': 'bien', role: 'status' })] : []),
    caja, zona, otra)
  window.scrollTo(0, 0)
}

function abrir(raiz: HTMLElement, t: string, clave: string, d: Visto) {
  const ano = d.ejercicio!, r: Respuestas = { ...SIN_RESPUESTAS, ...leerRespuestas(d.respuestas) }, zonas = new Map<string, HTMLElement>(), papeles = [...(d.papeles ?? [])]
  const estado = el('p', null, { class: 'guardado', role: 'status' })
  let reloj = 0, cola: Promise<unknown> = Promise.resolve(), cambios = 0, subiendo = 0, enviando = false
  // Una detrás de otra: así lo último escrito es lo último que se guarda.
  const mandar = (accion: 'guardar' | 'enviar') => { const p = cola.then(() => pedir<Visto>({ accion, t, clave, respuestas: leerRespuestas(r) })); cola = p.catch(() => null); return p }
  const guardar = () => {
    const n = cambios
    estado.textContent = 'Guardando…'
    mandar('guardar').then((x) => { if (x.estado !== 'dentro') soloDice(raiz, 'Tu renta', YA_NO[x.estado] ?? YA_NO.no_existe); else if (n === cambios) estado.textContent = 'Guardado. Puedes seguir otro día con el mismo enlace.' },
      (x: Error) => { estado.textContent = `Sin guardar: ${x.message}` })
  }
  const tocado = () => { cambios++; fallo.hidden = true; for (const z of zonas.values()) z.removeAttribute('aria-invalid'); if (enviando) return; window.clearTimeout(reloj); reloj = window.setTimeout(guardar, 1200) }
  const de = (donde: string, z: HTMLElement) => { zonas.set(donde, z); return z }
  const escribir = (caja: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, puesto: string | undefined, poner: (v: string) => void) => {
    caja.value = puesto ?? ''
    caja.addEventListener(caja instanceof HTMLSelectElement ? 'change' : 'input', () => { caja.removeAttribute('aria-invalid'); poner(caja.value); tocado() })
    return caja
  }

  const cajaPapeles = (pregunta: ClavePapel, titulo: string, explica: string) => {
    const zona = el('div', null, { class: 'documentos' }), lista = el('ul'), entrada = el('input', null, { type: 'file', multiple: '', accept: 'application/pdf,image/*,.heic,.heif,.pdf', 'aria-label': `Subir documentos: ${titulo}` }), boton = el('label', null, { class: 'subir' })
    const linea = (nombre: string, debajo: string, mal = false) => { const li = el('li', null, mal ? { 'data-mal': 'true' } : {}), s = el('span', nombre); s.append(el('small', debajo)); li.append(s); return li }
    const pintar = (p: Papel) => {
      const li = linea(p.nombre, `Subido · ${tamano(p.bytes)}${p.visto ? ' · tu asesoría ya lo ha abierto' : ''}`)
      if (!p.visto) {
        const q = el('button', 'Quitar', { type: 'button', class: 'quitar', 'aria-label': `Quitar ${p.nombre}` })
        q.addEventListener('click', () => { q.disabled = true; pedir({ accion: 'quitar', t, clave, papel: p.id }).then(() => { papeles.splice(papeles.indexOf(p), 1); li.remove() }, (x: Error) => { q.disabled = false; li.querySelector('small')!.textContent = x.message }) })
        li.append(q)
      }
      return li
    }
    const subir = async (f: File) => {
      let li = linea(f.name, 'Subiendo…')
      const cambiar = (n: HTMLLIElement) => { li.replaceWith(n); li = n }
      const mal = (x: string) => {
        const n = linea(f.name, x, true), q = el('button', 'Cerrar', { type: 'button', class: 'quitar', 'aria-label': `Cerrar el aviso de ${f.name}` })
        n.setAttribute('role', 'alert'); q.addEventListener('click', () => n.remove()); n.append(q); cambiar(n)
      }
      lista.append(li)
      const tipo = tipoDe(f.name, f.type)
      if (!tipo) return mal('Solo se pueden subir PDF y fotos.')
      if (!f.size) return mal('Ese fichero está vacío.')
      if (f.size > BYTES_PAPEL) return mal('Pasa de 15 MB. Haz una foto con menos calidad o divídelo.')
      subiendo++
      try {
        const s = await pedir<{ papel: string; subir: string; tipo: string }>({ accion: 'pedir', t, clave, pregunta, nombre: f.name, tipo, bytes: f.size })
        if (!s.subir) throw new Error('Este enlace ya no vale. Vuelve a abrirlo desde el mensaje.')
        const q = await fetch(s.subir, { method: 'PUT', headers: { 'Content-Type': s.tipo }, body: f }).catch(() => null)
        if (!q?.ok) throw new Error('No ha llegado. Mira si tienes internet y súbelo otra vez.')
        await pedir({ accion: 'hecho', t, clave, papel: s.papel })
        const p: Papel = { id: s.papel, pregunta, nombre: f.name, bytes: f.size, visto: false }
        papeles.push(p); cambiar(pintar(p))
      } catch (x) { mal((x as Error).message) } finally { subiendo-- }
    }
    entrada.addEventListener('change', () => { const fs = [...(entrada.files ?? [])]; entrada.value = ''; void (async () => { for (const f of fs) await subir(f) })() })
    for (const p of papeles) if (p.pregunta === pregunta) lista.append(pintar(p))
    boton.append(entrada, el('span', 'Subir fotos o PDF'))
    zona.append(el('b', titulo), el('p', explica, { class: 'ayuda', style: 'margin-bottom:10px' }), lista, boton)
    return zona
  }

  // ── Tú y tu familia ──
  const familiar = (p: Familiar, quien: string) => [
    ...campo(`Nombre y apellidos ${quien}`, escribir(el('input', null, { maxlength: '120', autocomplete: 'off' }), p.nombre, (v) => { p.nombre = v })),
    ...campo(`Fecha de nacimiento ${quien}`, escribir(el('input', null, { type: 'date', min: '1900-01-01', max: `${ano}-12-31` }), p.nacimiento, (v) => { p.nacimiento = v })),
  ]
  const personas = (que: 'hijos' | 'mayores', uno: string, anadir: string) => {
    const zona = el('div'), pintar = (llevar = false) => {
      for (const k of [...zonas.keys()]) if (k.startsWith(`${que}-`)) zonas.delete(k)
      const cajas = r[que].map((p, i) => {
        const caja = el('div', null, { class: 'persona', role: 'group', 'aria-label': `${uno} ${i + 1}` }), cabeza = el('div', null, { class: 'cabeza' }), q = el('button', 'Quitar', { type: 'button', class: 'quitar', 'aria-label': `Quitar: ${uno.toLowerCase()} ${i + 1}` })
        q.addEventListener('click', () => { r[que] = r[que].filter((x) => x !== p); pintar(); tocado() })
        cabeza.append(el('b', `${uno} ${i + 1}`), q); caja.append(cabeza, ...familiar(p, ''))
        return de(`${que}-${i}`, caja)
      })
      const mas = el('button', anadir, { type: 'button', class: 'segundo' })
      mas.hidden = r[que].length >= 12
      mas.addEventListener('click', () => { r[que] = [...r[que], { nombre: '', nacimiento: '' }]; pintar(true) })
      zona.replaceChildren(...cajas, mas)
      if (llevar) cajas.at(-1)?.querySelector('input')?.focus()
    }
    pintar()
    return zona
  }
  const casa = el('section', null, { class: 'caja' }), comunidad = el('select'), nacimiento = escribir(el('input', null, { type: 'date', min: '1900-01-01', max: `${ano}-12-31`, autocomplete: 'bday' }), r.nacimiento, (v) => { r.nacimiento = v })
  comunidad.append(el('option', 'Elegir', { value: '' }), ...COMUNIDADES_RENTA.map((c) => el('option', c.nombre, { value: c.clave })))
  escribir(comunidad, r.comunidad, (v) => { r.comunidad = v || undefined })
  const alquiler = el('div'), pintarAlquiler = () => alquiler.replaceChildren(...(r.vivienda === 'alquiler' ? [cajaPapeles('alquiler', 'Tu alquiler', `El contrato y los recibos o transferencias de ${ano}. En muchos casos desgrava.`)] : []))
  const vivienda = opciones('La casa en la que vives', VIVIENDAS, r.vivienda, (v) => { r.vivienda = v; pintarAlquiler(); tocado() })
  casa.append(el('h2', 'Tú y tu casa'), ...campo('Tu fecha de nacimiento', nacimiento), ...campo(`Dónde vivías el 31 de diciembre de ${ano}`, comunidad), vivienda, alquiler)
  de('nacimiento', nacimiento); de('comunidad', comunidad); de('vivienda', vivienda); pintarAlquiler()

  const familia = el('section', null, { class: 'caja' }), conyuge = el('div')
  const pintarConyuge = () => {
    if (r.civil !== 'casado') return conyuge.replaceChildren()
    r.conyuge ??= { nombre: '', nacimiento: '' }
    const caja = el('div', null, { class: 'persona' })
    caja.append(...familiar(r.conyuge, 'de tu cónyuge')); conyuge.replaceChildren(de('conyuge', caja))
  }
  const civil = opciones(`Cómo estabas el 31 de diciembre de ${ano}`, CIVILES, r.civil, (v) => { r.civil = v; pintarConyuge(); for (const p of pintarQuien) p(); tocado() })
  familia.append(el('h2', 'Tu familia'), civil, conyuge,
    el('p', 'Hijos menores de 25 años que viven contigo, o de cualquier edad si tienen una discapacidad', { style: 'font-weight:600;margin:18px 0 0' }), personas('hijos', 'Hijo o hija', 'Añadir un hijo o una hija'),
    el('p', 'Padres o abuelos que viven contigo y casi no tienen ingresos', { style: 'font-weight:600;margin:18px 0 0' }), personas('mayores', 'Familiar', 'Añadir un familiar'),
    ...campo('Si alguien de la familia tiene una discapacidad reconocida, di quién y de qué grado', escribir(el('input', null, { maxlength: '300', autocomplete: 'off' }), r.discapacidad, (v) => { r.discapacidad = v }), 'Si no hay nadie, déjalo vacío.'),
    cajaPapeles('familia', 'Documentos de la familia', 'Solo si los tienes: libro de familia si es la primera vez, título de familia numerosa, certificado de discapacidad o convenio de divorcio.'))
  de('civil', civil)

  // ── Los apartados ──
  const pintarQuien: (() => void)[] = []
  const apartado = (p: Pregunta) => {
    const caja = el('section', null, { class: 'caja' }), dentro = el('div'), zona = el('div')
    const poner = (quien: Quien) => {
      const antes = r.apartados[p.clave]?.quien
      r.apartados[p.clave] = { quien, detalle: r.apartados[p.clave]?.detalle ?? '' }
      const si = (q?: Quien) => !!q && q !== 'no'
      if (si(antes) !== si(quien) || !dentro.childElementCount) pintarDentro()
    }
    const pintarDentro = () => {
      const q = r.apartados[p.clave]
      // Si dice que no pero ya había subido algo, lo subido se sigue viendo.
      if (!q || (q.quien === 'no' && !papeles.some((x) => x.pregunta === p.clave))) return dentro.replaceChildren()
      dentro.replaceChildren(cajaPapeles(p.clave, 'Qué nos hace falta', p.papeles.replaceAll('{ano}', String(ano))),
        ...campo('Algo que debamos saber (opcional)', escribir(el('textarea', null, { maxlength: '1000' }), q.detalle, (v) => { r.apartados[p.clave]!.detalle = v })))
    }
    const pintar = () => {
      const casado = r.civil === 'casado', q = r.apartados[p.clave]
      if (q && !casado && (q.quien === 'dos' || q.quien === 'conyuge')) q.quien = 'yo'
      const lista: { clave: Quien; nombre: string }[] = casado
        ? [{ clave: 'no', nombre: 'No' }, { clave: 'yo', nombre: 'Sí, yo' }, { clave: 'conyuge', nombre: 'Sí, mi cónyuge' }, { clave: 'dos', nombre: 'Sí, los dos' }, { clave: 'nose', nombre: 'No lo sé' }]
        : [{ clave: 'no', nombre: 'No' }, { clave: 'yo', nombre: 'Sí' }, { clave: 'nose', nombre: 'No lo sé' }]
      zona.replaceChildren(de(p.clave, opciones(p.pregunta.replaceAll('{ano}', String(ano)), lista, q?.quien, (v) => { poner(v); tocado() })))
    }
    pintarQuien.push(pintar); pintar(); pintarDentro()
    caja.append(el('h2', p.titulo), zona, dentro)
    return caja
  }

  const mas = el('section', null, { class: 'caja' })
  mas.append(el('h2', 'Para acabar'), ...campo('¿Algo más que debamos saber?', escribir(el('textarea', null, { maxlength: '2000' }), r.aparte, (v) => { r.aparte = v }), 'Una herencia, una mudanza, un cambio en la familia, dinero en otro país…'),
    cajaPapeles('anterior', `Tu renta de ${ano - 1}`, 'Solo si no te la hicimos nosotros. Basta con el PDF que da Hacienda.'), cajaPapeles('mas', 'Otros documentos', 'Lo que no encaje en ningún sitio.'))

  const fallo = aviso('mal'), enviar = el('button', d.enviado_at ? 'Enviar otra vez' : 'Enviar', { type: 'button', class: 'grande' })
  const decir = (x: string, z?: HTMLElement) => {
    fallo.textContent = x; fallo.hidden = false
    for (const o of zonas.values()) o.removeAttribute('aria-invalid')
    if (!z) return
    z.setAttribute('aria-invalid', 'true')
    const foco = z.matches('input, select') ? z : z.querySelector<HTMLElement>('input') ?? z
    foco.focus(); z.scrollIntoView({ block: 'center' })
  }
  enviar.addEventListener('click', () => {
    if (enviando) return
    const falta = loQueFalta(leerRespuestas(r), ano)
    if (falta) return decir(falta.frase, zonas.get(falta.donde))
    if (subiendo) return decir('Espera a que acabe de subir el último documento.')
    fallo.hidden = true; enviando = true; enviar.disabled = true; enviar.textContent = 'Enviando…'; window.clearTimeout(reloj)
    const otra = () => { enviando = false; enviar.disabled = false; enviar.textContent = 'Enviar' }
    mandar('enviar').then((x) => {
      if (x.estado !== 'dentro') return soloDice(raiz, 'Tu renta', YA_NO[x.estado] ?? YA_NO.no_existe)
      const n = papeles.length, volver = el('button', 'Añadir o cambiar algo', { type: 'button', class: 'segundo' }), caja = el('section', null, { class: 'caja' })
      volver.addEventListener('click', () => abrir(raiz, t, clave, { ...d, respuestas: r, papeles, enviado_at: x.enviado_at ?? new Date().toISOString() }))
      caja.append(el('p', n ? `Hemos recibido tus respuestas y ${n === 1 ? '1 documento' : `${n} documentos`}.` : 'Hemos recibido tus respuestas, sin ningún documento.'), el('p', `Si te falta algo, vuelve a abrir este enlace${d.caduca_at ? ` hasta el ${dia(d.caduca_at)}` : ''}.`), volver)
      raiz.replaceChildren(el('p', d.despacho, { class: 'empresa' }), el('p', 'Enviado. Ya lo tenemos.', { class: 'aviso', 'data-tono': 'bien', role: 'status' }), caja)
      window.scrollTo(0, 0)
    }).catch((x: Error) => { otra(); decir(x.message) })
  })

  const cabeza: HTMLElement[] = [el('p', d.despacho, { class: 'empresa' }), el('h1', `Tu renta de ${ano}`), el('p', [d.nombre, d.caduca_at ? `Puedes entrar hasta el ${dia(d.caduca_at)}.` : null].filter(Boolean).join('. '), { class: 'sub' })]
  if (d.enviado_at) cabeza.push(el('p', `Nos lo mandaste el ${dia(d.enviado_at)}. Si cambias algo, dale otra vez a «Enviar».`, { class: 'aviso', 'data-tono': 'bien', role: 'status' }))
  raiz.replaceChildren(...cabeza, el('p', 'Contesta lo que sepas y sube lo que tengas a mano. Se guarda solo y puedes seguir otro día.'), casa, familia, ...PREGUNTAS.map(apartado), mas, fallo, enviar, estado,
    el('p', `${d.despacho ?? 'Tu asesoría'} usa estos datos y documentos solo para preparar tu renta. Los ve quien la lleva.`, { class: 'ayuda', style: 'text-align:center' }))
  window.scrollTo(0, 0)
}

async function arrancar() {
  const raiz = document.getElementById('mi-renta')!, t = window.location.hash.slice(1)
  if (!esLlave(t)) return soloDice(raiz, 'Tu renta', 'Este enlace no está completo. Ábrelo otra vez desde el mensaje.')
  try {
    const v = await pedir<Visto>({ accion: 'entrar', t })
    ponerColor(raiz, v.color)
    if (v.estado === 'pide_clave') puerta(raiz, t, v)
    else soloDice(raiz, 'Tu renta', YA_NO[v.estado] ?? YA_NO.no_existe)
  } catch (x) { soloDice(raiz, 'Tu renta', (x as Error).message) }
}

window.addEventListener('hashchange', () => void arrancar())
void arrancar()
