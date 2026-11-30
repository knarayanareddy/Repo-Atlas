import { cn } from '../utils/cn';
import type { Flow, GraphData } from '../types';
import { ConfBadge, KindBadge } from './ui';

export function FlowList({ flows, graph, active, onPick }: { flows: Flow[]; graph: GraphData; active: string | null; onPick: (id: string | null) => void }) {
  if (!flows.length) return <p className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">No end-to-end flow can be traced: no entry point connects onward through observed or inferred links. Rather than invent one, none is shown.</p>;
  return (
    <ul className="space-y-2">
      {flows.map((f) => {
        const on = active === f.id;
        return (
          <li key={f.id}>
            <button onClick={() => onPick(on ? null : f.id)} className={cn('w-full rounded-lg border p-3 text-left transition', on ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-400' : 'border-slate-200 bg-white hover:border-slate-300')}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">{f.title}</span>
                <KindBadge kind={f.evidence === 'observed' ? 'observed' : 'inferred'} />
                <ConfBadge c={f.confidence} />
              </div>
              <ol className="mt-2 flex flex-wrap items-center gap-1 text-xs text-slate-700">
                {f.steps.map((s, i) => (
                  <li key={s.node} className="flex items-center gap-1">
                    {i > 0 && <span className="text-slate-400">→</span>}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5">{graph.nodes.find((n) => n.id === s.node)?.label}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-1 text-xs text-slate-500">{f.note}</p>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
