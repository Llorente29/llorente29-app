// src/modules/conta/nexo/pedir/pedirCliente.ts
//
// Sumied (26/12) · «Pedírselo al cliente»: lo que se le escribe según lo que falta, sin pintar nada
// (tests/unit/modules/conta/nexo/pedirCliente.test.ts). Los textos se cambian aquí; la persona siempre los ve y los puede
// cambiar antes de enviar. Lo que es del despacho (la cuenta contable, el porqué de la propuesta) no va en el correo.

import { fechaEs } from '@/modules/conta/documentos/fichaRecibida'
import { eurosExactos } from '@/modules/conta/lib/formato'

export type QuePedir =
  /** Un movimiento del banco del que falta la factura o saber qué es. */
  | { tipo: 'movimiento'; concepto: string; importe: number | null; fecha: string | null }
  /** Una factura que ha llegado y no se entiende del todo. */
  | { tipo: 'factura'; proveedor: string; numero: string | null; importe: number | null; fecha: string | null }
  /** Un apunte del que falta el papel. */
  | { tipo: 'apunte'; concepto: string; importe: number | null; fecha: string | null }
  /** Un correo o un archivo del que no ha salido la factura. */
  | { tipo: 'documento'; nombre: string | null; fecha: string | null }

const TEXTOS: Record<QuePedir['tipo'], { asunto: string; abre: string; pide: string; pedido: string }> = {
  movimiento: {
    asunto: 'Nos falta la factura de un movimiento del banco', abre: 'Estamos poniendo al día tu contabilidad y nos falta la factura de este movimiento del banco:',
    pide: 'Contesta a este correo con la factura adjunta. Si no tienes factura, dinos qué es.', pedido: 'Factura de este movimiento',
  },
  factura: {
    asunto: 'Una duda sobre una factura', abre: 'Tenemos una duda con esta factura:',
    pide: 'Contesta a este correo diciéndonos a qué corresponde. Si tienes otra copia más clara, adjúntala.', pedido: 'Aclarar esta factura',
  },
  apunte: {
    asunto: 'Nos falta un documento', abre: 'Estamos poniendo al día tu contabilidad y nos falta el documento de esto:',
    pide: 'Contesta a este correo con el documento adjunto. Si no lo tienes, dinos qué es.', pedido: 'Documento de este apunte',
  },
  documento: {
    asunto: 'Un documento que no podemos leer', abre: 'Nos ha llegado este documento y no hemos podido sacar de él la factura:',
    pide: 'Contesta a este correo con la factura en PDF o en una foto clara.', pedido: 'Factura en PDF o en una foto clara',
  },
}

/** La línea que dice de qué se habla, igual en el correo, en el diálogo y en los recordatorios. Solo lo que se sabe. */
export function lineaDe(q: QuePedir): string {
  const cuando = q.fecha ? fechaEs(q.fecha) : null
  if (q.tipo === 'documento') return [q.nombre ?? 'Documento sin nombre', cuando].filter(Boolean).join(' · ')
  // El signo del banco es cosa del despacho: al cliente se le dice la cifra.
  const cuanto = q.importe === null ? null : eurosExactos(Math.abs(q.importe))
  const que = q.tipo === 'factura' ? [q.proveedor, q.numero ? `factura ${q.numero}` : null] : [q.concepto]
  return [...que, cuando, cuanto].filter(Boolean).join(' · ')
}

export function textoDelCorreo(q: QuePedir, empresa: string): { asunto: string; texto: string } {
  const t = TEXTOS[q.tipo]
  return { asunto: `${t.asunto} (${empresa})`, texto: `Hola:\n\n${t.abre}\n\n${lineaDe(q)}\n\n${t.pide}\n\nTambién puedes subirlo desde aquí, sin contraseña:\n\n{enlace}\n\nGracias.` }
}

/** Cómo se llama lo que se pide: en los recordatorios, en su enlace y en «Documentos pedidos». */
export const loQueSePide = (q: QuePedir): string => `${TEXTOS[q.tipo].pedido}: ${lineaDe(q)}`.slice(0, 200)
