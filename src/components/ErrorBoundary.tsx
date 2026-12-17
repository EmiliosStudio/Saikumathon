import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Error inesperado en la aplicación.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#121212] text-[#f5f2eb] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#1b1915] border border-white/15 rounded-xl p-6 space-y-4 text-center">
            <h1 className="font-emilio text-3xl text-[#d4a843]">Saikumathon</h1>
            <p className="text-sm text-neutral-300 leading-relaxed">
              Ha ocurrido un error al cargar la interfaz. Pulsa para recargar.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-[#d4a843] text-[#121212] font-semibold text-sm"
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
