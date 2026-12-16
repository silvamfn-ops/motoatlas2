import React from 'react';
import { Sparkles, Zap, Mountain, ShieldAlert, CloudRain, Ban } from 'lucide-react';
import { RotaCompleta } from '../services/routingService';
import { DecisaoRotaIA } from '../services/aiRouteService';

export type ModoNavegacao = 'ia' | 'rapida' | 'sem_portagens' | 'sinuosa';

interface AiRouteSelectorProps {
  rotas: RotaCompleta[];
  modoAtivo: ModoNavegacao;
  onSelectModo: (modo: ModoNavegacao) => void;
  rotaSelecionadaId?: string;
  onSelectRotaDireta?: (rotaId: string) => void;
  decisaoIA: DecisaoRotaIA | null;
  carregandoIA: boolean;
  iaAtiva?: boolean;
  compacto?: boolean;
}

export const AiRouteSelector: React.FC<AiRouteSelectorProps> = ({
  rotas,
  modoAtivo,
  onSelectModo,
  rotaSelecionadaId,
  onSelectRotaDireta,
  decisaoIA,
  carregandoIA,
  iaAtiva = true,
  compacto = false,
}) => {
  if (rotas.length === 0) return null;

  const rotaIA = decisaoIA
    ? rotas.find((r) => r.id === decisaoIA.rota_escolhida_id) || rotas[0]
    : rotas[0];

  const rotaRapida =
    rotas.find((r) => r.tipoVia === 'rapida') ||
    [...rotas].sort((a, b) => a.tempoEstimadoMin - b.tempoEstimadoMin)[0];

  const rotaSemPortagens =
    rotas.find((r) => r.tipoVia === 'sem_portagens') ||
    rotas.find((r) => !r.temPortagens) ||
    rotaRapida;

  const rotaSinuosa =
    rotas.find((r) => r.tipoVia === 'sinuosa') ||
    [...rotas].sort((a, b) => (b.indiceSinuosidade || 0) - (a.indiceSinuosidade || 0))[0];

  return (
    <div className={compacto ? 'space-y-2' : 'space-y-3'}>
      {/* 4 Botões de Perfil de Rota para Mota */}
      <div className="grid grid-cols-4 gap-1.5">
        {iaAtiva && (
          <button
            onClick={() => onSelectModo('ia')}
            className={`p-2 rounded-xl border-2 text-left transition-all flex flex-col justify-between min-h-[60px] ${
              modoAtivo === 'ia'
                ? 'bg-amber-500/20 border-amber-400 shadow-lg'
                : 'bg-slate-800/80 border-slate-700 hover:border-slate-500'
            }`}
          >
            <div className="flex items-center gap-1 text-amber-300 font-extrabold text-[10px]">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>IA</span>
            </div>
            <div>
              <div className="text-xs font-extrabold text-white leading-tight">
                {carregandoIA ? '...' : `${rotaIA?.tempoEstimadoMin ?? '--'}m`}
              </div>
              <div className="text-[10px] font-semibold text-slate-300">
                {rotaIA?.distanciaKm ?? '--'} km
              </div>
            </div>
          </button>
        )}

        <button
          onClick={() => onSelectModo('rapida')}
          className={`${iaAtiva ? '' : 'col-span-2'} p-2 rounded-xl border-2 text-left transition-all flex flex-col justify-between min-h-[60px] ${
            modoAtivo === 'rapida'
              ? 'bg-sky-500/20 border-sky-400 shadow-lg'
              : 'bg-slate-800/80 border-slate-700 hover:border-slate-500'
          }`}
        >
          <div className="flex items-center gap-1 text-sky-300 font-extrabold text-[10px]">
            <Zap className="w-3 h-3 shrink-0" />
            <span>Rápida</span>
          </div>
          <div>
            <div className="text-xs font-extrabold text-white leading-tight">
              {rotaRapida?.tempoEstimadoMin ?? '--'}m
            </div>
            <div className="text-[10px] font-semibold text-slate-300">
              {rotaRapida?.distanciaKm ?? '--'} km
            </div>
          </div>
        </button>

        <button
          onClick={() => onSelectModo('sem_portagens')}
          className="p-2 rounded-xl border-2 text-left transition-all flex flex-col justify-between min-h-[60px] bg-slate-800/80 border-slate-700 hover:border-slate-500 data-[active=true]:bg-emerald-500/20 data-[active=true]:border-emerald-400"
          data-active={modoAtivo === 'sem_portagens'}
        >
          <div className="flex items-center gap-1 text-emerald-300 font-extrabold text-[10px]">
            <Ban className="w-3 h-3 shrink-0" />
            <span>S/ Port.</span>
          </div>
          <div>
            <div className="text-xs font-extrabold text-white leading-tight">
              {rotaSemPortagens?.tempoEstimadoMin ?? '--'}m
            </div>
            <div className="text-[10px] font-semibold text-slate-300">
              {rotaSemPortagens?.distanciaKm ?? '--'} km
            </div>
          </div>
        </button>

        <button
          onClick={() => onSelectModo('sinuosa')}
          className="p-2 rounded-xl border-2 text-left transition-all flex flex-col justify-between min-h-[60px] bg-slate-800/80 border-slate-700 hover:border-slate-500 data-[active=true]:bg-purple-500/20 data-[active=true]:border-purple-400"
          data-active={modoAtivo === 'sinuosa'}
        >
          <div className="flex items-center gap-1 text-purple-300 font-extrabold text-[10px]">
            <Mountain className="w-3 h-3 shrink-0" />
            <span>Curvy</span>
          </div>
          <div>
            <div className="text-xs font-extrabold text-white leading-tight">
              {rotaSinuosa?.tempoEstimadoMin ?? '--'}m
            </div>
            <div className="text-[10px] font-semibold text-slate-300">
              {rotaSinuosa?.distanciaKm ?? '--'} km
            </div>
          </div>
        </button>
      </div>

      {/* Lista Compacta das Rotas Alternativas Clicáveis */}
      {rotas.length > 1 && onSelectRotaDireta && (
        <div className="space-y-1">
          {rotas.map((r) => {
            const selecionada = r.id === rotaSelecionadaId;
            return (
              <button
                key={r.id}
                onClick={() => onSelectRotaDireta(r.id)}
                className={`w-full px-2.5 py-1.5 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition-all ${
                  selecionada
                    ? 'bg-slate-800 border-amber-400/80 text-white font-extrabold'
                    : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                <div className="truncate min-w-0">
                  <span className="text-amber-300 mr-1.5">●</span>
                  <span className="truncate">{r.resumo}</span>
                </div>
                <div className="shrink-0 flex items-center gap-2 text-[11px]">
                  {r.temPortagens && (
                    <span className="text-[9px] font-bold bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded">
                      Portagens
                    </span>
                  )}
                  <span className="text-emerald-400 font-extrabold">{r.tempoEstimadoMin}m</span>
                  <span className="text-slate-400">{r.distanciaKm} km</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Resumo Curto do Copiloto IA */}
      {iaAtiva && decisaoIA && (
        <div className="bg-slate-800/90 border border-amber-500/40 rounded-xl p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-extrabold uppercase text-amber-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              <span>Análise IA & Risco</span>
            </span>
            {decisaoIA.clima_rota_escolhida?.[0] && (
              <span className="text-[11px] font-extrabold text-sky-300 flex items-center gap-1">
                <CloudRain className="w-3.5 h-3.5" />
                {decisaoIA.clima_rota_escolhida[0].temperaturaC}°C • Vento{' '}
                {decisaoIA.clima_rota_escolhida[0].ventoKmh} km/h
              </span>
            )}
          </div>

          <p className="text-xs font-medium text-slate-200 leading-snug line-clamp-2">
            {decisaoIA.justificacao_curta}
          </p>

          {decisaoIA.alertas_ativos && decisaoIA.alertas_ativos.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {decisaoIA.alertas_ativos.slice(0, 2).map((alerta, idx) => (
                <span
                  key={idx}
                  className="text-[10px] font-bold bg-rose-950/90 text-rose-200 border border-rose-500/50 px-2 py-0.5 rounded-lg flex items-center gap-1"
                >
                  <ShieldAlert className="w-3 h-3 text-rose-400 shrink-0" />
                  <span className="truncate max-w-[230px]">{alerta}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
