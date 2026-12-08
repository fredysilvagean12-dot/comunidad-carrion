import { useEffect, useState } from 'react';
import { Activity, AlertTriangle, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatRelativeTime } from '../lib/authUtils';
import { logError } from '../lib/errorLogger';

export type LogEntry = {
  id: string;
  error_message: string;
  stack_trace: string | null;
  screen: string;
  device_info: string;
  created_at?: string;
};

export function AdminMonitor() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchLogs = async () => {
    const { data, error } = await supabase
      .from('app_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20);

    if (!error && data) {
      setLogs(data as LogEntry[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    let active = true;

    const loadLogs = async () => {
      const { data, error } = await supabase
        .from('app_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20);

      if (!active) return;
      if (!error && data) {
        setLogs(data as LogEntry[]);
      }
      setLoading(false);
    };

    void loadLogs();

    const channel = supabase
      .channel('app-logs-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'app_logs' },
        (payload) => {
          const entry = payload.new as LogEntry;
          setLogs((prev) => {
            if (prev.some((item) => item.id === entry.id)) return prev;
            return [entry, ...prev].slice(0, 20);
          });
        },
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  const handleTestLog = async () => {
    await logError('Prueba de monitoreo en tiempo real (Fundador)');
  };

  return (
    <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              Monitor de Fallos (Admin)
            </h4>
            <p className="text-[11px] text-slate-500">
              Errores en tiempo real desde app_logs
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleTestLog}
            className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
          >
            Probar
          </button>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void fetchLogs();
            }}
            aria-label="Actualizar logs"
            className="rounded-lg bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {logs.length === 0 ? (
        <div className="rounded-2xl bg-slate-50 py-6 text-center text-xs text-slate-500">
          Sin errores registrados en app_logs
        </div>
      ) : (
        <ul className="space-y-2 max-h-80 overflow-y-auto pr-1">
          {logs.map((log) => {
            const expanded = expandedId === log.id;
            return (
              <li
                key={log.id}
                className="rounded-2xl border border-slate-200/80 bg-slate-50 p-3 text-left"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                    <p className="text-xs font-semibold text-slate-800 break-words">
                      {log.error_message}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] font-medium text-slate-400">
                    {formatRelativeTime(log.created_at)}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  <span className="rounded-md bg-white px-2 py-0.5 ring-1 ring-slate-200">
                    Pantalla: {log.screen}
                  </span>
                  {log.stack_trace && (
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : log.id)}
                      className="font-semibold text-[#0d3b66] hover:underline"
                    >
                      {expanded ? 'Ocultar traza' : 'Ver traza'}
                    </button>
                  )}
                </div>
                {expanded && log.stack_trace && (
                  <pre className="mt-2 overflow-x-auto rounded-xl bg-slate-900 p-2.5 text-[10px] text-slate-100">
                    {log.stack_trace}
                  </pre>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
