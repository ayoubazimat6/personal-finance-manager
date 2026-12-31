import { ChevronRight, CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useData } from '../../hooks/useData';
import { insights, type InsightLevel } from '../../lib/finance';

const ICONS: Record<InsightLevel, { icon: typeof Info; className: string; label: string }> = {
  critical: { icon: CircleAlert, className: 'text-bad', label: 'Urgent' }, warning: { icon: TriangleAlert, className: 'text-warn', label: 'À surveiller' },
  info: { icon: Info, className: 'text-accent', label: 'Information' }, good: { icon: CircleCheck, className: 'text-good', label: 'Bon signe' },
};

export function Insights({ limit = 4 }: { limit?: number }) {
  const data = useData();
  const list = useMemo(() => insights(data), [data]);
  const [all, setAll] = useState(false);
  if (list.length === 0) return <p className="text-muted">Rien à signaler. Les constats apparaissent dès que tes opérations permettent de les justifier.</p>;
  return (
    <>
      <ul className="divided">
        {(all ? list : list.slice(0, limit)).map((i) => {
          const { icon: Mark, className, label } = ICONS[i.level];
          return <li key={i.id}><Link to={i.to} className="row-link"><Mark className={`size-5 shrink-0 ${className}`} aria-label={label} /><span className="flex-1">{i.text}</span><ChevronRight className="size-5 shrink-0 text-muted" aria-hidden /></Link></li>;
        })}
      </ul>
      {list.length > limit && <button type="button" className="min-h-11 font-medium text-accent" onClick={() => setAll(!all)}>{all ? 'Réduire' : `Voir les ${list.length - limit} autres`}</button>}
    </>
  );
}
