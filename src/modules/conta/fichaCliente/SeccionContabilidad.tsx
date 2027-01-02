// src/modules/conta/fichaCliente/SeccionContabilidad.tsx
//
// Sumied (21/12) · La sección «Contabilidad» de la ficha del cliente, que es la del CRM (Julio, 21/12: una sola ficha):
// /conta/crm/clientes/<cliente> › «Contabilidad». Va de la ficha (party) a su empresa por conta_despacho_empresa y enseña
// lo que espera tu sí (con «Una a una» y «Aprobar N», que aprueba lo que está listo, con «Deshacer»), lo que ha hecho
// Sumied desde ayer, y sus bancos, lo que le deben, lo que debe y su impuesto del trimestre. Los plazos de impuestos ya
// están en «Obligaciones»: aquí no se repiten.
//
// Los asientos no cambian: se aprueban con lo mismo que la Bandeja (bandejaService.aprobar) y se abren en su pantalla de
// siempre, con esta empresa elegida. Lee solo al abrir la pestaña: la ficha no tarda más por esto.
//
// Las cuentas, puras: contabilidadCliente.ts. Las lecturas: services/fichaClienteService.ts y las del Inicio de una empresa.

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { rutaBancos, rutaImpuestos, rutaLibroDiario, rutaNuevoAsiento } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas, type EmpresaResumen } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { trimestreDe } from '@/modules/conta/lib/inicio'
import { apoyoDebes, apoyoTeDeben, cifraBancos, cifrasTerceros, frasePorValidar, fraseSegunElBanco } from '@/modules/conta/lib/cifrasLibro'
import { leerSaldoBancos, leerSaldosTerceros } from '@/modules/conta/services/cifrasService'
import { ivaDelTrimestre } from '@/modules/conta/services/inicioService'
import { filaDelCliente, leerHechoCliente, leerTrabajoCliente } from '@/modules/conta/services/fichaClienteService'
import { useImpuestoEmpresa } from '@/modules/conta/hooks/useImpuestoEmpresa'
import { formatoImporte } from '@/modules/conta/nucleo/piezas/logica'
import { AvisoHecho, Boton, FilaTrabajo } from '@/modules/conta/diseno'
import { useAprobarConDeshacer } from '@/modules/conta/bandeja/useAprobarConDeshacer'
import { DE_SIEMPRE } from '@/modules/conta/hoy/rutasHoy'
import { numeroEs } from '@/modules/conta/hoy/hoyDespacho'
import { useForma } from '@/modules/conta/crm/piel/forma'
import { Esqueleto } from '@/modules/conta/crm/clientes/ficha/piezas'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { contabilidadDe, filasDelCliente, type ContabilidadDe, type TrabajoCliente } from './contabilidadCliente'
import { useOtraCuenta } from './otraCuenta'
import './contabilidadCliente.css'

const euros = (n: number): string => `${formatoImporte(n)} €`

const SIN: Record<Exclude<ContabilidadDe['que'], 'empresa' | 'otra_cuenta'>, { titulo: string; texto: string }> = {
  sin_unir: { titulo: 'No está unido a ninguna empresa de Sumied', texto: 'Se une solo por el NIF. Si no lo tiene puesto, o lo comparte con otra empresa del despacho, no lo uno por mi cuenta.' },
  sin_contabilidad: { titulo: 'Su contabilidad no está en Sumied', texto: 'Está en la lista del despacho, sin contabilidad aquí. Cuando se traiga o se dé de alta, saldrá en esta pestaña.' },
}

export default function SeccionContabilidad({ ctx }: { ctx: ContextoFicha }) {
  const [forma] = useForma()
  const { empresas, inactivas, cargando, error } = useEmpresas()
  const fila = useLeer(() => filaDelCliente(ctx.cuenta, ctx.partyId).then((f) => ({ f })), `${ctx.cuenta}|${ctx.partyId}|fila`)
  const de = useMemo(() => (fila.datos && !cargando ? contabilidadDe(fila.datos.f, [...empresas, ...(inactivas ?? [])]) : null), [fila.datos, cargando, empresas, inactivas])
  const fallo = fila.error ?? error
  return (
    <div className="s-despacho fcl" data-tema={forma.tema} data-densidad={forma.densidad === 'compacto' ? 'compacta' : 'comoda'} data-prueba="ficha-contabilidad">
      {fallo
        ? <Fallo texto={fallo} otraVez={fila.recargar} />
        : !de
          ? <Esqueleto filas={4} etiqueta="Buscando su contabilidad…" />
          : de.que === 'empresa'
            ? <DeEmpresa key={de.empresa.id} empresa={de.empresa} />
            : de.que === 'otra_cuenta'
              ? <DeOtraCuenta companyId={de.companyId} />
              : <div className="fcl-caja fcl-sin" data-prueba={`ficha-contabilidad-${de.que}`}><strong>{SIN[de.que].titulo}</strong><span className="fcl-apoyo">{SIN[de.que].texto}</span></div>}
    </div>
  )
}

function DeOtraCuenta({ companyId }: { companyId: string }) {
  const otra = useOtraCuenta(companyId)
  const [fallo, setFallo] = useState('')
  if (!otra.listo) return <Esqueleto filas={4} etiqueta="Buscando su contabilidad…" />
  return (
    <div className="fcl-caja fcl-sin" data-prueba="ficha-contabilidad-otra_cuenta">
      <strong>{otra.cuenta ? `Su contabilidad está en la cuenta «${otra.cuenta.nombre}»` : 'Su contabilidad está en otra cuenta de Sumied'}</strong>
      <span className="fcl-apoyo">{otra.cuenta ? 'Al entrar se abre esa cuenta. No se mezcla nada entre las dos.' : 'No tienes acceso a esa cuenta.'}</span>
      {otra.cuenta && <span><Boton variante="secundario" onClick={() => { void otra.entrar(rutaLibroDiario('revisar')).catch((e: unknown) => setFallo(e instanceof Error ? e.message : String(e))) }}>Entrar en su contabilidad</Boton></span>}
      {fallo && <span role="alert">{fallo}</span>}
    </div>
  )
}

function Fallo({ texto, otraVez }: { texto: string; otraVez: () => void }) {
  return (
    <div className="fcl-fallo" role="alert">
      <span>No he podido leer su contabilidad: {texto}</span>
      <Boton variante="secundario" onClick={otraVez}>Volver a intentarlo</Boton>
    </div>
  )
}

function DeEmpresa({ empresa }: { empresa: EmpresaResumen }) {
  const { accountId, userName, userId } = useCuentaConta()
  const { activa, elegir } = useEmpresas()
  const navegar = useNavigate()
  const hoy = hoyEnMadrid()
  const id = empresa.id
  // A01b · Una inactiva se mira, no se cambia.
  const soloMirar = !!empresa.inactiva

  const leido = useLeer<TrabajoCliente>(accountId ? () => leerTrabajoCliente(accountId, { id, nombre: empresa.nombre }, hoy) : null, `${accountId}|${id}|${hoy}|trabajo`)
  const quien = useMemo(() => ({ accountId: accountId ?? '', nombre: userName, userId: userId ?? null }), [accountId, userName, userId])
  const { fuera, aviso, deshacible, aprobarEstos, deshacer, cerrarAviso } = useAprobarConDeshacer(quien)
  const datos = useMemo(() => (leido.datos ? filasDelCliente(leido.datos, fuera) : null), [leido.datos, fuera])

  /** Elige esta empresa (si hace falta) y abre su pantalla de siempre. */
  const ir = (ruta: string) => {
    if (id !== activa?.id) elegir(id)
    navegar(ruta)
  }

  return (
    <>
      <div className="fcl-cabeza">
        <span className="fcl-apoyo">{empresa.nombre}{soloMirar && ' · inactiva: se mira, no se cambia'}</span>
        <span className="fcl-accesos">
          <Boton variante="fantasma" onClick={() => ir(rutaLibroDiario())}>Libro diario</Boton>
          <Boton variante="fantasma" onClick={() => ir(rutaBancos())}>Bancos</Boton>
          <Boton variante="fantasma" onClick={() => ir(rutaImpuestos())}>Impuestos</Boton>
          {!soloMirar && <Boton variante="secundario" onClick={() => ir(rutaNuevoAsiento())}>Asiento manual</Boton>}
        </span>
      </div>

      {aviso && (
        <div className="fcl-aviso">
          <AvisoHecho tono={aviso.tono} deshacer={deshacible !== null ? () => deshacer(deshacible) : undefined}
            cerrar={cerrarAviso}>{aviso.texto}</AvisoHecho>
        </div>
      )}
      {leido.error && <Fallo texto={leido.error} otraVez={leido.recargar} />}

      <section className="fcl-caja" aria-labelledby="fcl-pendiente">
        <h3 className="fcl-titulo" id="fcl-pendiente">Solo necesito que me digas esto</h3>
        {!datos && !leido.error && <p className="fcl-vacio" aria-busy="true">Contando lo de este cliente…</p>}
        {datos && datos.filas.length === 0 && datos.sinLeer.length === 0 && <p className="fcl-vacio">Nada espera tu sí en este cliente.</p>}
        {datos?.filas.map((f) => {
          const tipo = f.tipo
          return (
            <div key={f.clave} className="fcl-fila" data-prueba={`ficha-trabajo-${f.clave}`}>
              <FilaTrabajo numero={f.numero} aprobables={f.listas.length} que={f.titulo} quien={f.quien} tono={f.tono}
                unaAUna={() => ir(DE_SIEMPRE[f.clave]())}
                aprobar={tipo && f.listas.length > 0 && !soloMirar ? () => aprobarEstos(tipo, f.listas) : undefined} />
            </div>
          )
        })}
        {datos && datos.sinLeer.length > 0 && (
          <div className="fcl-pie" role="alert">
            <span>No he podido leer: {datos.sinLeer.join(', ')}.</span>
            <Boton variante="enlace" onClick={leido.recargar}>Volver a intentarlo</Boton>
          </div>
        )}
      </section>

      <Cifras accountId={accountId ?? ''} companyId={id} hoy={hoy} />

      <LoHecho companyId={id} hoy={hoy} />
    </>
  )
}

/** Lo que ha hecho Sumied solo desde ayer, con su propia lectura. */
function LoHecho({ companyId, hoy }: { companyId: string; hoy: string }) {
  const leido = useLeer(() => leerHechoCliente(companyId, hoy), `${companyId}|${hoy}|hecho`)
  const d = leido.datos
  return (
    <section className="fcl-caja" aria-labelledby="fcl-hecho">
      <h3 className="fcl-titulo" id="fcl-hecho">Lo que he hecho yo desde ayer</h3>
      {!d && !leido.error && <p className="fcl-vacio" aria-busy="true">Mirándolo…</p>}
      {leido.error && <p className="fcl-vacio">No he podido leerlo. <Boton variante="enlace" onClick={leido.recargar}>Volver a intentarlo</Boton></p>}
      {d && (
        <dl className="fcl-hecho">
          <Hecho n={d.asientosSolos} que="asientos validados solos" />
          <Hecho n={d.asientosParaRevisar} que="asientos propuestos para revisar" />
          <Hecho n={d.datosDeLaEmpresa} que="datos del cliente puestos por mí" />
          {d.pasadasSolas !== null && <Hecho n={d.pasadasSolas} que="facturas pasadas solas a su sociedad" />}
        </dl>
      )}
    </section>
  )
}

/** Las cuatro cifras del cliente, las mismas del Inicio de una empresa (cada una con su lectura). */
function Cifras({ accountId, companyId, hoy }: { accountId: string; companyId: string; hoy: string }) {
  const mes = `${hoy.slice(0, 7)}-01`
  const bancos = useLeer(() => leerSaldoBancos(companyId, hoy), `${companyId}:${hoy}:bancos`)
  const terceros = useLeer(() => leerSaldosTerceros(companyId, hoy), `${companyId}:${hoy}:terceros`)
  const iva = useLeer(accountId ? () => ivaDelTrimestre(accountId, companyId, mes, hoy) : null, `${accountId}:${companyId}:${mes}:${hoy}:iva`)
  const imp = useImpuestoEmpresa(accountId, companyId)
  const cb = bancos.datos ? cifraBancos(bancos.datos.filas) : null
  const ct = terceros.datos ? cifrasTerceros(terceros.datos.filas) : null
  const t = trimestreDe(mes)
  return (
    <section className="fcl-cifras" aria-label="El cliente en cuatro cifras">
      <Cifra etiqueta="Bancos, en contabilidad" error={bancos.error} valor={cb?.validado}
        pie={cb ? [frasePorValidar(cb.propuesto, euros), fraseSegunElBanco(cb.extracto, euros)].filter(Boolean).join(' · ') : ''} />
      <Cifra etiqueta="Le deben" error={terceros.error} valor={ct?.teDeben} pie={ct ? apoyoTeDeben(ct, euros) : ''} />
      <Cifra etiqueta="Debe" error={terceros.error} valor={ct?.debes} pie={ct ? apoyoDebes(ct, euros) ?? 'proveedores y acreedores, del libro' : ''} />
      <Cifra etiqueta={`${imp.nombre} del ${t.nombre}${t.hasta >= hoy ? ', hasta hoy' : ''}`} error={iva.error} valor={iva.datos?.aPagar}
        pie={iva.datos ? `ventas ${euros(iva.datos.repercutido)} · compras −${euros(iva.datos.soportado)}` : ''} />
    </section>
  )
}

function Cifra({ etiqueta, valor, error, pie }: { etiqueta: string; valor: number | null | undefined; error: string | null; pie: string }) {
  return (
    <div className="fcl-cifra">
      <span className="fcl-apoyo">{etiqueta}</span>
      <span className="fcl-cifra-valor s-cifra">{error ? '—' : valor === null || valor === undefined ? '…' : euros(valor)}</span>
      <span className="fcl-apoyo">{error ? 'No he podido leerlo' : pie}</span>
    </div>
  )
}

function Hecho({ n, que }: { n: number; que: string }) {
  return <div className="fcl-hecho-fila"><dt className="s-cifra">{numeroEs(n)}</dt><dd>{que}</dd></div>
}
