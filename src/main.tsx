import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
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
      message: error?.message || 'Erro inesperado na interface de navegação.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 bg-slate-950 text-white p-6 flex flex-col items-center justify-center text-center gap-4">
          <div className="text-xl font-black text-amber-400">
            ⚠️ Recuperação de Cockpit MotoAtlas
          </div>
          <p className="text-xs text-slate-300 max-w-md">{this.state.message}</p>
          <button
            onClick={() => window.location.reload()}
            className="bg-emerald-500 text-slate-950 font-extrabold px-6 py-3 rounded-2xl"
          >
            Recarregar Navegação
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => { reg.update().catch(() => {}); }).catch(() => {
      // Ignora erro se correr em ambiente sem HTTPS
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);
