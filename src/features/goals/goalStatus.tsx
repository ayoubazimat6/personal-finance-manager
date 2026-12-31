import { CircleAlert, CircleCheck, CircleDashed, PauseCircle, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { GoalHealth } from '../../lib/finance';

const icon = 'size-4';
export const GOAL_HEALTH: Record<GoalHealth, { label: string; tone: 'good' | 'warn' | 'bad' | 'neutral'; icon: ReactNode }> = {
  reached: { label: 'Atteint', tone: 'good', icon: <CircleCheck className={icon} aria-hidden /> },
  'on-track': { label: 'Dans les temps', tone: 'good', icon: <CircleCheck className={icon} aria-hidden /> },
  'at-risk': { label: 'Rythme insuffisant', tone: 'warn', icon: <TriangleAlert className={icon} aria-hidden /> },
  overdue: { label: 'Date dépassée', tone: 'bad', icon: <CircleAlert className={icon} aria-hidden /> },
  unplanned: { label: 'Aucun versement prévu', tone: 'warn', icon: <CircleDashed className={icon} aria-hidden /> },
  open: { label: 'Sans date', tone: 'neutral', icon: <CircleDashed className={icon} aria-hidden /> },
  inactive: { label: 'En pause', tone: 'neutral', icon: <PauseCircle className={icon} aria-hidden /> },
};
