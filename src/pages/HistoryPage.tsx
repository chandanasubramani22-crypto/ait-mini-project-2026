import React from 'react';
import { CheckCircle2, Clock, RotateCcw, Trash2 } from 'lucide-react';
import type { NavigationHistoryRecord } from '../shared/types.ts';

interface HistoryPageProps {
  history: NavigationHistoryRecord[];
  onRepeatRoute: (startId: number | null, endId: number | null) => void;
  onClearHistory: () => Promise<void>;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({
  history,
  onRepeatRoute,
  onClearHistory,
}) => {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1E3B]">Navigation History</h1>
          <p className="mt-1 text-sm text-slate-600">
            Recent campus routes, walking distances, reroutes, and verified destination arrivals.
          </p>
        </div>

        {history.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear History
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <Clock className="mx-auto h-8 w-8 text-slate-300" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">No Navigation Trips Recorded</h2>
          <p className="mt-1 text-sm text-slate-500">
            Start a route from the Campus Map or Live AR view to log completed journeys here.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="divide-y divide-slate-100">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <span>{item.startName}</span>
                    <span className="text-slate-400">→</span>
                    <span>{item.endName}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    <span className="font-mono tabular-nums">{item.distanceMeters} m</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      {Math.max(1, Math.round(item.durationSec / 60))} min
                    </span>
                    <span>·</span>
                    <span className="tabular-nums">Reroutes: {item.rerouteCount}</span>
                    <span>·</span>
                    <span>{new Date(item.createdAt).toLocaleString()}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      item.verifiedArrival ? 'text-emerald-700' : 'text-slate-600'
                    }`}
                  >
                    {item.verifiedArrival && <CheckCircle2 className="h-3.5 w-3.5" />}
                    {item.verifiedArrival ? 'Arrival Verified' : item.status.replace(/_/g, ' ')}
                  </span>

                  {item.startLocationId && item.endLocationId && (
                    <button
                      type="button"
                      onClick={() => onRepeatRoute(item.startLocationId, item.endLocationId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Load Route
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
