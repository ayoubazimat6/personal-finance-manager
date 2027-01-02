import { memo } from 'react';
import { HEIGHT, WIDTH, type Op } from './sheet';

const ANCHOR = { left: 'start', right: 'end', center: 'middle' } as const;

/** Une page du PDF, dessinée avec les mêmes instructions que le fichier. */
export const PdfPage = memo(function PdfPage({ ops, label }: { ops: Op[]; label: string }) {
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label} className="block w-full rounded-sm border bg-white [font-kerning:none]">
      {ops.map((op, i) => op.k === 'text' ? <text key={i} x={op.x} y={op.y} fontSize={op.size} fontWeight={op.bold ? 680 : 420} fill={op.color} textAnchor={ANCHOR[op.align]}>{op.text}</text>
        : op.k === 'rect' ? <rect key={i} x={op.x} y={op.y} width={op.w} height={op.h} rx={op.r} fill={op.fill} />
          : <line key={i} x1={op.x1} y1={op.y1} x2={op.x2} y2={op.y2} stroke={op.color} strokeWidth={op.w} strokeDasharray={op.dash ? '3 2.5' : undefined} />)}
    </svg>
  );
});
