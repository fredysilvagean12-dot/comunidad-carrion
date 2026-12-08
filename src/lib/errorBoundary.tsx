import React, { Component } from 'react';
import { logError } from './errorLogger';

interface Props {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    logError(error, {
      error,
      componentStack: errorInfo.componentStack,
    }).catch(() => {});
    console.error('React error caught:', error, errorInfo);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div className="flex min-h-[100dvh] items-center justify-center bg-slate-100 p-6 text-center">
          <div className="max-w-sm rounded-3xl bg-white p-6 shadow-lg ring-1 ring-slate-200">
            <img
              src="/logo.png"
              alt="Comunidad Carrión"
              className="mx-auto mb-3 h-16 w-16 rounded-2xl object-contain"
            />
            <h1 className="text-xl font-extrabold text-[#0d3b66] mb-2">
              Comunidad Carrión
            </h1>
            <p className="text-sm text-slate-600 mb-3">
              Algo salió mal. Estamos trabajando en solucionarlo.
            </p>
            <p className="text-xs text-slate-500 mb-5">
              Cierre y vuelva a abrir la app. Si el problema continúa, avísenos.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="carrion-gradient text-white px-6 py-2.5 rounded-full text-sm font-bold shadow-sm hover:opacity-95"
            >
              Recargar
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
