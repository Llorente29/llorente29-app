// src/modules/conta/crm/clientes/NuevasDeBitrix.tsx
//
// CRM24 · «Nuevo en Bitrix24, sin cliente en Sumied» en la lista de clientes (módulo 3, PR 3b): las empresas y los
// contactos sueltos que Sumied ha visto en la copia de Bitrix24 y aún no son clientes, con «Dar de alta» en cada uno
// (conta_crm_cliente_alta). Si ya hay un cliente con su NIF, se une a él en vez de crear otro, y se dice. Lo que cuelga
// de esa ficha (negociaciones, prospectos, rentas) pasa al cliente en el acto. Bitrix24 no cambia: solo se lee.
// Regla 7: no se esconde ninguna; se enseñan las más recientes y se dice cuántas hay. Regla 8: el alta confirma con
// contenido (y enlace a la ficha) o falla en pantalla.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, ExternalLink, UserPlus } from 'lucide-react'
import type { NuevaDelCrm, SinCliente } from '@/modules/conta/crm/clientes/api'
import { darDeAltaDesdeBitrix, type ResultadoAlta } from '@/modules/conta/crm/clientes/ficha/api'
import { rutaFichaCliente } from '@/modules/conta/crm/clientes/ficha/cobros'
import { Chip } from '@/modules/conta/crm/piel/Piel'

/** La frase de confirmación del alta, con lo que ha pasado de verdad. */
function fraseAlta(r: ResultadoAlta): string {
  const colgadas = r.colgadas > 0 ? `, con ${r.colgadas} ${r.colgadas === 1 ? 'ficha que cuelga de ella' : 'fichas que cuelgan de ella'} (negociaciones, prospectos o rentas)` : ''
  if (r.ya_estaba) return `«${r.nombre}» ya era cliente en Sumied: no se ha creado otro.`
  if (!r.nuevo) return `Unida al cliente «${r.nombre}», que ya tenía su NIF en Sumied${colgadas}.`
  return `Dado de alta en Sumied: «${r.nombre}»${colgadas}.`
}

export function NuevasDeBitrix({ cuenta, sin, nuevas }: { cuenta: string; sin: SinCliente; nuevas: NuevaDelCrm[] }) {
  const qc = useQueryClient()
  const [ver, setVer] = useState(false)
  const [ocupada, setOcupada] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string; party?: string } | null>(null)
  const total = sin.empresas + sin.contactos_sueltos

  const alta = async (n: NuevaDelCrm) => {
    const clave = `${n.tipo}-${n.externo_id}`
    setOcupada(clave); setAviso(null)
    try {
      const r = await darDeAltaDesdeBitrix(cuenta, n.tipo, n.externo_id)
      setAviso({ ok: true, texto: fraseAlta(r), party: r.party_id })
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['crm', cuenta, 'identidad-resumen'] }),
        qc.invalidateQueries({ queryKey: ['crm', cuenta, 'clientes'] }),
      ])
    } catch (e) {
      setAviso({ ok: false, texto: `No se ha dado de alta «${n.nombre ?? 'sin nombre'}»: ${(e as Error).message}` })
    } finally {
      setOcupada(null)
    }
  }

  return (
    <section className="crm-tarjeta cl-nuevas" aria-label="Nuevo en Bitrix24 sin cliente en Sumied">
      <button className="cl-nuevas-cab" aria-expanded={ver} onClick={() => setVer((v) => !v)}>
        {ver ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
        <UserPlus size={16} aria-hidden />
        <b>Nuevo en Bitrix24, sin cliente en Sumied</b>
        <span className="eq-num">{total.toLocaleString('es-ES')}</span>
      </button>
      <p className="cl-nota">
        {sin.empresas.toLocaleString('es-ES')} {sin.empresas === 1 ? 'empresa' : 'empresas'} y {sin.contactos_sueltos.toLocaleString('es-ES')} contactos sueltos
        que Sumied ha visto en la copia y todavía no son clientes. «Dar de alta» los crea en Sumied (o los une al cliente que ya tiene su NIF); Bitrix24 no cambia.
      </p>
      {aviso && (
        <p className={aviso.ok ? 'cl-alta-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>
          {aviso.texto}{aviso.party && <> <Link className="cl-enlace" to={rutaFichaCliente(aviso.party)}>Abrir su ficha</Link></>}
        </p>
      )}
      {ver && (
        <ul className="cl-nuevas-lista">
          {nuevas.map((n) => {
            const clave = `${n.tipo}-${n.externo_id}`
            return (
              <li key={clave}>
                <span className="cl-nuevas-nombre">{n.nombre ?? 'Sin nombre'}</span>
                <Chip tono={n.tipo === 'company' ? 'azul' : 'gris'}>{n.tipo === 'company' ? 'Empresa' : 'Contacto'}</Chip>
                {n.nif && <span className="cl-nif">{n.nif}</span>}
                {n.url && <a href={n.url} target="_blank" rel="noreferrer noopener" className="cl-enlace"><ExternalLink size={12} aria-hidden />Ver en Bitrix24</a>}
                <button className="eq-boton eq-boton-chico cl-alta" disabled={ocupada !== null} onClick={() => void alta(n)}>
                  <UserPlus size={12} aria-hidden />{ocupada === clave ? 'Dando de alta…' : 'Dar de alta'}
                </button>
              </li>
            )
          })}
          {total > nuevas.length && (
            <li className="cl-nota">Se enseñan las {nuevas.length} más recientes de {total.toLocaleString('es-ES')}. Al dar de alta unas, salen las siguientes.</li>
          )}
        </ul>
      )}
    </section>
  )
}
