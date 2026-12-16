import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Navigation,
  Settings,
  LocateFixed,
  Search,
  X,
  Plus,
  MapPin,
  Star,
  Home,
  Briefcase,
  Upload,
  Download,
  Volume2,
  VolumeX,
  ArrowLeft,
  Power,
  Maximize2,
  Minimize2,
  Flag,
  Sun,
  Moon,
  CloudRain,
  Wind,
  ChevronRight,
  Layers,
  ShieldAlert,
  AlertOctagon,
  AlertTriangle,
  RefreshCw,
  Trash2,
  Compass,
  Camera,
  Fuel,
  Coffee,
  Bike,
  Gauge,
  Mountain,
  Radio,
  Wrench,
  Sparkles,
  Lock,
  Unlock,
  Smartphone,
  Route,
  User,
  ChevronDown,
  Map as MapIcon,
  Cloud,
  CloudOff,
  CheckCircle2,
} from 'lucide-react';
import maplibregl from 'maplibre-gl';
import { FreeRideView } from './components/FreeRideView';
import {
  carregarUrlsCatalogoRegioes,
  descarregarRegiaoPMTilesPorUrl,
  EstiloMapaTipo,
  PerspetivaMapaTipo,
  formatarTamanhoMB,
  guardarUrlsCatalogoRegioes,
  inicializarProtocoloPMTiles,
  obterRegioesOfflineGuardadas,
  REGIOES_IBERIA_PRESETS,
  RegiaoOfflinePMTiles,
  registarArquivoPMTilesRegiao,
  removerRegiaoPMTiles,
} from './services/offlineVectorMapService';
import { AiRouteSelector, ModoNavegacao } from './components/AiRouteSelector';
import { ManeuverArrow, LaneGuidanceBar } from './components/ManeuverArrow';
import { MotoBrandLogo } from './components/MotoBrandLogo';
import {
  calcularRotasAlternativas,
  PERFIS_CONDUTOR_CONFIG,
  PerfilCondutorMota,
  isManobraRotunda,
  LocalPonto,
  pesquisarLocal,
  RotaCompleta,
} from './services/routingService';
import { avaliarRotasComIA, DecisaoRotaIA } from './services/aiRouteService';
import {
  carregarPerfilHabitos,
  limparPerfilHabitos,
  obterContextoHabitosParaDestino,
  PerfilHabitosConducao,
  registarViagemNosHabitos,
} from './services/habitLearningService';
import { consultarIncidentesEmRaio, IncidenteTransito } from './services/trafficService';
import {
  analisarProximidadeRota,
  calcularBearingGraus,
  calcularDistanciaMetros,
  distanciaMinimaARotaMetros,
  PONTOS_NEGROS_ANSR,
  PontoNegroANSR,
} from './data/pontosNegrosPT';
import {
  detetarRadaresNaRota,
  procurarRadaresOSMNaRota,
  RADARES_SINCRO_PT,
  RadarSINCRO,
} from './data/radaresPT';
import { MARCAS_MOTA } from './data/marcasMota';
import {
  converterGPXParaRotaCompleta,
  importarFicheiroTrilho,
  RotaGPXSalva,
} from './services/gpxService';
import { ParagemRota, procurarParagensNaRota } from './services/poiRouteService';
import {
  grausParaPontoCardeal,
  InfoViaAtual,
  obterInfoViaAtualOSM,
  procurarRadaresEmRaioOSM,
} from './services/freeRideRoadService';
import {
  configurarWakeLockIntercom,
  falarComIntercom,
  listarVozesPortuguesas,
  OpcaoVozPT,
} from './services/intercomAudioService';
import {
  descarregarFicheiroGPX,
  PontoTelemetria,
  resumirTelemetria,
  ViagemGravada,
} from './services/telemetryService';
import {
  desligarContaGoogleDriveSolo,
  EstadoSyncDriveViagem,
  exportarViagemAutomaticoParaDrive,
  guardarConfiguracaoDriveSolo,
  ligarContaGoogleDriveSolo,
  obterConfiguracaoDriveSolo,
  sincronizarPendentesDrive,
} from './services/soloDriveAutoSync';
export type { PontoTelemetria, ViagemGravada };
import {
  avaliarTrafegoInstantaneo,
  CondicoesClimaticasLog,
  obterClimaAtualOpenMeteo,
} from './services/rideConditionsService';

const LOCAIS_INICIAIS: LocalPonto[] = [
  {
    nome: 'Avenida do Parque',
    subtitulo: 'Avenida do Parque, Rinchoa',
    lat: 38.7845,
    lng: -9.3358,
  },
  {
    nome: 'Largo do Carmo',
    subtitulo: 'Largo do Carmo, Sacavém',
    lat: 38.7912,
    lng: -9.1065,
  },
];

function formatarDistanciaNatural(metros: number): string {
  const m = Math.max(0, Math.round(metros));
  if (m < 1000) return `${m} m`;
  const km = Math.floor(m / 1000);
  const restoM = m % 1000;
  if (restoM === 0) return `${km} km`;
  return `${km} km ${restoM} m`;
}

function normalizarNomeVia(via?: string | null): string {
  if (!via) return '';
  return via
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function saoMesmaVia(viaA?: string | null, viaB?: string | null): boolean {
  const normA = normalizarNomeVia(viaA);
  const normB = normalizarNomeVia(viaB);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  // Ex.: "ic19" vs "ic19sintralisboa" ou "a5" vs "a5cascais"
  if (normA.length >= 2 && normB.startsWith(normA)) return true;
  if (normB.length >= 2 && normA.startsWith(normB)) return true;
  return false;
}

function formatarDistanciaVoz(metros: number): string {
  const m = Math.max(0, Math.round(metros));
  if (m < 1000) return `${m} metros`;
  const km = Math.floor(m / 1000);
  const restoM = Math.round((m % 1000) / 50) * 50;
  const labelKm = km === 1 ? '1 quilómetro' : `${km} quilómetros`;
  if (restoM === 0 || restoM === 1000) {
    const kmFinal = restoM === 1000 ? km + 1 : km;
    return kmFinal === 1 ? '1 quilómetro' : `${kmFinal} quilómetros`;
  }
  return `${labelKm} e ${restoM} metros`;
}

export default function App() {
  const [mostrarSplash, setMostrarSplash] = useState<boolean>(true);

  const [marcaMotaId, setMarcaMotaId] = useState<string>(
    () => localStorage.getItem('motoatlas_marca_mota') || 'motoatlas'
  );
  const [geminiKey, setGeminiKey] = useState<string>(
    () =>
      localStorage.getItem('gemini_api_key') ||
      import.meta.env.VITE_GEMINI_API_KEY ||
      ''
  );
  const [tomtomKey, setTomtomKey] = useState<string>(
    () =>
      localStorage.getItem('tomtom_api_key') ||
      import.meta.env.VITE_TOMTOM_API_KEY ||
      ''
  );
  const [toleranciaDesvioMin, setToleranciaDesvioMin] = useState<number>(() =>
    Number(localStorage.getItem('ia_tolerancia_min') || 20)
  );
  const [excessoVelocidade, setExcessoVelocidade] = useState<number>(() =>
    Number(localStorage.getItem('excesso_velocidade_kmh') || 10)
  );

  // Dados da Mota & Condutor
  const [modeloMota, setModeloMota] = useState<string>(
    () => localStorage.getItem('motoatlas_modelo_mota') || ''
  );
  const [matriculaMota, setMatriculaMota] = useState<string>(
    () => localStorage.getItem('motoatlas_matricula_mota') || ''
  );
  const [capacidadeDepositoL, setCapacidadeDepositoL] = useState<number>(() =>
    Number(localStorage.getItem('motoatlas_capacidade_deposito_l') || 15)
  );
  const [consumoMedioL100, setConsumoMedioL100] = useState<number>(() =>
    Number(localStorage.getItem('motoatlas_consumo_medio_l100') || 5.2)
  );
  const [nomeCondutor, setNomeCondutor] = useState<string>(
    () => localStorage.getItem('motoatlas_nome_condutor') || ''
  );
  const [perfilCondutor, setPerfilCondutor] = useState<PerfilCondutorMota>(() => {
    const salvo = localStorage.getItem('motoatlas_perfil_condutor');
    if (salvo === 'urban' || salvo === 'standard' || salvo === 'touring') return salvo;
    return 'standard';
  });

  // Autonomia e Manutenção da Mota
  const [autonomiaDepositoKm, setAutonomiaDepositoKm] = useState<number>(() =>
    Number(localStorage.getItem('motoatlas_autonomia_deposito') || 280)
  );
  const [kmDesdeAbastecimento, setKmDesdeAbastecimento] = useState<number>(() =>
    Number(localStorage.getItem('motoatlas_km_parcial') || 0)
  );
  const [kmDesdeLubrificacao, setKmDesdeLubrificacao] = useState<number>(() =>
    Number(localStorage.getItem('motoatlas_km_corrente') || 0)
  );
  const [kmTotaisApp, setKmTotaisApp] = useState<number>(() =>
    Number(localStorage.getItem('motoatlas_km_totais_app') || 0)
  );
  const [orientacaoFixa, setOrientacaoFixa] = useState<'auto' | 'portrait' | 'landscape'>(() => {
    const saved = localStorage.getItem('motoatlas_orientacao_fixa');
    return saved === 'portrait' || saved === 'landscape' ? saved : 'auto';
  });

  const [iaAtiva, setIaAtiva] = useState<boolean>(true);
  const [vozAtiva, setVozAtiva] = useState<boolean>(true);
  const [vozPtUri, setVozPtUri] = useState<string>(
    () => localStorage.getItem('motoatlas_voz_pt_uri') || ''
  );
  const [vozesPtDisponiveis, setVozesPtDisponiveis] = useState<OpcaoVozPT[]>([]);
  const [corEcraPreto, setCorEcraPreto] = useState<
    'branco' | 'amarelo_neon' | 'verde_neon' | 'azul_neon' | 'laranja_neon'
  >(
    () =>
      (localStorage.getItem('motoatlas_cor_ecra_preto') as any) || 'amarelo_neon'
  );
  const [corRotaFluorescente, setCorRotaFluorescente] = useState<string>(
    () => localStorage.getItem('motoatlas_cor_rota_fluorescente') || 'auto'
  );
  const [alertasPontosNegrosAtivos, setAlertasPontosNegrosAtivos] = useState<boolean>(true);
  const [alertasTransitoAtivos, setAlertasTransitoAtivos] = useState<boolean>(
    () => localStorage.getItem('motoatlas_transito_ativo') !== 'false'
  );
  const [alertasRadaresAtivos, setAlertasRadaresAtivos] = useState<boolean>(true);
  const [modoHeadingUp, setModoHeadingUp] = useState<boolean>(true);
  const [ecraInteiro, setEcraInteiro] = useState<boolean>(false);
  const [estiloMapa, setEstiloMapa] = useState<EstiloMapaTipo>(() => {
    const saved = localStorage.getItem('motoatlas_estilo_mapa');
    return saved === 'dia' ? 'dia' : 'noite';
  });
  const [perspetivaMapa, setPerspetivaMapa] = useState<PerspetivaMapaTipo>(() => {
    const saved = localStorage.getItem('motoatlas_perspetiva_mapa');
    if (saved === '2d' || saved === '3d_simples' || saved === 'bird_view' || saved === 'carta_militar') {
      return saved;
    }
    return localStorage.getItem('motoatlas_mapa_3d') === 'false' ? '2d' : '3d_simples';
  });
  const mapaClaro = perspetivaMapa === 'carta_militar' || estiloMapa === 'dia';
  const mapaModo3D = perspetivaMapa === '3d_simples' || perspetivaMapa === 'bird_view';
  const [pontoLongPress, setPontoLongPress] = useState<{ lat: number; lng: number } | null>(null);
  const [nomePontoLongPress, setNomePontoLongPress] = useState<string>('');
  const [menuMapaAberto, setMenuMapaAberto] = useState<boolean>(false);
  const [regioesOffline, setRegioesOffline] = useState<RegiaoOfflinePMTiles[]>(() =>
    obterRegioesOfflineGuardadas()
  );
  const [urlsCatalogoRegioes, setUrlsCatalogoRegioes] = useState<Record<string, string>>(() =>
    carregarUrlsCatalogoRegioes()
  );
  const [urlDownloadDiretoPMTiles, setUrlDownloadDiretoPMTiles] = useState<string>('');
  const [progressoDownloadPMTiles, setProgressoDownloadPMTiles] = useState<{
    percentagem: number | null;
    texto: string;
  } | null>(null);
  const abortDownloadPMTilesRef = useRef<AbortController | null>(null);
  const [offlineMapVersion, setOfflineMapVersion] = useState<number>(0);
  const pmtilesInputRef = useRef<HTMLInputElement>(null);
  const [wakeLockAtivo, setWakeLockAtivo] = useState<boolean>(false);

  const [appEncerrada, setAppEncerrada] = useState<boolean>(false);
  const [modoMinimalistaPreto, setModoMinimalistaPreto] = useState<boolean>(false);
  const [ecraPretoInvertido, setEcraPretoInvertido] = useState<boolean>(
    () => localStorage.getItem('motoatlas_ecra_preto_invertido') === 'true'
  );
  const [alertaEcraPretoExpandido, setAlertaEcraPretoExpandido] = useState<boolean>(false);
  const [alertaCockpitExpandido, setAlertaCockpitExpandido] = useState<boolean>(false);
  const [resumoPosViagem, setResumoPosViagem] = useState<{
    viagem: ViagemGravada;
    encerrarDepois: boolean;
    destinoViagem?: LocalPonto | null;
    driveSyncStatus?: EstadoSyncDriveViagem | 'a_enviar';
    driveFileName?: string;
  } | null>(null);
  const [driveConfig, setDriveConfig] = useState(() => obterConfiguracaoDriveSolo());
  const [driveClientIdInput, setDriveClientIdInput] = useState(() => obterConfiguracaoDriveSolo().clientId);
  const [driveFolderInput, setDriveFolderInput] = useState(() => obterConfiguracaoDriveSolo().folderName);
  const [driveAutoSyncInput, setDriveAutoSyncInput] = useState(() => obterConfiguracaoDriveSolo().autoSyncEnabled);
  const [driveLigando, setDriveLigando] = useState(false);
  const [driveFeedback, setDriveFeedback] = useState<string | null>(null);
  const [nomeFavoritoChegada, setNomeFavoritoChegada] = useState<string>('');
  const [editandoFavoritoChegada, setEditandoFavoritoChegada] = useState<boolean>(false);
  const [manobraFocadaMapa, setManobraFocadaMapa] = useState<{
    lat: number;
    lng: number;
    instrucao: string;
    trigger: number;
  } | null>(null);

  useEffect(() => {
    if (!manobraFocadaMapa) return;
    const timer = window.setTimeout(() => {
      setManobraFocadaMapa(null);
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [manobraFocadaMapa]);

  const [locaisSalvos, setLocaisSalvos] = useState<LocalPonto[]>(() => {
    try {
      const saved = localStorage.getItem('motoatlas_locais_salvos');
      return saved ? JSON.parse(saved) : LOCAIS_INICIAIS;
    } catch {
      return LOCAIS_INICIAIS;
    }
  });
  const [novoLocalQuery, setNovoLocalQuery] = useState('');
  const [adicionandoLocal, setAdicionandoLocal] = useState(false);
  const [mostrarInputFavorito,
