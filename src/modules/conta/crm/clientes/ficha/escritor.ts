// src/modules/conta/crm/clientes/ficha/escritor.ts
//
// Ficha v4 · PR 2 · Lo que comparte el escritor (Escribir.tsx) con quien lo abre desde fuera (las teclas N y T, «Nuevo» de
// la cabecera): el modo y el evento. Aparte del componente (react-refresh: un fichero de componentes solo exporta componentes).
export type Pestana = 'nota' | 'wa' | 'correo' | 'llamada' | 'tarea'
export const EVENTO_ESCRIBIR = 'f4:escribir'
/** Abre el escritor plegado en ese modo y pone el cursor en la caja. */
export const abrirEscritor = (modo: Pestana) => window.dispatchEvent(new CustomEvent<Pestana>(EVENTO_ESCRIBIR, { detail: modo }))
/** Un destinatario de WhatsApp o correo: el de la ficha y sus personas de contacto (telefonoDe / correoDe, regla 30). */
export interface Destinatario { clave: string; nombre: string; dato: string }
