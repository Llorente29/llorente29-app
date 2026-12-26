// src/publicas/papelesPedidos.ts
//
// RECL1 · La página en la que un cliente sube los documentos que su asesoría le ha pedido, sin cuenta (mis-documentos.html#<llave>). Una entrada aparte de
// Vite, sin la app ni React, porque la abre desde el móvil.
//
//   · La llave va detrás de la almohadilla: el navegador no la manda al pedir la página, y no queda en los registros del servidor.
//   · Dice qué falta. No enseña ningún documento, ni de quién es el enlace.
//   · Cada fichero se sube al elegirlo; «Enviar» se los da a la asesoría, y entonces deja de reclamarlos. Todo pasa por la función conta-crm-papeles.
// Todo lo que viene de la base se pinta como TEXTO (textContent), nunca como HTML. La recorre scripts/crm/capturas-emb1/pagina-papeles-pedidos.mjs.
import { BYTES_PAPEL, tipoDe } from '../../supabase/functions/_shared/renta/papeles.ts'
import { el, esLlave, ponerColor, soloDice } from './llamar'

const URL_BASE = import.meta.env.VITE_SUPABASE_URL as string | undefined
const CLAVE = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const TITULO = 'Documentos que faltan'

interface Falta { clave: string; nombre: string }
interface Visto { estado: string; despacho?: string; color?: string | null; faltan?: Falta[] }
interface Subido { ruta: string; nombre: string }

async function pedir<T>(cuerpo: Record<string, unknown>): Promise<T> {
  if (!URL_BASE || !CLAVE) throw new Error('Esta página no está bien configurada. Avisa a quien te mandó el enlace.')
  const r = await fetch(`${URL_BASE}/functions/v1/conta-crm-papeles`, { method: 'POST', headers: { apikey: CLAVE, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
    .catch(() => { throw new Error('No se ha podido conectar. Mira si tienes internet e inténtalo de nuevo.') })
  const d = await r.json().catch(() => null) as ({ ok?: boolean; frase?: string } & T) | null
  if (!r.ok || !d?.ok) throw new Error(d?.frase || 'No se ha podido conectar. Inténtalo de nuevo en un momento.')
  return d
}
const YA_NO: Readonly<Record<string, string>> = {
  no_existe: 'Este enlace no existe. Ábrelo otra vez desde el correo.', caducado: 'Este enlace ha caducado. Pide otro a tu asesoría.',
  cerrado: 'Este enlace ya no vale. Si tu asesoría te ha escrito después, usa el enlace del último correo.',
}
const tamano = (b: number) => (b < 1_000_000 ? `${Math.max(1, Math.round(b / 1000))} KB` : `${(b / 1_000_000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`)

function pintar(raiz: HTMLElement, t: string, v: Visto, recien = false) {
  ponerColor(raiz, v.color)
  if (v.estado === 'completo') {
    const caja = el('section', null, { class: 'caja' })
    caja.append(el('p', 'No falta nada más. Ya puedes cerrar esta página.'))
    raiz.replaceChildren(el('p', v.despacho, { class: 'empresa' }), el('p', recien ? 'Enviado. Ya lo tenemos todo, gracias.' : 'Ya tenemos todo lo que te pedimos. Gracias.', { class: 'aviso', 'data-tono': 'bien', role: 'status' }), caja)
    return window.scrollTo(0, 0)
  }
  if (v.estado !== 'dentro') return soloDice(raiz, TITULO, YA_NO[v.estado] ?? YA_NO.no_existe)

  const faltan = v.faltan ?? [], listos = new Map<string, Subido[]>()
  let subiendo = 0, enviando = false
  const fallo = el('p', null, { class: 'aviso', 'data-tono': 'mal', role: 'alert', hidden: '' }), enviar = el('button', 'Enviar', { type: 'button', class: 'grande' })
  const decir = (x: string) => { fallo.textContent = x; fallo.hidden = false }

  const documento = (q: Falta) => {
    const caja = el('section', null, { class: 'caja', 'aria-label': q.nombre }), zona = el('div', null, { class: 'documentos' }), lista = el('ul'), boton = el('label', null, { class: 'subir' })
    const entrada = el('input', null, { type: 'file', multiple: '', accept: 'application/pdf,image/*,.heic,.heif,.pdf', 'aria-label': `Subir: ${q.nombre}` })
    const linea = (nombre: string, debajo: string, mal = false) => { const li = el('li', null, mal ? { 'data-mal': 'true', role: 'alert' } : {}), s = el('span', nombre); s.append(el('small', debajo)); li.append(s); return li }
    const conBoton = (li: HTMLLIElement, texto: string, dice: string, hacer: () => void) => { const b = el('button', texto, { type: 'button', class: 'quitar', 'aria-label': dice }); b.addEventListener('click', () => { if (!enviando) hacer() }); li.append(b); return li }
    const subir = async (f: File) => {
      let li = linea(f.name, 'Subiendo…')
      const cambiar = (n: HTMLLIElement) => { li.replaceWith(n); li = n }
      const mal = (x: string) => cambiar(conBoton(linea(f.name, x, true), 'Cerrar', `Cerrar el aviso de ${f.name}`, () => li.remove()))
      lista.append(li)
      const tipo = tipoDe(f.name, f.type)
      if (!tipo) return mal('Solo se pueden subir PDF y fotos.')
      if (!f.size) return mal('Ese fichero está vacío.')
      if (f.size > BYTES_PAPEL) return mal('Pasa de 15 MB. Haz una foto con menos calidad o divídelo.')
      subiendo++
      try {
        const s = await pedir<{ estado: string; ruta?: string; subir?: string; tipo?: string }>({ accion: 'pedir', t, nombre: f.name, tipo, bytes: f.size })
        if (!s.subir || !s.ruta) throw new Error('Este enlace ya no vale. Vuelve a abrirlo desde el correo.')
        const r = await fetch(s.subir, { method: 'PUT', headers: { 'Content-Type': s.tipo ?? tipo }, body: f }).catch(() => null)
        if (!r?.ok) throw new Error('No ha llegado. Mira si tienes internet y súbelo otra vez.')
        const u: Subido = { ruta: s.ruta, nombre: f.name }
        listos.set(q.clave, [...(listos.get(q.clave) ?? []), u])
        fallo.hidden = true
        cambiar(conBoton(linea(f.name, `Listo para enviar · ${tamano(f.size)}`), 'Quitar', `Quitar ${f.name}`, () => {
          const quedan = (listos.get(q.clave) ?? []).filter((x) => x !== u)
          if (quedan.length) listos.set(q.clave, quedan); else listos.delete(q.clave)
          li.remove()
        }))
      } catch (x) { mal((x as Error).message) } finally { subiendo-- }
    }
    entrada.addEventListener('change', () => { const fs = [...(entrada.files ?? [])]; entrada.value = ''; void (async () => { for (const f of fs) await subir(f) })() })
    boton.append(entrada, el('span', 'Subir fotos o PDF'))
    zona.append(lista, boton); caja.append(el('h2', q.nombre), zona)
    return caja
  }

  enviar.addEventListener('click', () => {
    if (enviando) return
    if (subiendo) return decir('Espera a que acabe de subir el último documento.')
    if (!listos.size) return decir('Sube al menos un documento.')
    fallo.hidden = true; enviando = true; enviar.disabled = true; enviar.textContent = 'Enviando…'
    pedir<Visto>({ accion: 'enviar', t, envios: [...listos].map(([clave, ficheros]) => ({ clave, ficheros })) }).then((x) => pintar(raiz, t, x, true))
      .catch((x: Error) => { enviando = false; enviar.disabled = false; enviar.textContent = 'Enviar'; decir(x.message) })
  })

  raiz.replaceChildren(el('p', v.despacho, { class: 'empresa' }),
    ...(recien ? [el('p', `Enviado. Gracias. ${faltan.length === 1 ? 'Aún falta 1 documento.' : `Aún faltan ${faltan.length} documentos.`}`, { class: 'aviso', 'data-tono': 'bien', role: 'status' })] : []),
    el('h1', faltan.length === 1 ? 'Nos falta un documento' : `Nos faltan ${faltan.length} documentos`),
    el('p', 'Haz una foto o elige el PDF. Si no los tienes todos, envía los que tengas y vuelve otro día con el mismo enlace.', { class: 'sub' }),
    ...faltan.map(documento), fallo, enviar,
    el('p', `Los ve solo ${v.despacho ?? 'tu asesoría'}. Si no tienes alguno, dínoslo contestando al correo.`, { class: 'ayuda', style: 'text-align:center;margin-top:14px' }))
  window.scrollTo(0, 0)
}

async function arrancar() {
  const raiz = document.getElementById('mis-documentos')!, t = window.location.hash.slice(1)
  if (!esLlave(t)) return soloDice(raiz, TITULO, 'Este enlace no está completo. Ábrelo otra vez desde el correo.')
  try { pintar(raiz, t, await pedir<Visto>({ accion: 'entrar', t })) } catch (x) { soloDice(raiz, TITULO, (x as Error).message) }
}

window.addEventListener('hashchange', () => void arrancar())
void arrancar()
