import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Beklenmeyen bir uygulama hatası oluştu.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('KARGA ErrorBoundary caught:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#09090B] flex items-center justify-center p-6 text-[#F5F5F7]">
          <div className="max-w-md w-full bg-[#111114] border border-white/15 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-bold text-white">İşlem Sırasında Bir Hata Oluştu</h2>
            </div>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Sistem güvenlik veya bağlantı nedeniyle beklenmeyen bir durumla karşılaştı. Sayfayı yenileyerek kaldığınız yerden devam edebilirsiniz.
            </p>
            <div className="text-xs font-mono text-zinc-400 bg-[#16161C] border border-white/10 rounded-lg p-3 break-all">
              {this.state.errorMessage.slice(0, 220)}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#09090B] text-sm font-extrabold hover:brightness-110 transition-colors"
              >
                Tekrar Dene
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 border border-white/15 text-white text-sm font-semibold hover:bg-white/15 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                Uygulamayı Yenile
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
