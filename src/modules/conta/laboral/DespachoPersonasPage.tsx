// src/modules/conta/laboral/DespachoPersonasPage.tsx
//
// LAB3a · Laboral › Todas las empresas: los trabajadores que Sumied ya conoce, cliente a cliente, sacados de las cuotas de
// gestión laboral (aún no se han traído de Cegid). Sin importes: es una pantalla de personas. No depende de la empresa
// abierta. Solo lee.

import { Fragment, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { Boton, Tarjeta } from '@/modules/conta/diseno'
import { leerPersonasDelDespacho } from './despachoPersonasService'
import { buscar, mesDe, mesYAno, resumir, trabajadores, type ClientePersonas } from './despachoPersonas'

export default function DespachoPersonasPage() {
  const { accountId } = useCuentaConta()
  const { empresas, inactivas, elegir } = useEmpresas()
  const navegar = useNavigate()
  const hoy = hoyEnMadrid()
  const lista = useLeer(accountId ? () => leerPersonasDelDespacho() : null, `${accountId}:lab3a-todas`)
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState<string | null>(null)
  const r = useMemo(() => (lista.datos?.filas ? resumir(lista.datos.filas, hoy) : null), [lista.datos, hoy])

  if (lista.error) {
    return <Tarjeta tono="falta" titulo="No se han podido leer los trabajadores" accion={<Boton onClick={lista.recargar}>Volver a intentar</Boton>}><p className="s-apoyo" role="alert">{lista.error}</p></Tarjeta>
  }
  if (lista.datos?.filas === null) return <Tarjeta titulo="Todas las empresas" apoyo="Esta lista es de los despachos, para sus administradores y quien lleva Laboral." />
  if (!r) return <p className="s-apoyo" role="status">Cargando…</p>

  const esta = (id: string) => empresas.some((e) => e.id === id) || (inactivas ?? []).some((e) => e.id === id)
  const estado = (c: ClientePersonas) => (!c.companyId ? 'La empresa no está en Sumied' : esta(c.companyId) ? 'Sin traer de Cegid' : 'La lleva otra cuenta')
  const vistos = buscar(r.clientes, texto)
  const aparte = [
    r.acaban ? `${r.acaban} con la cuota solo hasta ${mesDe(hoy)}` : '',
    r.empiezan ? `${r.empiezan} que empiezan más adelante` : '',
  ].filter(Boolean).join(' y ')

  return (
    <div data-prueba="laboral-todas" style={{ display: 'grid', gap: 'var(--s-4)' }}>
      <Tarjeta titulo={trabajadores(r.siguen)} apoyo={`De todos tus clientes (${r.conGente} con trabajadores${r.clientes.length > r.conGente ? `; en la lista hay ${r.clientes.length - r.conGente} más, que solo tienen gente que acaba o empieza` : ''}). Según las cuotas de gestión laboral: aún no se han traído de Cegid.`}>
        <div className="l-revisar">
          <p className="s-apoyo" data-prueba="todas-desglose" style={{ padding: '0 var(--s-6)' }}>
            {r.enSumied} en empresas que ya están en Sumied · {r.fuera} en empresas que aún no están
          </p>
          {aparte && <p className="s-apoyo" data-prueba="todas-aparte" style={{ padding: '0 var(--s-6)' }}>Aparte, sin sumarse: {aparte}.</p>}
        </div>
      </Tarjeta>
      <input className="s-control" type="search" aria-label="Buscar por cliente, código o trabajador" placeholder="Buscar por cliente, código o trabajador…"
        value={texto} onChange={(e) => setTexto(e.target.value)} />
      <Tarjeta titulo={vistos.length === 1 ? '1 cliente' : `${vistos.length} clientes`} apoyo="Pulsa un cliente para ver sus nombres.">
        <div style={{ overflowX: 'auto' }}>
          <table className="s-tabla">
            <thead>
              <tr><th>Código</th><th>Cliente</th><th className="s-tabla-cifra">Trabajadores</th><th>Quién lo lleva</th><th>Estado</th></tr>
            </thead>
            <tbody>
              {vistos.map((c) => (
                <Fragment key={c.partyId}>
                  <tr data-prueba="todas-cliente">
                    <td>{c.codigo}</td>
                    <td><Boton variante="enlace" aria-expanded={abierto === c.partyId} onClick={() => setAbierto((x) => (x === c.partyId ? null : c.partyId))}>{c.cliente}</Boton></td>
                    <td className="s-tabla-cifra">
                      {c.siguen}
                      {c.acaban > 0 && <span className="s-tabla-apoyo">+{c.acaban} solo hasta {mesDe(hoy)}</span>}
                      {c.empiezan > 0 && <span className="s-tabla-apoyo">+{c.empiezan} más adelante</span>}
                    </td>
                    <td>{c.responsable ?? 'Sin asignar'}</td>
                    <td>{estado(c)}</td>
                  </tr>
                  {abierto === c.partyId && (
                    <tr data-prueba="todas-nombres">
                      <td />
                      <td colSpan={4}>
                        {c.personas.map((p) => (
                          <div key={p.nombre}>
                            <b>{p.nombre}</b>{' '}
                            {c.companyId && esta(c.companyId) && (
                              <Boton variante="enlace" data-prueba="todas-completar-ficha"
                                onClick={() => navegar(`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'alta' })}?${new URLSearchParams({ empresa: c.companyId as string, nombre: p.nombre })}`)}>Completar su ficha</Boton>
                            )}{' '}
                            <span className="s-apoyo">
                              {p.situacion === 'empieza' ? `empieza en ${mesDe(p.desde)}` : p.situacion === 'acaba' ? `en la cuota solo hasta ${mesDe(hoy)}` : `en la cuota desde ${mesYAno(p.desde)}`}
                            </span>
                          </div>
                        ))}
                        <p style={{ marginTop: 'var(--s-3)' }}>
                          {c.companyId && esta(c.companyId)
                            ? <Boton onClick={() => { elegir(c.companyId as string); navegar(rutaConta(CONTA.rutas.laboral)) }}>Abrir en Equipo</Boton>
                            : c.companyId
                              ? <span className="s-apoyo">Se abre cambiando a la cuenta que la lleva.</span>
                              : <><span className="s-apoyo">Se podrá abrir cuando la empresa esté en Sumied. </span><Boton onClick={() => navegar(rutaConta(CONTA.rutas.despachoEmpresas))}>Ver las empresas</Boton></>}
                        </p>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        {vistos.length === 0 && <p className="s-apoyo" style={{ padding: 'var(--s-6)' }}>Nada coincide con «{texto}».</p>}
      </Tarjeta>
    </div>
  )
}
