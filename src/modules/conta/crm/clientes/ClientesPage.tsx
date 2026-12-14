// src/modules/conta/crm/clientes/ClientesPage.tsx
//
// CRM22 · «Clientes»: la lista de clientes del despacho (módulo 3 del mapa, PR 2 de 5). Un cliente = una fila, con su
// estado ESTIMADO (cobro activo en GoCardless) y por qué, lo que paga al mes, cómo localizarlo, y si es «solo renta»,
// «por revisar» o un posible duplicado. Lo nuevo de Bitrix24 que aún no tiene cliente sale aparte, sin esconderse
// (regla 7). Solo se lee: ni Sumied ni Bitrix24 cambian desde aquí. El nombre abre la ficha 360 (CRM23). En /conta/crm/clientes.
import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { AlertTriangle, Ban, ChevronDown, ChevronRight, CircleCheck, Copy, ExternalLink, FileText, Mail, Phone, Search, UserPlus, Users } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import { leerClientes, leerResumenIdentidad } from '@/modules/conta/crm/clientes/api'
import {
  buscarClientes, contarPorFiltro, cumple, euros, FILTROS, marcarSuspendidos, ordenarClientes, resumenClientes,
  type Cliente, type Filtro, type Orden,
} from '@/modules/conta/crm/clientes/modelo'
import { Atributo, Cabecera, Chip, MarcoCrm, Total, Vacio } from '@/modules/conta/crm/piel/Piel'
import { BandaSuspendido } from '@/modules/conta/crm/suspension/BandaSuspendido'
import { chipSuspendido, type Suspendido } from '@/modules/conta/crm/suspension/modelo'
import { useSuspendidos } from '@/modules/conta/crm/suspension/useSuspendidos'
import '@/modules/conta/crm/equipo/equipo.css'
import './clientes.css'

const DE_100_EN_100 = 100

export default function ClientesPage() {
  const { accountId: cuenta } = useCuentaConta()
  const q = useQuery({ queryKey: ['crm', cuenta, 'clientes'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerClientes(cuenta!) })
  const resumenQ = useQuery({ queryKey: ['crm', cuenta, 'identidad-resumen'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerResumenIdentidad(cuenta!) })
  // SUS1 · La marca roja de los suspendidos por impago (si su lectura falla, la lista sale igual y lo dice).
  const susp = useSuspendidos(cuenta)
  const clientes = useMemo(() => marcarSuspendidos(q.data ?? [], new Set(susp.indice.porCliente.keys())), [q.data, susp.indice])
  const [filtro, setFiltro] = useState<Filtro>('activos')
  const [texto, setTexto] = useState('')
  const [orden, setOrden] = useState<Orden>('nombre')
  // «Ver 100 más» vale para la vista que lo pidió: al cambiar de filtro, búsqueda u orden, vuelve a 100.
  const vista = `${filtro}|${texto}|${orden}`
  const [mas, setMas] = useState<{ vista: string; hasta: number }>({ vista, hasta: DE_100_EN_100 })
  const hasta = mas.vista === vista ? mas.hasta : DE_100_EN_100

  const cuantos = useMemo(() => contarPorFiltro(clientes), [clientes])
  const cobro = useMemo(() => clientes.reduce((s, c) => s + (c.estado === 'activo' ? c.cobroAlMes ?? 0 : 0), 0), [clientes])
  const lista = useMemo(
    () => ordenarClientes(buscarClientes(clientes.filter((c) => cumple(c, filtro)), texto), orden),
    [clientes, filtro, texto, orden],
  )
  // Si el filtro elegido no deja ninguno pero buscando en todos sí, se dice (nada se queda sin encontrar en silencio).
  const enOtros = useMemo(() => (texto.trim() && lista.length === 0 && filtro !== 'todos' ? buscarClientes(clientes, texto).length : 0), [clientes, texto, lista.length, filtro])
  const sin = resumenQ.data?.sin_cliente
  const nuevas = resumenQ.data?.nuevas ?? []
  const [verNuevas, setVerNuevas] = useState(false)

  return (
    <MarcoCrm actual="clientes">
      <Cabecera titulo="Clientes"
        sub={q.isLoading ? 'Cargando los clientes…' : resumenClientes(cuantos, cobro)}
        derecha={(
          <>
            <label className="eq-buscar">
              <Search size={15} aria-hidden />
              <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre, NIF, correo o teléfono" aria-label="Buscar clientes" />
            </label>
            <label className="cl-orden">Ordenar
              <select value={orden} onChange={(e) => setOrden(e.target.value as Orden)} aria-label="Ordenar la lista">
                <option value="nombre">Por nombre</option>
                <option value="cobro">Por lo que paga al mes</option>
                <option value="revisar">Lo dudoso primero</option>
              </select>
            </label>
          </>
        )} />
      <div className="crm-cuerpo cl">
        {q.isError && <p className="eq-error" role="alert">{(q.error as Error).message}</p>}
        {susp.isError && <p className="eq-error" role="alert">No he podido leer qué clientes están suspendidos: {(susp.error as Error).message}</p>}

        {!q.isLoading && clientes.length > 0 && (
          <section className="crm-totales" aria-label="Resumen de clientes">
            <Total icono={CircleCheck} color="verde" etiqueta="Activos" cifra={cuantos.activos} sub={`${euros(cobro)} al mes · estimado`} alAbrir={() => setFiltro('activos')} />
            <Total icono={Users} color="gris" etiqueta="Inactivos" cifra={cuantos.inactivos} sub="Sin cobro activo" alAbrir={() => setFiltro('inactivos')} />
            <Total icono={AlertTriangle} color="ambar" etiqueta="Por revisar" cifra={cuantos.revisar} sub="Sumied y el CRM no coinciden" alAbrir={() => setFiltro('revisar')} />
            <Total icono={FileText} color="turquesa" etiqueta="Solo renta" cifra={cuantos.solo_renta} sub="Les hacemos la renta y nada más" alAbrir={() => setFiltro('solo_renta')} />
            {cuantos.suspendidos > 0 && <Total icono={Ban} color="rosa" etiqueta="Suspendidos" cifra={cuantos.suspendidos} sub="Por impago: se levanta al pagar" alAbrir={() => setFiltro('suspendidos')} />}
          </section>
        )}

        <div className="cl-filtros" role="tablist" aria-label="Qué clientes ver">
          {FILTROS.map((f) => (
            <button key={f.id} role="tab" className="eq-pestana" aria-selected={filtro === f.id} onClick={() => setFiltro(f.id)}>
              {f.etiqueta} <span className="eq-num">{cuantos[f.id].toLocaleString('es-ES')}</span>
            </button>
          ))}
        </div>

        {!q.isLoading && !q.isError && clientes.length === 0 && (
          <Vacio icono={Users} titulo="Aún no hay clientes aquí">
            Los clientes salen de la facturación de Sumied y de lo que se copia de tu CRM anterior (cada 10 minutos se unen y se calcula su estado).
          </Vacio>
        )}
        {clientes.length > 0 && lista.length === 0 && (
          <Vacio icono={Search} titulo={texto.trim() ? `Nadie encaja con «${texto.trim()}» en «${FILTROS.find((f) => f.id === filtro)!.etiqueta}»` : 'Ningún cliente en este grupo'}>
            {enOtros > 0
              ? <>Pero hay {enOtros} en otros grupos. <button className="cl-enlace" onClick={() => setFiltro('todos')}>Buscar en todos</button></>
              : 'Prueba con otra parte del nombre, el NIF o el correo.'}
          </Vacio>
        )}

        {lista.length > 0 && (
          <section className="cl-tabla" aria-label="Lista de clientes">
            <div className="cl-fila cl-cabeza" aria-hidden>
              <span>Cliente</span><span>Estado</span><span className="cl-der">Al mes</span><span>Contacto</span>
            </div>
            {lista.slice(0, hasta).map((c) => (
              <Fila key={c.id} c={c} susp={susp.indice.porCliente.get(c.id)}
                banda={filtro === 'suspendidos' && cuenta ? <BandaSuspendido cuenta={cuenta} partyId={c.id} compacta /> : null} />
            ))}
            <div className="cl-pie">
              Mostrando {Math.min(hasta, lista.length).toLocaleString('es-ES')} de {lista.length.toLocaleString('es-ES')}
              {lista.length > hasta && <button className="eq-boton" onClick={() => setMas({ vista, hasta: hasta + DE_100_EN_100 })}>Ver {Math.min(DE_100_EN_100, lista.length - hasta)} más</button>}
            </div>
          </section>
        )}

        {sin && (sin.empresas > 0 || sin.contactos_sueltos > 0) && (
          <section className="crm-tarjeta cl-nuevas" aria-label="Nuevo en Bitrix24 sin cliente en Sumied">
            <button className="cl-nuevas-cab" aria-expanded={verNuevas} onClick={() => setVerNuevas((v) => !v)}>
              {verNuevas ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
              <UserPlus size={16} aria-hidden />
              <b>Nuevo en Bitrix24, sin cliente en Sumied</b>
              <span className="eq-num">{(sin.empresas + sin.contactos_sueltos).toLocaleString('es-ES')}</span>
            </button>
            <p className="cl-nota">
              {sin.empresas.toLocaleString('es-ES')} {sin.empresas === 1 ? 'empresa' : 'empresas'} y {sin.contactos_sueltos.toLocaleString('es-ES')} contactos sueltos
              que Sumied ha visto en la copia y todavía no son clientes. Aquí solo se leen: darlos de alta llega con la ficha.
            </p>
            {verNuevas && (
              <ul className="cl-nuevas-lista">
                {nuevas.map((n) => (
                  <li key={`${n.tipo}-${n.externo_id}`}>
                    <span className="cl-nuevas-nombre">{n.nombre ?? 'Sin nombre'}</span>
                    <Chip tono={n.tipo === 'company' ? 'azul' : 'gris'}>{n.tipo === 'company' ? 'Empresa' : 'Contacto'}</Chip>
                    {n.nif && <span className="cl-nif">{n.nif}</span>}
                    {n.url && <a href={n.url} target="_blank" rel="noreferrer noopener" className="cl-enlace"><ExternalLink size={12} aria-hidden />Ver en Bitrix24</a>}
                  </li>
                ))}
                {sin.empresas + sin.contactos_sueltos > nuevas.length && (
                  <li className="cl-nota">Se enseñan las {nuevas.length} más recientes de {(sin.empresas + sin.contactos_sueltos).toLocaleString('es-ES')}.</li>
                )}
              </ul>
            )}
          </section>
        )}
      </div>
    </MarcoCrm>
  )
}

function Fila({ c, susp, banda }: { c: Cliente; susp?: Suspendido[]; banda?: ReactNode }) {
  const chip = chipSuspendido(susp)
  return (
    <>
    <article className={`cl-fila${c.estado === 'inactivo' ? ' cl-inactivo' : ''}${c.suspendido ? ' cl-suspendido' : ''}`}>
      <div className="cl-cliente">
        <span className={`eq-cara eq-cara-${colorDe(c.id)}`} style={{ width: 34, height: 34, fontSize: 13 }} aria-hidden>{iniciales(c.nombre)}</span>
        <div>
          <Link className="cl-nombre cl-a-ficha" to={rutaConta(`crm/clientes/${encodeURIComponent(c.id)}`)}>{c.nombre}</Link>
          <div className="cl-nif">{c.nif ?? 'Sin NIF'}</div>
        </div>
      </div>
      <div className="cl-estado">
        <div className="cl-chips">
          {chip && <Chip tono="rojo" icono={Ban} titulo="Suspendido por impago: se levanta solo al pagar todo lo vencido">{chip}</Chip>}
          <Chip tono={c.estado === 'activo' ? 'verde' : 'gris'} titulo={c.estimado ? 'Estimado' : undefined}>{c.estado === 'activo' ? 'Activo' : 'Inactivo'}{c.estimado ? ' (est.)' : ''}</Chip>
          {c.revisar && <Chip tono="ambar" icono={AlertTriangle}>Por revisar</Chip>}
          {c.soloRenta && <Chip tono="cielo">Solo renta</Chip>}
          {c.duplicado && <Chip tono="violeta" icono={Copy} titulo="Sumied ha encontrado otra ficha parecida">{c.duplicado === 'confirmar' ? 'Posible duplicado' : 'Duplicado a revisar'}</Chip>}
          {c.archivado && <Chip tono="gris">Archivado</Chip>}
        </div>
        <div className="cl-porque">{c.porque}</div>
      </div>
      <div className="cl-der cl-importe">{c.cobroAlMes !== null && c.cobroAlMes > 0 ? euros(c.cobroAlMes) : <span className="cl-sin">—</span>}</div>
      <div className="cl-contacto crm-attrs">
        {c.telefono && <Atributo icono={Phone} nombre="Teléfono"><a href={`tel:${c.telefono}`}>{c.telefono}</a></Atributo>}
        {c.correo && <Atributo icono={Mail} nombre="Correo"><a href={`mailto:${c.correo}`}>{c.correo}</a></Atributo>}
        {!c.telefono && !c.correo && <span className="cl-sin">Sin contacto en el CRM</span>}
      </div>
    </article>
    {banda}
    </>
  )
}
