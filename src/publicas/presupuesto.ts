// src/publicas/presupuesto.ts
//
// EMB6 · El presupuesto de una ficha del CRM, en la página pública del enlace (pagar.html?t=…): el cliente lo ve, lo acepta o
// dice que no le interesa, y lo paga con tarjeta o Bizum, o encuentra el IBAN. Puede cambiar de idea hasta que se paga.
// La recorre entera scripts/crm/capturas-emb1/pagina-presupuesto.mjs.

import { alPeriodo, centDeLinea, cuantas, fraseDespues, type LineaPresupuesto } from '@/modules/conta/crm/embudos/clientes/lineas'

export interface DatosPresupuesto {
  empresa?: string | null; pendiente?: number | null; forma?: 'enlace' | 'transferencia'; factura?: string | null
  transferencia?: { titular: string; iban: string } | null; aceptado?: string | null; rechazado?: string | null
}
export interface Respuesta { aceptado: string | null; rechazado: string | null }
interface Piezas {
  caja: HTMLElement; euros: (x: number) => string; fecha: (iso: string | null | undefined) => string
  responder: (respuesta: 'acepta' | 'rechaza', motivo: string | null) => Promise<Respuesta>
  /** Abre la página del banco. Si no se puede, lanza el porqué. */
  pagar: () => Promise<void>
  /** Con qué se paga y dónde, para debajo del botón. */
  comoSePaga: string
  /** Lo que le queda por hacer una vez aceptado (identificarse), si le queda algo. */
  siguiente: () => Promise<HTMLElement | null>
}

const el = <K extends keyof HTMLElementTagNameMap>(etiqueta: K, texto = '', atributos: Record<string, string> = {}): HTMLElementTagNameMap[K] => {
  const e = document.createElement(etiqueta)
  if (texto) e.textContent = texto
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v)
  return e
}
export const ibanSeparado = (iban: string) => iban.replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1 ')

/** EMB9 · Lo que lleva el presupuesto. Uno de un solo trabajo, sin nada que contar, no necesita lista: ya lo dice el concepto. */
export function lineasDelPresupuesto(lineas: readonly LineaPresupuesto[], euros: (x: number) => string): { lista: HTMLElement[]; despues: string | null } {
  const eur = (cent: number) => euros(cent / 100), despues = fraseDespues(lineas, eur)
  if (!lineas.length || (lineas.length === 1 && !despues && !lineas[0].detalle && !cuantas(lineas[0], eur))) return { lista: [], despues }
  const ul = el('ul', '', { class: 'lineas', 'aria-label': 'Qué incluye' })
  for (const l of lineas) {
    const li = el('li'), que = el('span', l.nombre), mas = [l.detalle, cuantas(l, eur)].filter(Boolean).join('. ')
    if (mas) que.append(el('small', mas))
    li.append(que, el('b', `${eur(centDeLinea(l))}${alPeriodo(l.periodo)}`)); ul.append(li)
  }
  return { lista: [ul], despues }
}

export function pintarPresupuesto(inicial: DatosPresupuesto, p: Piezas): void {
  let e = inicial
  let preguntando = false
  const zona = el('div', '', { class: 'respuesta' })
  p.caja.append(zona)
  const importe = p.euros(Number(e.pendiente ?? 0))
  const conTarjeta = e.forma === 'enlace'

  const pintar = (fallo = '') => {
    const aviso = el('p', fallo, { class: 'aviso', 'data-tono': 'mal', role: 'alert' })
    aviso.hidden = !fallo
    const boton = (texto: string, espera: string, hacer: () => Promise<void>, clase = '') => {
      const b = el('button', texto, { type: 'button', ...(clase && { class: clase }) })
      b.addEventListener('click', () => {
        for (const x of zona.querySelectorAll('button')) x.disabled = true
        b.textContent = espera; aviso.hidden = true
        hacer().catch((x: Error) => pintar(x.message))
      })
      return b
    }
    const contestar = async (que: 'acepta' | 'rechaza', motivo: string | null = null) => {
      const r = await p.responder(que, motivo)
      e = { ...e, ...r }
    }
    const datosTransferencia = () => {
      const dl = el('dl', '', { class: 'transferencia' })
      for (const [k, v] of [['Titular', e.transferencia!.titular], ['IBAN', ibanSeparado(e.transferencia!.iban)], ['Importe', importe], ['Concepto', e.factura ?? '']]) dl.append(el('dt', k), el('dd', v))
      return dl
    }

    if (preguntando) {
      const motivo = el('textarea', '', { rows: '3', maxlength: '500', id: 'motivo' })
      const volver = el('button', 'Volver', { type: 'button', class: 'segundo' })
      volver.addEventListener('click', () => { preguntando = false; pintar() })
      zona.replaceChildren(el('label', '¿Nos dices por qué? Si no quieres, déjalo en blanco.', { for: 'motivo' }), motivo, aviso,
        boton('Enviar: no me interesa', 'Enviando…', async () => { await contestar('rechaza', motivo.value.trim() || null); preguntando = false; pintar() }), volver)
      motivo.focus()
      return
    }
    if (e.aceptado) {
      const dicho = el('p', `Aceptado el ${p.fecha(e.aceptado.slice(0, 10))}. ${conTarjeta ? 'Ya solo queda pagarlo.' : e.transferencia ? 'Ya solo queda la transferencia.' : `${e.empresa ?? 'La empresa'} te dirá cómo pagarlo.`}`, { class: 'aviso', 'data-tono': 'bien', role: 'status' })
      zona.replaceChildren(dicho, ...(conTarjeta ? [aviso, boton(`Pagar ${importe}`, 'Abriendo el pago…', p.pagar), el('p', p.comoSePaga, { class: 'ayuda' })]
        : e.transferencia ? [datosTransferencia(), el('p', 'Pon ese concepto en la transferencia para que sepamos que es tuya.', { class: 'ayuda' })] : []))
      void p.siguiente().then((x) => { if (x && e.aceptado) zona.append(x) })
      return
    }
    const no = el('button', 'No me interesa', { type: 'button', class: 'segundo' })
    no.addEventListener('click', () => { preguntando = true; pintar() })
    zona.replaceChildren(
      ...(e.rechazado ? [el('p', `Nos dijiste el ${p.fecha(e.rechazado.slice(0, 10))} que no te interesa. Si cambias de idea, puedes aceptarlo aquí.`, { class: 'aviso', 'data-tono': 'gris', role: 'status' })] : []), aviso,
      ...(conTarjeta ? [boton(`Aceptar y pagar ${importe}`, 'Abriendo el pago…', async () => { await contestar('acepta'); await p.pagar() }), boton('Aceptar y pagar más tarde', 'Un momento…', async () => { await contestar('acepta'); pintar() }, 'segundo')]
        : [boton('Aceptar el presupuesto', 'Un momento…', async () => { await contestar('acepta'); pintar() })]),
      ...(e.rechazado ? [] : [no]), ...(conTarjeta ? [el('p', p.comoSePaga, { class: 'ayuda' })] : e.transferencia ? [el('p', 'Se paga por transferencia. Al aceptarlo verás los datos.', { class: 'ayuda' })] : []))
  }
  pintar()
}
