// RECL1 · La sección Documentos de la ficha, sola y con un cliente inventado, para probar «Pedir al cliente».
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import SeccionDocumentos from '@/modules/conta/crm/clientes/ficha/secciones/SeccionDocumentos'
import { ProveedorAvisos } from '@/modules/conta/crm/clientes/ficha/piezas'
import { MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import '@/modules/conta/crm/clientes/ficha/ficha.css'

const ctx = { cuenta: 'c', partyId: 'p1', yo: 'u1', nombre: 'Talleres Supuestos SL', ahora: new Date() } as unknown as ContextoFicha
export const PruebaDocumentos = () => <MarcoCrm actual="clientes"><ProveedorAvisos><SeccionDocumentos ctx={ctx} /></ProveedorAvisos></MarcoCrm>
