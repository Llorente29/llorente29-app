// CRM · El borrador de una relación y su valor vacío (aparte del panel para que ese fichero solo exporte componentes).
import type { Papel } from '@/modules/conta/crm/clientes/relaciones/modelo'

export interface Borrador { id: string | null; conParty: string | null; conNombre: string; papel: Papel; porcentaje: string; detalle: string }
export const VACIO: Borrador = { id: null, conParty: null, conNombre: '', papel: 'administrador', porcentaje: '', detalle: '' }
