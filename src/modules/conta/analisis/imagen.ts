// src/modules/conta/analisis/imagen.ts
//
// E6i · Con qué imagen sale el «Informe para el cliente» (el PDF y el Excel de Análisis): el nombre, el contacto, los dos
// colores y el logotipo. La regla (encargo de Julio, 08/12: «tiene que funcionar sin despacho»):
//   · Si la cuenta es un despacho (una asesoría según conta_despacho_soy, o ha rellenado «Datos e imagen del despacho»:
//     su empresa, su logotipo o sus colores), sale el DESPACHO: su nombre comercial, su correo de contacto, su texto al pie,
//     sus colores (o los de Sumied) y su logotipo (el suyo, accounts.logo_url; si no, el de la empresa del despacho,
//     company.logo_path; si tampoco, ninguno: la misma regla que logoDelDespacho).
//   · Si no, sale la PROPIA EMPRESA del informe: su nombre, su correo, su color (company.color) y su logotipo de Ajustes.
// Lo puro (qué imagen y de dónde sale el logotipo) se prueba sin base; leerImagenInforme lee y baja el logotipo.

import { COLOR_ACENTO, COLOR_PRINCIPAL, datosDeLaFila } from '@/modules/conta/administracion/despacho'
import type { LogoEmpresa } from '../../../../supabase/functions/_shared/factura/logo'

export interface ImagenInforme {
  deQuien: 'despacho' | 'empresa'
  /** «Asesoría QBO», o el nombre de la empresa si no hay despacho. */
  nombre: string
  /** El correo (o, sin él, el teléfono) que sale al pie. */
  contacto: string | null
  /** El texto al pie del despacho («Datos e imagen»), si lo ha puesto. */
  pie: string | null
  /** «#rrggbb». */
  principal: string
  acento: string
  logo: LogoEmpresa | null
}

/** De dónde sale el logotipo: una URL pública (account-logos) o una ruta del bucket privado company-logos. */
export type OrigenLogoInforme = { tipo: 'url'; url: string } | { tipo: 'ruta'; ruta: string } | null

export interface EmpresaDelInforme { nombre: string; correo: string | null; telefono: string | null; color: string | null; logoPath: string | null }

const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const esColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

/** Pura · ¿La cuenta es un despacho para el informe? Asesoría, o con algo de «Datos e imagen del despacho» puesto. */
export function hayDespacho(cuenta: Record<string, unknown> | null, asesoria: boolean): boolean {
  const c = cuenta ?? {}
  return asesoria || !!txt(c.despacho_empresa_id) || !!txt(c.logo_url) || esColor(c.despacho_color_principal)
}

/**
 * Pura · La imagen del informe (sin el logotipo bajado) y de dónde sale su logotipo. `rutaLogoEmpresaDespacho`: el
 * company.logo_path de la empresa del despacho (accounts.despacho_empresa_id), si se ha leído.
 */
export function imagenDelInforme(o: {
  cuenta: Record<string, unknown> | null; asesoria: boolean; empresa: EmpresaDelInforme; rutaLogoEmpresaDespacho?: string | null
}): { imagen: Omit<ImagenInforme, 'logo'>; logo: OrigenLogoInforme } {
  const c = o.cuenta ?? {}
  if (hayDespacho(o.cuenta, o.asesoria)) {
    const d = datosDeLaFila(o.cuenta)
    const logoUrl = txt(c.logo_url)
    const ruta = txt(o.rutaLogoEmpresaDespacho)
    return {
      imagen: {
        deQuien: 'despacho',
        nombre: d.nombre || d.razonSocial || o.empresa.nombre,
        contacto: d.correo || txt(c.billing_email) || d.telefono || txt(c.billing_phone) || null,
        pie: d.pie || null,
        principal: d.colorPrincipal || COLOR_PRINCIPAL,
        acento: d.colorAcento || COLOR_ACENTO,
      },
      logo: logoUrl ? { tipo: 'url', url: logoUrl } : ruta ? { tipo: 'ruta', ruta } : null,
    }
  }
  const e = o.empresa
  return {
    imagen: {
      deQuien: 'empresa', nombre: e.nombre, contacto: txt(e.correo) ?? txt(e.telefono), pie: null,
      principal: esColor(e.color) ? e.color.toLowerCase() : COLOR_PRINCIPAL, acento: COLOR_ACENTO,
    },
    logo: txt(e.logoPath) ? { tipo: 'ruta', ruta: String(txt(e.logoPath)) } : null,
  }
}
