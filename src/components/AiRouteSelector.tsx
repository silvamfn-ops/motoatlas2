import React from 'react';
import { DecisaoRotaIA } from '../services/aiRouteService';
import {
  PERFIS_CONDUTOR_CONFIG,
  PerfilCondutorMota,
  RotaCompleta,
} from '../services/routingService';

export type ModoNavegacao = 'ia' | 'rapida' | 'sem_portagens' | 'sinuosa';

interface AiRouteSelectorProps {
  modoAtivo: ModoNavegacao;
  onChangeModo: (modo: ModoNavegacao) => void;
  perfilCondutor?: PerfilCondutorMota;
  onChangePerfilCondutor?: (perfil: PerfilCondutorMota) => void;
  decisaoIA: DecisaoRotaIA | null;
  carregandoIA: boolean;
  rotaSelecionada?: RotaCompleta;
  autonomiaRestanteKm: number;
  onIniciarNavegacao: () => void;
  onOuvirResumoIA: () => void;
}

export const AiRouteSelector: React.FC<AiRouteSelectorProps> = ({
  modoAtivo,
  onChangeModo,
  perfilCondutor = 'standard',
  onChangePerfilCondutor,
  decisaoIA,
  carregandoIA,
  rotaSelecionada,
  autonomiaRestanteKm,
  onIniciarNavegacao,
  onOuvirResumoIA,
}) => {
  const modos: Array<{ id: ModoNavegacao; label: string; icon: string }> = [
    { id: 'ia', label: 'IA Waze', icon: '✨' },
    { id: 'rapida', label: 'Rápida', icon: '⚡' },
    { id: 'sem_portagens', label: 'S/ Portagens', icon: '💶' },
    { id: 'sinuosa', label: 'Touring', icon: '🏍️' },
  ];

  const perfisLista: PerfilCondutorMota[] = ['urban', 'standard', 'touring'];

  const qtdPontosNegros = rotaSelecionada?.pontosNegrosRota?.length || 0;
  const qtdRadares = rotaSelecionada?.radaresRota?.length || 0;
  const qtdIncidentes = rotaSelecionada?.incidentesTransitoRota?.length || 0;
  const atrasoTransito = rotaSelecionada?.atrasoTransitoMin || 0;
  const precisaReabastecer =
    rotaSelecionada && rotaSelecionada.distanciaKm > autonomiaRestanteKm - 30;

  return (
    <div className="bg-slate-900/98 backdrop-blur-md text-white p-3 space-y-2.5 h-full flex flex-col justify-between overflow-y-auto">
      {/* Seletor rápido do Perfil do Condutor ativo */}
      {onChangePerfilCondutor && (
        <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-1.5 flex items-center justify-between gap-1">
          {perfisLista.map((pId) => {
            const cfg = PERFIS_CONDUTOR_CONFIG[pId];
            const ativo = perfilCondutor === pId;
            return (
              <button
                key={pId}
                type="button"
                onClick={() => onChangePerfilCondutor(pId)}
                className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1 transition-all ${
                  ativo
                    ? 'bg-sky-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span>{cfg.icone}</span>
                <span className="truncate">{cfg.nome}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {modos.map((m) => {
          const ativo = modoAtivo === m.id;
          return (
            <button
              key={m.id}
              onClick={() => onChangeModo(m.id)}
              className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold whitespace-nowrap transition-all min-h-[44px] ${
                ativo
                  ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/25'
                  : 'bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700'
              }`}
            >
              <span>{m.icon}</span>
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {modoAtivo === 'ia' && (
        <div className="bg-slate-800 border-2 border-amber-500/50 rounded-2xl p-2.5 space-y-2">
          {carregandoIA ? (
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300 animate-pulse py-1">
              <span>✨</span>
              <span>
                A otimizar trajeto ({PERFIS_CONDUTOR_CONFIG[perfilCondutor].nome}) com trânsito e clima...
              </span>
            </div>
          ) : decisaoIA ? (
            <>
              <div className="text-xs sm:text-sm font-extrabold text-amber-400">
                ✨ {decisaoIA.etiqueta_curta}
              </div>

              <p className="text-xs text-slate-100 leading-snug font-medium">
                {decisaoIA.justificacao}
              </p>

              {decisaoIA.clima_rota_escolhida && decisaoIA.clima_rota_escolhida.length > 0 && (
                <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                  {decisaoIA.clima_rota_escolhida.map((c, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-950/90 rounded-lg p-1.5 text-center border border-slate-700"
                    >
                      <div className="text-[10px] font-bold text-slate-400 truncate">{c.ponto}</div>
                      <div className="text-[11px] font-extrabold text-white">{c.hora}</div>
                      <div className="text-xs font-extrabold text-amber-400">{c.temperaturaC}°C</div>
                      <div className="text-[10px] font-semibold text-slate-200 truncate">
                        {c.chuvaMm > 0 ? `🌧️${c.chuvaMm}mm` : `💨${c.ventoKmh}km`}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {decisaoIA.alertas_ativos?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {decisaoIA.alertas_ativos.map((alerta, idx) => (
                    <span
                      key={idx}
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                        alerta.toLowerCase().includes('ponto')
                          ? 'bg-rose-500/25 text-rose-200 border-rose-500/50'
                          : 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                      }`}
                    >
                      ⚠️ {alerta}
                    </span>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {rotaSelecionada && (
        <div className="space-y-2.5 pt-1 border-t border-slate-800">
          {precisaReabastecer && (
            <div className="bg-amber-950/90 border border-amber-400 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold text-amber-200">
              ⛽ Rota ({rotaSelecionada.distanciaKm} km) próxima da reserva ({autonomiaRestanteKm} km). Usa "Gasolina na Rota" no cockpit.
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xl font-extrabold text-white flex items-baseline gap-2">
                <span>{rotaSelecionada.tempoEstimadoMin} min</span>
                <span className="text-sm font-semibold text-slate-300">
                  ({rotaSelecionada.distanciaKm} km)
                </span>
              </div>
              <div className="text-xs font-medium text-slate-300 truncate">
                {rotaSelecionada.resumo}
              </div>
            </div>

            <div className="flex flex-col items-end gap-1 shrink-0">
              {typeof rotaSelecionada.indiceSinuosidade === 'number' && (
                <span className="bg-sky-500/20 border border-sky-400 text-sky-200 text-[10px] font-extrabold px-2 py-0.5 rounded-lg">
                  🏍️ Curvas {rotaSelecionada.indiceSinuosidade}%
                </span>
              )}
              {qtdRadares > 0 && (
                <span className="bg-amber-500/25 border border-amber-500 text-amber-200 text-[10px] font-extrabold px-2 py-0.5 rounded-lg">
                  📷 {qtdRadares} Radar{qtdRadares > 1 ? 'es' : ''}
                </span>
              )}
              {(qtdIncidentes > 0 || atrasoTransito > 0) && (
                <span className="bg-orange-600/35 border border-orange-400 text-orange-200 text-[10px] font-extrabold px-2 py-0.5 rounded-lg">
                  🚧 {qtdIncidentes > 0 ? `${qtdIncidentes} Incidente${qtdIncidentes > 1 ? 's' : ''}` : 'Trânsito'}{atrasoTransito > 0 ? ` (+${atrasoTransito}m)` : ''}
                </span>
              )}
              {qtdPontosNegros > 0 && (
                <span className="bg-rose-600/30 border border-rose-500 text-rose-200 text-[10px] font-extrabold px-2 py-0.5 rounded-lg">
                  ⚠️ {qtdPontosNegros} P. Negro{qtdPontosNegros > 1 ? 's' : ''}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-12 gap-2">
            <button
              onClick={onOuvirResumoIA}
              className="col-span-4 bg-slate-800 hover:bg-slate-700 text-amber-300 font-extrabold text-xs sm:text-sm px-2 py-3 rounded-xl border-2 border-slate-600 transition-all min-h-[52px]"
            >
              🔊 Ouvir
            </button>
            <button
              onClick={onIniciarNavegacao}
              className="col-span-8 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm sm:text-base px-4 py-3 rounded-xl shadow-lg shadow-emerald-500/25 transition-all active:scale-95 min-h-[52px]"
            >
              Iniciar Cockpit Fixo
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
