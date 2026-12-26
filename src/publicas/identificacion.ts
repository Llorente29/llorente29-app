// src/publicas/identificacion.ts
//
// La página en la que un cliente nuevo dice quién es y sube su documento, sin cuenta (identificarme.html#<llave>). Una entrada aparte de Vite, sin
// la app ni React, porque la abre el cliente desde el móvil, después de aceptar o pagar su presupuesto.
//
//   · La llave va detrás de la almohadilla: el navegador no la manda al pedir la página, y no queda en los registros del servidor.
//   · Lo que escribe no se guarda hasta que le da a «Enviar», y el servidor nunca se lo devuelve: el enlace podría acabar en otras manos.
//   · Los documentos sí van subiendo uno a uno. Todo pasa por la función de borde conta-identificacion.
// Todo lo que viene de la base se pinta como TEXTO (textContent), nunca como HTML. La recorre scripts/crm/capturas-emb1/pagina-identificacion.mjs.
import { formatearIban, validarIban } from '@/modules/conta/lib/iban'
import { validarNifEs } from '@/modules/conta/lib/nif'
import { leerIdentificacion, loQueFalta, VACIA, type Identificacion, type QuePapel, type Titular } from '../../supabase/functions/_shared/identificacion/datos'
import { BYTES_PAPEL, tipoDe } from '../../supabase/functions/_shared/renta/papeles'
import { el, esLlave, ponerColor, soloDice } from './llamar'
import { TEXTO_MANDATO } from './textoMandato'

const URL_BASE = import.meta.env.VITE_SUPABASE_URL as string | undefined
const CLAVE = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const TITULO = 'Tus datos'

interface Papel { id: string; que: QuePapel; nombre: string; bytes: number; visto: boolean }
interface Visto {
  estado: string; despacho?: string; color?: string | null; enviado_at?: string; se_le_pide?: string | null; ya_envio?: boolean; caduca_at?: string
  pide_cuenta?: boolean; acreedor?: { nombre: string | null; identificador: string | null }; papeles?: Papel[]
}

async function pedir<T>(cuerpo: Record<string, unknown>): Promise<T> {
  if (!URL_BASE || !CLAVE) throw new Error('Esta página no está bien configurada. Avisa a quien te mandó el enlace.')
  const r = await fetch(`${URL_BASE}/functions/v1/conta-identificacion`, { method: 'POST', headers: { apikey: CLAVE, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
    .catch(() => { throw new Error('No se ha podido conectar. Mira si tienes internet e inténtalo de nuevo.') })
  const d = await r.json().catch(() => null) as ({ ok?: boolean; frase?: string } & T) | null
  if (!r.ok || !d?.ok) throw new Error(d?.frase || 'No se ha podido conectar. Inténtalo de nuevo en un momento.')
  return d
}
const YA_NO: Readonly<Record<string, string>> = {
  no_existe: 'Este enlace no existe. Ábrelo otra vez desde el mensaje.', caducado: 'Este enlace ya no vale. Pide otro a tu asesoría.',
}
const dia = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' }).format(new Date(iso))
const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
const tamano = (b: number) => (b < 1_000_000 ? `${Math.max(1, Math.round(b / 1000))} KB` : `${(b / 1_000_000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`)
let serie = 0

function campo(texto: string, caja: HTMLInputElement | HTMLTextAreaElement, ayuda?: string): HTMLElement[] {
  caja.id = `c${serie++}`
  const l: HTMLElement[] = [el('label', texto, { for: caja.id }), caja]
  if (ayuda) { const a = el('p', ayuda, { class: 'ayuda', id: `${caja.id}a` }); caja.setAttribute('aria-describedby', a.id); l.push(a) }
  return l
}
function opciones<T extends string>(titulo: string, lista: readonly (readonly [T, string])[], puesta: T | undefined, alElegir: (v: T) => void): HTMLFieldSetElement {
  const f = el('fieldset', null, { tabindex: '-1' }), caja = el('div', null, { class: 'opciones' }), nombre = `o${serie++}`
  for (const [clave, dice] of lista) {
    const x = el('input', null, { type: 'radio', name: nombre, value: clave }), l = el('label')
    x.checked = clave === puesta; x.addEventListener('change', () => { f.removeAttribute('aria-invalid'); alElegir(clave) }); l.append(x, el('span', dice)); caja.append(l)
  }
  f.append(el('legend', titulo), caja)
  return f
}

function recibido(raiz: HTMLElement, v: Visto) {
  const caja = el('section', null, { class: 'caja' })
  caja.append(el('h2', 'Qué pasa ahora'), el('p', `${v.despacho ?? 'Tu asesoría'} lo revisa y, en cuanto esté bien, empieza a trabajar contigo. Si falta algo, te lo dirá.`))
  raiz.replaceChildren(el('p', v.despacho, { class: 'empresa' }), el('p', `Recibido${v.enviado_at ? ` el ${dia(v.enviado_at)}` : ''}. Ya lo tenemos.`, { class: 'aviso', 'data-tono': 'bien', role: 'status' }), caja)
  window.scrollTo(0, 0)
}

function abrir(raiz: HTMLElement, t: string, v: Visto) {
  const d: Identificacion = structuredClone(VACIA), papeles = [...(v.papeles ?? [])], zonas = new Map<string, HTMLElement>()
  let subiendo = 0, iban = '', acepta = false
  const de = <E extends HTMLElement>(donde: string, z: E) => { zonas.set(donde, z); return z }
  const caja = (titulo: string, ...dentro: HTMLElement[]) => { const s = el('section', null, { class: 'caja' }); s.append(el('h2', titulo), ...dentro); return s }
  const escribir = (atributos: Record<string, string>, puesto: string, poner: (x: string) => void, largo = false) => {
    const x = largo ? el('textarea', null, atributos) : el('input', null, { type: 'text', ...atributos })
    x.value = puesto; x.addEventListener('input', () => { x.removeAttribute('aria-invalid'); poner(x.value) })
    return x
  }

  const cajaPapeles = (que: QuePapel, titulo: string, explica: string) => {
    const zona = el('div', null, { class: 'documentos', tabindex: '-1' }), lista = el('ul'), boton = el('label', null, { class: 'subir' })
    const entrada = el('input', null, { type: 'file', multiple: '', accept: 'application/pdf,image/*,.heic,.heif,.pdf', 'aria-label': `Subir: ${titulo}` })
    const linea = (nombre: string, debajo: string, mal = false) => { const li = el('li', null, mal ? { 'data-mal': 'true' } : {}), s = el('span', nombre); s.append(el('small', debajo)); li.append(s); return li }
    const pintar = (p: Papel) => {
      const li = linea(p.nombre, `Subido · ${tamano(p.bytes)}`)
      if (p.visto) return li
      const q = el('button', 'Quitar', { type: 'button', class: 'quitar', 'aria-label': `Quitar ${p.nombre}` })
      q.addEventListener('click', () => { q.disabled = true; pedir({ accion: 'quitar', t, papel: p.id }).then(() => { papeles.splice(papeles.indexOf(p), 1); li.remove() }, (x: Error) => { q.disabled = false; li.querySelector('small')!.textContent = x.message }) })
      li.append(q)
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
        const s = await pedir<{ papel: string; subir: string; tipo: string }>({ accion: 'pedir', t, que, nombre: f.name, tipo, bytes: f.size })
        if (!s.subir) throw new Error('Este enlace ya no vale. Vuelve a abrirlo desde el mensaje.')
        const q = await fetch(s.subir, { method: 'PUT', headers: { 'Content-Type': s.tipo }, body: f }).catch(() => null)
        if (!q?.ok) throw new Error('No ha llegado. Mira si tienes internet y súbelo otra vez.')
        await pedir({ accion: 'hecho', t, papel: s.papel })
        const p: Papel = { id: s.papel, que, nombre: f.name, bytes: f.size, visto: false }
        papeles.push(p); cambiar(pintar(p)); zona.removeAttribute('aria-invalid')
      } catch (x) { mal((x as Error).message) } finally { subiendo-- }
    }
    entrada.addEventListener('change', () => { const fs = [...(entrada.files ?? [])]; entrada.value = ''; void (async () => { for (const f of fs) await subir(f) })() })
    for (const p of papeles) if (p.que === que) lista.append(pintar(p))
    boton.append(entrada, el('span', 'Subir foto o PDF'))
    zona.append(el('b', titulo), el('p', explica, { class: 'ayuda', style: 'margin-bottom:10px' }), lista, boton)
    return de(que, zona)
  }

  const fallo = el('p', null, { class: 'aviso', 'data-tono': 'mal', role: 'alert', hidden: '' })
  const decir = (x: string, z?: HTMLElement) => {
    fallo.textContent = x; fallo.hidden = false
    for (const o of zonas.values()) o.removeAttribute('aria-invalid')
    if (!z) return
    z.setAttribute('aria-invalid', 'true')
    const foco = z.matches('input, textarea, .documentos') ? z : z.querySelector<HTMLElement>('input') ?? z
    foco.focus(); z.scrollIntoView({ block: 'center' })
  }
  const enviar = el('button', 'Enviar', { type: 'button', class: 'grande' })
  const mandar = (cuerpo: Record<string, unknown>) => {
    if (subiendo) return decir('Espera a que acabe de subir el último documento.')
    fallo.hidden = true; enviar.disabled = true; enviar.textContent = 'Enviando…'
    pedir<Visto>({ accion: 'enviar', t, ...cuerpo }).then((x) => {
      if (x.estado !== 'enviado') return soloDice(raiz, TITULO, YA_NO[x.estado] ?? YA_NO.caducado)
      recibido(raiz, { ...v, enviado_at: x.enviado_at })
    }).catch((x: Error) => { enviar.disabled = false; enviar.textContent = 'Enviar'; decir(x.message) })
  }
  const cabeza = (titulo: string, sub: string) => [el('p', v.despacho, { class: 'empresa' }), el('h1', titulo), el('p', sub, { class: 'sub' })]

  // ── Se le ha pedido algo más: contestar y subir, sin volver a escribirlo todo ──
  if (v.ya_envio) {
    let respuesta = ''
    const otra = el('button', 'Volver a escribir mis datos', { type: 'button', class: 'segundo' })
    otra.addEventListener('click', () => abrir(raiz, t, { ...v, ya_envio: false, papeles }))
    enviar.addEventListener('click', () => { if (!respuesta.trim()) return decir('Escribe una respuesta, aunque sea corta.', zonas.get('respuesta')); mandar({ respuesta }) })
    raiz.replaceChildren(...cabeza('Falta un detalle', 'Lo demás ya lo tenemos.'), caja('Qué nos hace falta', el('p', v.se_le_pide, { class: 'nota' }),
      cajaPapeles('otro', 'Documentos', 'Si te hemos pedido alguno, súbelo aquí.'), ...campo('Tu respuesta', de('respuesta', escribir({ maxlength: '1000' }, '', (x) => { respuesta = x }, true)))), fallo, enviar, otra)
    window.scrollTo(0, 0)
    return
  }

  // ── Quién eres ──
  const r = d.representante, quien = el('div'), duenos = el('div')
  const texto = (donde: string, etiqueta: string, puesto: string, poner: (x: string) => void, x: Record<string, string> = {}, ayuda?: string) => campo(etiqueta, de(donde, escribir({ maxlength: '140', ...x }, puesto, poner)), ayuda)
  const titular = (o: Titular, i: number) => {
    const c = el('div', null, { class: 'persona', role: 'group', 'aria-label': `Dueño ${i + 1}` }), arriba = el('div', null, { class: 'cabeza' }), q = el('button', 'Quitar', { type: 'button', class: 'quitar', 'aria-label': `Quitar el dueño ${i + 1}` })
    q.addEventListener('click', () => { d.titulares.splice(i, 1); pintarDuenos() }); arriba.append(el('b', `Dueño ${i + 1}`), q)
    const parte = escribir({ inputmode: 'decimal', maxlength: '6', autocomplete: 'off' }, o.porcentaje === null ? '' : String(o.porcentaje).replace('.', ','), (x) => { const n = Number(x.replace(',', '.').replace('%', '').trim()); o.porcentaje = x.trim() && Number.isFinite(n) ? n : null })
    c.append(arriba, ...campo('Nombre y apellidos', escribir({ maxlength: '140', autocomplete: 'off' }, o.nombre, (x) => { o.nombre = x })), ...campo('DNI, NIE o pasaporte', escribir({ maxlength: '20', autocomplete: 'off' }, o.nif, (x) => { o.nif = x })),
      ...campo('Qué parte tiene, en %', parte), ...campo('Fecha de nacimiento', escribir({ type: 'date', min: '1900-01-01', max: hoy() }, o.nacimiento, (x) => { o.nacimiento = x })),
      ...campo('Nacionalidad', escribir({ maxlength: '60' }, o.nacionalidad, (x) => { o.nacionalidad = x })), ...campo('País en el que vive', escribir({ maxlength: '60' }, o.residencia, (x) => { o.residencia = x })))
    return de(`titular-${i}`, c)
  }
  const pintarDuenos = (llevar = false) => {
    for (const k of [...zonas.keys()]) if (/^titular/.test(k) || k === 'administradores') zonas.delete(k)
    if (d.tipo !== 'empresa') return duenos.replaceChildren()
    const nadie = el('input', null, { type: 'checkbox' }), l = el('label', null, { class: 'marca' }), mas = el('button', d.titulares.length ? 'Añadir otro dueño' : 'Añadir un dueño', { type: 'button', class: 'segundo' }), zona = el('div', null, { tabindex: '-1' })
    nadie.checked = d.sin_titulares; nadie.addEventListener('change', () => { d.sin_titulares = nadie.checked; pintarDuenos() }); l.append(nadie, el('span', 'Nadie tiene más del 25 %'))
    mas.hidden = d.titulares.length >= 3 || d.sin_titulares
    mas.addEventListener('click', () => { d.titulares.push({ nombre: '', nif: '', porcentaje: null, nacimiento: '', nacionalidad: 'España', residencia: 'España' }); pintarDuenos(true) })
    const cajas = d.sin_titulares ? [] : d.titulares.map(titular)
    zona.append(...cajas, mas, ...(d.titulares.length ? [] : [l]), ...(d.sin_titulares && !d.titulares.length ? texto('administradores', 'Quién administra la empresa', d.administradores, (x) => { d.administradores = x }, { maxlength: '500' }, 'Nombre y DNI de cada administrador.') : []))
    duenos.replaceChildren(caja('Los dueños de la empresa', el('p', 'Las personas que tienen más del 25 %, directamente o a través de otra empresa.'), de('titulares', zona)))
    if (llevar) cajas.at(-1)?.querySelector('input')?.focus()
  }
  const pintarQuien = () => {
    const empresa = d.tipo === 'empresa'
    for (const k of [...zonas.keys()]) if (/^(r\.|nombre|nif|domicilio|actividad|dni_|escrituras)/.test(k)) zonas.delete(k)
    const fecha = (donde: string, etiqueta: string, puesto: string, poner: (x: string) => void, x: Record<string, string>, ayuda?: string) => campo(etiqueta, de(donde, escribir({ type: 'date', ...x }, puesto, poner)), ayuda)
    quien.replaceChildren(
      ...(empresa ? [caja('La empresa', ...texto('nombre', 'Nombre de la empresa', d.nombre, (x) => { d.nombre = x }, { maxlength: '200', autocomplete: 'organization' }, 'Como sale en las escrituras.'), ...texto('nif', 'NIF de la empresa', d.nif, (x) => { d.nif = x }, { maxlength: '20', autocomplete: 'off' }),
        ...texto('domicilio', 'Domicilio de la empresa', d.domicilio, (x) => { d.domicilio = x }, { maxlength: '300' }),
        cajaPapeles('escrituras', 'Escrituras', 'Las de constitución y el poder de quien firma, o un certificado del Registro Mercantil.'))] : []),
      caja(empresa ? 'Tú, que firmas por la empresa' : 'Quién eres', ...texto('r.nombre', 'Nombre y apellidos', r.nombre, (x) => { r.nombre = x }, { autocomplete: 'name' }), ...texto('r.nif', 'DNI o NIE', r.nif, (x) => { r.nif = x }, { maxlength: '20', autocomplete: 'off' }),
        ...fecha('r.caduca', 'Cuándo caduca', r.caduca, (x) => { r.caduca = x }, { min: hoy() }, 'Viene en el propio documento.'),
        ...fecha('r.nacimiento', 'Fecha de nacimiento', r.nacimiento, (x) => { r.nacimiento = x }, { min: '1900-01-01', max: hoy(), autocomplete: 'bday' }),
        ...texto('r.lugar', 'Dónde naciste', r.lugar, (x) => { r.lugar = x }, { maxlength: '120' }, 'Ciudad y país.'), ...texto('r.nacionalidad', 'Nacionalidad', r.nacionalidad, (x) => { r.nacionalidad = x }, { maxlength: '60' }),
        ...(empresa ? texto('r.cargo', 'Tu cargo en la empresa', r.cargo, (x) => { r.cargo = x }, { maxlength: '80' }, 'Por ejemplo, administrador único.') : texto('domicilio', 'Domicilio', d.domicilio, (x) => { d.domicilio = x }, { maxlength: '300', autocomplete: 'street-address' })),
        ...texto('telefono', 'Teléfono (opcional)', d.telefono, (x) => { d.telefono = x }, { type: 'tel', maxlength: '30', autocomplete: 'tel' }),
        cajaPapeles('dni_delante', 'Tu documento, por delante', 'DNI, NIE o pasaporte, que se lea bien y sin brillos.'), cajaPapeles('dni_detras', 'Tu documento, por detrás', 'Si es un pasaporte, no hace falta.')),
      caja(empresa ? 'A qué se dedica la empresa' : 'A qué te dedicas', ...campo('Cuéntalo en una o dos frases', de('actividad', escribir({ maxlength: '500' }, d.actividad, (x) => { d.actividad = x }, true)), 'Por ejemplo: un bar con cuatro empleados.')))
    pintarDuenos()
  }

  // ── Lo que pregunta la ley ──
  const cual = el('div'), otro = el('div')
  const paraMi = opciones('¿Contratas para ti o para tu empresa?', [['si', 'Sí'], ['no', 'No, para otra persona']] as const, undefined, (x) => { d.cuenta_propia = x === 'si'; otro.replaceChildren(...(d.cuenta_propia ? [] : campo('Para quién', escribir({ maxlength: '300' }, d.por_cuenta_de, (y) => { d.por_cuenta_de = y })))) })
  const cargo = opciones('¿Tú, un familiar directo o un socio tenéis, o habéis tenido hace poco, un cargo público importante?', [['no', 'No'], ['si', 'Sí']] as const, undefined, (x) => { d.cargo_publico = x === 'si'; cual.replaceChildren(...(d.cargo_publico ? campo('Quién y qué cargo', escribir({ maxlength: '300' }, d.cargo_publico_cual, (y) => { d.cargo_publico_cual = y })) : [])) })
  const ley = caja('Dos preguntas más', de('cuenta_propia', paraMi), otro, de('cargo_publico', cargo), el('p', 'Por ejemplo, en el Gobierno, un parlamento, un ayuntamiento grande, un juzgado superior o la dirección de una empresa pública.', { class: 'ayuda' }), cual)

  // ── La cuenta de los recibos ──
  const banco = el('div')
  if (v.pide_cuenta) {
    const ayuda = 'Las dos letras del país y los números. Si prefieres darla otro día, déjalo en blanco.', c = de('iban', escribir({ autocomplete: 'off', spellcheck: 'false', placeholder: 'ES00 0000 0000 0000 0000 0000' }, '', (x) => { iban = x })), marca = el('input', null, { type: 'checkbox' }), l = de('acepta', el('label', null, { class: 'marca' })), piezas = campo('IBAN', c, ayuda), mas = el('details')
    c.addEventListener('blur', () => { const q = iban.trim() ? validarIban(iban) : null; piezas[2].textContent = !q ? ayuda : q.ok ? `Correcto: ${formatearIban(q.normalizado)}` : q.motivo })
    marca.addEventListener('change', () => { acepta = marca.checked }); l.append(marca, el('span', `Autorizo a ${v.acreedor?.nombre ?? v.despacho ?? 'la asesoría'} a pasar los recibos por esta cuenta`))
    mas.append(el('summary', 'Qué autorizo exactamente'), el('p', TEXTO_MANDATO), ...(v.acreedor?.identificador ? [el('p', `Identificador del acreedor: ${v.acreedor.identificador}`)] : []))
    banco.append(caja('Tu cuenta para los recibos', el('p', 'El primer mes ya lo pagas con el presupuesto. Los siguientes se cobran por el banco.'), ...piezas, l, mas))
  }

  enviar.addEventListener('click', () => {
    const limpio = leerIdentificacion(d), falta = loQueFalta(limpio, papeles, hoy())
    if (falta && !(falta.donde === 'dni_delante' && subiendo)) return decir(falta.frase, zonas.get(falta.donde))
    const suyo = validarNifEs(limpio.representante.nif)
    if (!suyo.ok) return decir('Ese DNI o NIE no es correcto: revisa los números y la letra.', zonas.get('r.nif'))
    if (limpio.tipo === 'empresa' && !validarNifEs(limpio.nif).ok) return decir('Ese NIF de empresa no es correcto: revísalo.', zonas.get('nif'))
    if (iban.trim()) {
      const q = validarIban(iban)
      if (!q.ok) return decir(q.motivo, zonas.get('iban'))
      if (!acepta) return decir('Para usar esa cuenta, marca que autorizas los recibos.', zonas.get('acepta'))
    }
    mandar({ datos: limpio, ...(iban.trim() ? { iban, acepta } : {}) })
  })
  const tipo = opciones('¿Quién contrata?', [['persona', 'Yo, como persona o autónomo'], ['empresa', 'Una empresa']] as const, d.tipo, (x) => { d.tipo = x; pintarQuien() })
  const primera = el('section', null, { class: 'caja' }); primera.append(tipo); pintarQuien()
  raiz.replaceChildren(...cabeza('Dinos quién eres', `La ley pide a las asesorías identificar a cada cliente antes de empezar. Son unos cinco minutos: ten a mano tu DNI.${v.caduca_at ? ` Puedes hacerlo hasta el ${dia(v.caduca_at)}.` : ''}`),
    primera, quien, duenos, ley, banco, fallo, enviar,
    el('p', `${v.despacho ?? 'Tu asesoría'} guarda estos datos y documentos porque se lo exige la Ley 10/2010, de prevención del blanqueo de capitales, y solo para eso. Los conserva diez años después de que dejes de ser cliente.`, { class: 'ayuda', style: 'text-align:center' }))
  window.scrollTo(0, 0)
}

async function arrancar() {
  const raiz = document.getElementById('identificarme')!, t = window.location.hash.slice(1)
  if (!esLlave(t)) return soloDice(raiz, TITULO, 'Este enlace no está completo. Ábrelo otra vez desde el mensaje.')
  try {
    const v = await pedir<Visto>({ accion: 'entrar', t })
    ponerColor(raiz, v.color)
    if (v.estado === 'dentro') abrir(raiz, t, v)
    else if (v.estado === 'enviado') recibido(raiz, v)
    else if (v.estado === 'hecho') raiz.replaceChildren(el('p', v.despacho, { class: 'empresa' }), el('p', 'Todo está en orden. No hace falta que hagas nada más.', { class: 'aviso', 'data-tono': 'bien', role: 'status' }))
    else soloDice(raiz, TITULO, YA_NO[v.estado] ?? YA_NO.no_existe)
  } catch (x) { soloDice(raiz, TITULO, (x as Error).message) }
}

window.addEventListener('hashchange', () => void arrancar())
void arrancar()
