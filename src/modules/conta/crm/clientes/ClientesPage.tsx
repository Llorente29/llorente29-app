// src/modules/conta/crm/clientes/ClientesPage.tsx
//
// CRM22 · «Clientes»: la lista de clientes del despacho (módulo 3 del mapa, PR 2 de 5). DIR1: los clientes de sus clientes no
// entran aquí (lo decide la base, _conta_clientes_del_despacho). Un cliente = una fila, con su
// estado ESTIMADO (cuota en marcha) y por qué, lo que paga al mes, cómo localizarlo, y si es «solo renta»,
// «por revisar» o un posible duplicado. Lo nuevo de Bitrix24 que aún no tiene cliente sale aparte, sin esconderse
// (regla 7), con «Dar de alta» en cada uno (CRM24, NuevasDeBitrix.tsx). Bitrix24 nunca cambia desde aquí. El nombre abre
// la ficha 360 (CRM23). En /conta/crm/clientes.
import { telefonoBonito, telefonoParaLlamar } from '@/modules/conta/crm/modelo'
import { useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { AlertTriangle, Ban, BookOpen, CircleCheck, Copy, FileText, Mail, Phone, Search, SlidersHorizontal, Upload, Users } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { DE_SIEMPRE } from '@/modules/conta/hoy/rutasHoy'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import { leerClientes, leerEmpresaDeCadaCliente, leerResumenIdentidad } from '@/modules/conta/crm/clientes/api'
import { BotonExcel } from '@/modules/conta/crm/listas/BotonesLista'
import { sacarAExcel } from '@/modules/conta/crm/listas/sacar'
import { NuevasDeBitrix } from '@/modules/conta/crm/clientes/NuevasDeBitrix'
import {
  buscarClientes, contarPorFiltro, cumple, euros, excelDeListaClientes, FILTROS, marcarSuspendidos, ordenarClientes, resumenClientes,
  type Cliente, type Filtro, type Orden,
} from '@/modules/conta/crm/clientes/modelo'
import { Atributo, Cabecera, Chip, MarcoCrm, Total, Vacio } from '@/modules/conta/crm/piel/Piel'
import { BandaSuspendido } from '@/modules/conta/crm/suspension/BandaSuspendido'
import { chipSuspendido, type Suspendido } from '@/modules/conta/crm/suspension/modelo'
import { useSuspendidos } from '@/modules/conta/crm/suspension/useSuspendidos'
import '@/modules/conta/crm/equipo/equipo.css'
import { guardarListaDeOrigen, precargarFicha } from '@/modules/conta/crm/clientes/ficha/v4/listaDeOrigen'
import './clientes.css'

const DE_100_EN_100 = 100

export default function ClientesPage() {
  const { accountId: cuenta } = useCuentaConta()
  const q = useQuery({ queryKey: ['crm', cuenta, 'clientes'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerClientes(cuenta!) })
  const resumenQ = useQuery({ queryKey: ['crm', cuenta, 'identidad-resumen'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerResumenIdentidad(cuenta!) })
  // Ficha única, paso 1 · «Entrar» en la contabilidad del cliente, solo si su empresa está en Sumied (de esta cuenta, activa o inactiva).
  const empresaQ = useQuery({ queryKey: ['crm', cuenta, 'empresa-de-cada-cliente'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerEmpresaDeCadaCliente(cuenta!) })
  const { empresas, inactivas, activa, elegir } = useEmpresas()
  const navegar = useNavigate()
  const empresaDe = useMemo(() => {
    const en = new Set([...(empresas ?? []), ...(inactivas ?? [])].map((e) => e.id))
    const m = new Map<string, string>()
    for (const [party, company] of empresaQ.data ?? new Map<string, string>()) if (en.has(company)) m.set(party, company)
    return m
  }, [empresaQ.data, empresas, inactivas])
  const [soloConta, setSoloConta] = useState(false)
  const entrar = (company: string) => { if (company !== activa?.id) elegir(company); navegar(DE_SIEMPRE.libros()) }
  // SUS1 · La marca roja de los suspendidos por impago (si su lectura falla, la lista sale igual y lo dice).
  const susp = useSuspendidos(cuenta)
  const clientes = useMemo(() => marcarSuspendidos(q.data ?? [], new Set(susp.indice.porCliente.keys())), [q.data, susp.indice])
  const [filtro, setFiltro] = useState<Filtro>('activos')
  const [texto, setTexto] = useState('')
  const [excel, setExcel] = useState<{ ok: boolean; t: string } | null>(null)
  const [orden, setOrden] = useState<Orden>('nombre')
  // «Ver 100 más» vale para la vista que lo pidió: al cambiar de filtro, búsqueda u orden, vuelve a 100.
  const vista = `${filtro}|${texto}|${orden}|${soloConta}`
  const [mas, setMas] = useState<{ vista: string; hasta: number }>({ vista, hasta: DE_100_EN_100 })
  const hasta = mas.vista === vista ? mas.hasta : DE_100_EN_100

  const cuantos = useMemo(() => contarPorFiltro(clientes), [clientes])
  const cobro = useMemo(() => clientes.reduce((s, c) => s + (c.estado === 'activo' ? c.cobroAlMes ?? 0 : 0), 0), [clientes])
  const lista = useMemo(
    () => ordenarClientes(buscarClientes(clientes.filter((c) => cumple(c, filtro) && (!soloConta || empresaDe.has(c.id))), texto), orden),
    [clientes, filtro, texto, orden, soloConta, empresaDe],
  )
  // Si el filtro elegido no deja ninguno pero buscando en todos sí, se dice (nada se queda sin encontrar en silencio).
  // Ficha v4 · J/K en la ficha recorren ESTA lista (con su filtro, búsqueda y orden); al pasar por un nombre, su ficha se
  // precarga para que abra en menos de 300 ms (requisito de la obra 1).
  const qc = useQueryClient()
  const alAbrir = () => { performance.mark?.('ficha-clic'); abrirLista() }
  const abrirLista = () => guardarListaDeOrigen({ ids: lista.map((c) => c.id), etiqueta: `Clientes · ${FILTROS.find((f) => f.id === filtro)!.etiqueta}${texto.trim() ? ` · «${texto.trim()}»` : ''}` })
  const alAsomar = (id: string) => precargarFicha(qc, cuenta, id)
  const enOtros = useMemo(() => (texto.trim() && lista.length === 0 && filtro !== 'todos' ? buscarClientes(clientes, texto).length : 0), [clientes, texto, lista.length, filtro])
  const sin = resumenQ.data?.sin_cliente
  const nuevas = resumenQ.data?.nuevas ?? []

  return (
    <MarcoCrm actual="clientes">
      <Cabecera titulo="Directorio"
        sub={q.isLoading ? 'Cargando los clientes…' : resumenClientes(cuantos, cobro)}
        derecha={(
          <>
            <label className="eq-buscar">
              <Search size={15} aria-hidden />
              <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre, NIF, correo o teléfono" aria-label="Buscar clientes" />
            </label>
            <Link className="eq-boton" to={rutaConta('crm/clientes/duplicados')}><Copy size={14} aria-hidden /> Duplicados y relaciones</Link>
            <BotonExcel cuantas={lista.length} clase="eq-boton" alBajar={() => void sacarAExcel(excelDeListaClientes(`Clientes ${FILTROS.find((f) => f.id === filtro)!.etiqueta.toLowerCase()}`, lista), 'cliente', 'clientes').then((t) => setExcel({ ok: true, t }), (e) => setExcel({ ok: false, t: `No se ha podido sacar el Excel: ${e instanceof Error ? e.message : String(e)}` }))} />
            <Link className="eq-boton" to={rutaConta('crm/clientes/importar')}><Upload size={14} aria-hidden /> Importar</Link>
            {/* NAV1 (navegabilidad, 18/12) · Los campos de la ficha no tenían camino: solo se llegaba escribiendo la dirección. */}
            <Link className="eq-boton" to={rutaConta('crm/clientes/campos')}><SlidersHorizontal size={14} aria-hidden /> Campos de la ficha</Link>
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
        {excel && <p className={excel.ok ? 'cl-excel' : 'eq-error'} role="status">{excel.t} <button type="button" className="cl-enlace" onClick={() => setExcel(null)}>Cerrar</button></p>}
        {q.isError && <p className="eq-error" role="alert">{(q.error as Error).message}</p>}
        {susp.isError && <p className="eq-error" role="alert">No he podido leer qué clientes están suspendidos: {(susp.error as Error).message}</p>}

        {!q.isLoading && clientes.length > 0 && (
          <section className="crm-totales" aria-label="Resumen de clientes">
            <Total icono={CircleCheck} color="verde" etiqueta="Activos" cifra={cuantos.activos} sub={`${euros(cobro)} al mes · estimado`} alAbrir={() => setFiltro('activos')} />
            <Total icono={Users} color="gris" etiqueta="Inactivos" cifra={cuantos.inactivos} sub="Sin cuota en marcha" alAbrir={() => setFiltro('inactivos')} />
            <Total icono={AlertTriangle} color="ambar" etiqueta="Por revisar" cifra={cuantos.revisar} sub="Sumied y tu CRM anterior no coinciden" alAbrir={() => setFiltro('revisar')} />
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
          <label className="cl-casilla">
            <input type="checkbox" checked={soloConta} onChange={(e) => setSoloConta(e.target.checked)} />
            Con contabilidad en Sumied <span className="eq-num">{clientes.filter((c) => empresaDe.has(c.id)).length.toLocaleString('es-ES')}</span>
          </label>
        </div>
        {empresaQ.isError && <p className="eq-error" role="alert">No he podido leer qué clientes tienen su contabilidad en Sumied: {(empresaQ.error as Error).message}</p>}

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
              <span>Cliente</span><span>Estado</span><span className="cl-der">Al mes</span><span>Contacto</span><span>Contabilidad</span>
            </div>
            {lista.slice(0, hasta).map((c) => (
              <Fila key={c.id} c={c} susp={susp.indice.porCliente.get(c.id)} alAbrir={alAbrir} alAsomar={alAsomar} empresa={empresaDe.get(c.id)} alEntrar={entrar}
                banda={filtro === 'suspendidos' && cuenta ? <BandaSuspendido cuenta={cuenta} partyId={c.id} compacta /> : null} />
            ))}
            <div className="cl-pie">
              Mostrando {Math.min(hasta, lista.length).toLocaleString('es-ES')} de {lista.length.toLocaleString('es-ES')}
              {lista.length > hasta && <button className="eq-boton" onClick={() => setMas({ vista, hasta: hasta + DE_100_EN_100 })}>Ver {Math.min(DE_100_EN_100, lista.length - hasta)} más</button>}
            </div>
          </section>
        )}

        {sin && (sin.empresas > 0 || sin.contactos_sueltos > 0) && <NuevasDeBitrix cuenta={cuenta!} sin={sin} nuevas={nuevas} />}
      </div>
    </MarcoCrm>
  )
}

function Fila({ c, susp, banda, alAbrir, alAsomar, empresa, alEntrar }: { empresa?: string; alEntrar?: (company: string) => void; c: Cliente; susp?: Suspendido[]; banda?: ReactNode; alAbrir?: () => void; alAsomar?: (id: string) => void }) {
  const chip = chipSuspendido(susp)
  return (
    <>
    <article className={`cl-fila${c.estado === 'inactivo' ? ' cl-inactivo' : ''}${c.suspendido ? ' cl-suspendido' : ''}`}>
      <div className="cl-cliente">
        <span className={`eq-cara eq-cara-${colorDe(c.id)}`} style={{ width: 34, height: 34, fontSize: 13 }} aria-hidden>{iniciales(c.nombre)}</span>
        <div>
          <Link className="cl-nombre cl-a-ficha" to={rutaConta(`crm/clientes/${encodeURIComponent(c.id)}`)} onClick={alAbrir}
            onMouseEnter={() => alAsomar?.(c.id)} onFocus={() => alAsomar?.(c.id)}>{c.nombre}</Link>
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
        {c.telefono && <Atributo icono={Phone} nombre="Teléfono"><a href={telefonoParaLlamar(c.telefono)}>{telefonoBonito(c.telefono)}</a></Atributo>}
        {c.correo && <Atributo icono={Mail} nombre="Correo"><a href={`mailto:${c.correo}`}>{c.correo}</a></Atributo>}
        {!c.telefono && !c.correo && <span className="cl-sin">Sin contacto en Nexo</span>}
      </div>
      <div className="cl-entrar">
        {empresa
          ? <button type="button" className="eq-boton" onClick={() => alEntrar?.(empresa)}><BookOpen size={14} aria-hidden /> Entrar</button>
          : <span className="cl-sin">No la llevamos</span>}
      </div>
    </article>
    {banda}
    </>
  )
}
