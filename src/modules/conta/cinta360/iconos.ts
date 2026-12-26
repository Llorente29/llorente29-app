// src/modules/conta/cinta360/iconos.ts
//
// Paso 2 de Sumied · Los iconos de la cinta, por nombre (mapaCinta.ts los pide así). Cambiar el dibujo de un icono, o
// pasar a otra familia de iconos, es cambiar esta tabla y nada más.

import {
  Bell, BookOpen, Building2, CalendarClock, CheckSquare, CloudUpload, Euro, FileText, Filter, Folder, Gift, GraduationCap,
  House, Inbox, KeyRound, Landmark, Lock, Map, MessageCircle, Monitor, PenLine, Plus, Send, Stamp, TrendingUp, Users, Waypoints, type LucideIcon,
} from 'lucide-react'
import type { NombreIcono } from './mapaCinta'

export const ICONOS_CINTA: Readonly<Record<NombreIcono, LucideIcon>> = {
  casa: House, gente: Users, embudo: Filter, nexo: Waypoints, libro: BookOpen, banco: Landmark, sello: Stamp, nomina: FileText, carpeta: Folder,
  regalo: Gift, euro: Euro, reloj: CalendarClock, mapa: Map, campana: Bell, buzon: Inbox, check: CheckSquare, mas: Plus,
  grafica: TrendingUp, enviar: Send, nube: CloudUpload, firma: PenLine, llave: KeyRound, portal: Monitor, chat: MessageCircle,
  cierre: Lock, cursos: GraduationCap, empresa: Building2,
}
