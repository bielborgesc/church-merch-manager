import { ClipboardList, Ellipsis, HandCoins, PackageCheck, ChartPie, type LucideIcon } from 'lucide-react';
import type { Destination } from '../../auth/permissions';

export interface NavEntry {
  path: string;
  label: string;
  icon: LucideIcon;
}

export const DESTINATION_ENTRIES: Record<Destination, NavEntry> = {
  orders: { path: '/pedidos', label: 'Pedidos', icon: ClipboardList },
  collection: { path: '/cobrar', label: 'Cobrar', icon: HandCoins },
  delivery: { path: '/entregar', label: 'Entregar', icon: PackageCheck },
  summary: { path: '/resumo', label: 'Resumo', icon: ChartPie },
};

export const MORE_ENTRY: NavEntry = { path: '/mais', label: 'Mais', icon: Ellipsis };
