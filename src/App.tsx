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
import { falarComIntercom, listarVozesPortuguesas, OpcaoVozPT } from './services/intercomAudioService';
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
  const [mostrarInputFavorito, setMostrarInputFavorito] = useState(false);
  const [modalSalvarAtalhoDestino, setModalSalvarAtalhoDestino] = useState(false);
  const [nomeAtalhoDestino, setNomeAtalhoDestino] = useState('');
  const [confirmarResetTotal, setConfirmarResetTotal] = useState(false);
  const [abaConfigAberta, setAbaConfigAberta] = useState<'mota' | 'condutor' | 'aplicacao' | 'mapas' | null>('mota');
  const [abaLogotipoAberta, setAbaLogotipoAberta] = useState<boolean>(false);

  const [rotasGpxSalvas, setRotasGpxSalvas] = useState<RotaGPXSalva[]>(() => {
    try {
      const saved = localStorage.getItem('motoatlas_rotas_gpx');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Histórico de viagens gravadas (Diário de Bordo / Blackbox)
  const [viagensGravadas, setViagensGravadas] = useState<ViagemGravada[]>(() => {
    try {
      const saved = localStorage.getItem('motoatlas_viagens_gravadas');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [perfilHabitos, setPerfilHabitos] = useState<PerfilHabitosConducao>(() =>
    carregarPerfilHabitos()
  );

  // Radares pessoais marcados pelo utilizador + radares OSM dinâmicos
  const [radaresPessoais, setRadaresPessoais] = useState<RadarSINCRO[]>(() => {
    try {
      const saved = localStorage.getItem('motoatlas_radares_pessoais');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [radaresOsmRota, setRadaresOsmRota] = useState<RadarSINCRO[]>([]);

  const todosRadaresAtivos = useMemo(
    () => [...RADARES_SINCRO_PT, ...radaresPessoais, ...radaresOsmRota],
    [radaresPessoais, radaresOsmRota]
  );

  const [ecraAtivo, setEcraAtivo] = useState<'home' | 'pesquisa_ab' | 'mapa_rota' | 'definicoes'>('home');

  const [origemRota, setOrigemRota] = useState<LocalPonto>({
    nome: 'Avenida do Parque, Rinchoa',
    lat: 38.7845,
    lng: -9.3358,
  });
  const [posicaoGpsAtual, setPosicaoGpsAtual] = useState<{ lat: number; lng: number } | null>({
    lat: 38.7845,
    lng: -9.3358,
  });
  const [headingGpsGraus, setHeadingGpsGraus] = useState<number>(0);
  const velocidadeAtualRef = useRef<number>(0);
  const bussolaAutorizadaRef = useRef<boolean>(false);
  const [altitudeGpsMetros, setAltitudeGpsMetros] = useState<number | null>(null);
  const [inclinacaoMotaGraus, setInclinacaoMotaGraus] = useState<number>(0);
  const [taraInclinacaoGraus, setTaraInclinacaoGraus] = useState<number>(() =>
    Number(localStorage.getItem('motoatlas_tara_inclinacao') || 0)
  );
  const [alertaInclinacaoAtivo, setAlertaInclinacaoAtivo] = useState<boolean>(() => {
    const saved = localStorage.getItem('motoatlas_alerta_inclinacao_ativo');
    return saved === null ? true : saved === 'true';
  });
  const [limiarAlertaInclinacao, setLimiarAlertaInclinacao] = useState<number>(() =>
    Number(localStorage.getItem('motoatlas_limiar_alerta_inclinacao') || 40)
  );
  const [alertaInclinacaoBanner, setAlertaInclinacaoBanner] = useState<{
    graus: number;
    lado: 'ESQ' | 'DIR';
  } | null>(null);
  const [maxInclinacaoSessao, setMaxInclinacaoSessao] = useState<{ esq: number; dir: number }>({
    esq: 0,
    dir: 0,
  });
  const inclinacaoBrutaRef = useRef<number>(0);
  const inclinacaoAtualRef = useRef<number>(0);
  const estavaAcimaLimiarInclRef = useRef<boolean>(false);
  const ultimoAlertaInclMsRef = useRef<number>(0);
  const [precisaoGpsMetros, setPrecisaoGpsMetros] = useState<number | null>(null);
  const [destino, setDestino] = useState<LocalPonto | null>(null);
  const [paragemIntermedia, setParagemIntermedia] = useState<LocalPonto | null>(null);
  const [velocidadeAtualKmh, setVelocidadeAtualKmh] = useState<number>(0);
  const [indicePassoAtivo, setIndicePassoAtivo] = useState<number>(0);
  const passosAnunciadosRef = useRef<Set<string>>(new Set());
  const [distanciaAteManobraMetros, setDistanciaAteManobraMetros] = useState<number | null>(null);
  const [seguirMotoNoMapa, setSeguirMotoNoMapa] = useState<boolean>(true);
  const [recenterTrigger, setRecenterTrigger] = useState<number>(0);
  const [aRecalcularRota, setARecalcularRota] = useState<boolean>(false);
  const [modoTrilhoGpxAtivo, setModoTrilhoGpxAtivo] = useState<boolean>(false);
  const [modoConducaoLivre, setModoConducaoLivre] = useState<boolean>(false);
  const [infoViaLivre, setInfoViaLivre] = useState<InfoViaAtual | null>(null);
  const [kmSessaoLivre, setKmSessaoLivre] = useState<number>(0);
  const [inicioSessaoLivreMs, setInicioSessaoLivreMs] = useState<number>(Date.now());
  const ultimaConsultaViaPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const ultimaConsultaRadarRaioPosRef = useRef<{ lat: number; lng: number } | null>(null);

  const [modalParagensAberto, setModalParagensAberto] = useState<'combustivel' | 'cafe' | null>(null);
  const [paragensEncontradas, setParagensEncontradas] = useState<ParagemRota[]>([]);
  const [aProcurarParagens, setAProcurarParagens] = useState<boolean>(false);

  // Gravação ativa de telemetria (com cache leve de meteorologia Open-Meteo)
  const pontosGravacaoRef = useRef<PontoTelemetria[]>([]);
  const climaAtualLogRef = useRef<CondicoesClimaticasLog | null>(null);
  const ultimaConsultaClimaTsRef = useRef<number>(0);
  const aConsultarClimaRef = useRef<boolean>(false);
  const inicioGravacaoTsRef = useRef<number>(Date.now());
  const ultimaPosicaoRef = useRef<{ lat: number; lng: number } | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchMultiFingerRef = useRef<boolean>(false);

  const watchIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<any>(null);
  const ultimoRecalculoTsRef = useRef<number>(0);
  const contadorForaRotaRef = useRef<number>(0);

  const [pontoNegroProximo, setPontoNegroProximo] = useState<{
    ponto: PontoNegroANSR;
    distanciaMetros: number;
  } | null>(null);
  const pontosNegrosAnunciadosRef = useRef<Set<string>>(new Set());

  const [incidentesArea, setIncidentesArea] = useState<IncidenteTransito[]>([]);
  const [incidenteProximo, setIncidenteProximo] = useState<{
    incidente: IncidenteTransito;
    distanciaMetros: number;
  } | null>(null);
  const incidentesAnunciadosRef = useRef<Set<string>>(new Set());
  const ultimaConsultaTransitoRef = useRef<{ lat: number; lng: number; ts: number } | null>(null);

  const [radarProximo, setRadarProximo] = useState<{
    radar: RadarSINCRO;
    distanciaMetros: number;
  } | null>(null);
  const radaresAnunciadosRef = useRef<Set<string>>(new Set());

  const [queryPesquisa, setQueryPesquisa] = useState('');
  const [sugestoesPesquisa, setSugestoesPesquisa] = useState<LocalPonto[]>([]);
  const [aPesquisar, setAPesquisar] = useState(false);
  const [marcarNoMapaAtivo, setMarcarNoMapaAtivo] = useState(false);

  const [rotas, setRotas] = useState<RotaCompleta[]>([]);
  const [modoAtivo, setModoAtivo] = useState<ModoNavegacao>('ia');
  const [rotaManualId, setRotaManualId] = useState<string | null>(null);
  const [decisaoIA, setDecisaoIA] = useState<DecisaoRotaIA | null>(null);
  const [carregandoRotas, setCarregandoRotas] = useState(false);
  const [carregandoIA, setCarregandoIA] = useState(false);
  const [emNavegacao, setEmNavegacao] = useState(false);
  const [soMapaExpandido, setSoMapaExpandido] = useState(false);

  const marcaAtivaObj = useMemo(
    () => MARCAS_MOTA.find((m) => m.id === marcaMotaId) || MARCAS_MOTA[0],
    [marcaMotaId]
  );

  const autonomiaRestanteKm = Math.max(0, Math.round(autonomiaDepositoKm - kmDesdeAbastecimento));

  useEffect(() => {
    const timer = setTimeout(() => setMostrarSplash(false), 1800);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    localStorage.setItem('motoatlas_locais_salvos', JSON.stringify(locaisSalvos));
  }, [locaisSalvos]);

  useEffect(() => {
    localStorage.setItem('motoatlas_rotas_gpx', JSON.stringify(rotasGpxSalvas));
  }, [rotasGpxSalvas]);

  useEffect(() => {
    localStorage.setItem('motoatlas_viagens_gravadas', JSON.stringify(viagensGravadas));
  }, [viagensGravadas]);

  useEffect(() => {
    localStorage.setItem('motoatlas_radares_pessoais', JSON.stringify(radaresPessoais));
  }, [radaresPessoais]);

  useEffect(() => {
    localStorage.setItem('motoatlas_km_parcial', String(kmDesdeAbastecimento));
  }, [kmDesdeAbastecimento]);

  useEffect(() => {
    localStorage.setItem('motoatlas_km_corrente', String(kmDesdeLubrificacao));
  }, [kmDesdeLubrificacao]);

  useEffect(() => {
    localStorage.setItem('motoatlas_km_totais_app', String(kmTotaisApp));
  }, [kmTotaisApp]);

  useEffect(() => {
    localStorage.setItem('motoatlas_orientacao_fixa', orientacaoFixa);
    const aplicarBloqueioOrientacao = async () => {
      const orientation = (screen as any)?.orientation;
      if (orientacaoFixa === 'auto') {
        document.documentElement.removeAttribute('data-forced-orientation');
        if (orientation && orientation.unlock) {
          try {
            orientation.unlock();
          } catch {}
        }
        return;
      }

      document.documentElement.setAttribute('data-forced-orientation', orientacaoFixa);
      if (orientation && orientation.lock) {
        try {
          await orientation.lock(orientacaoFixa);
        } catch {
          // Em iOS Safari / WebView sem suporte nativo a orientation.lock, o atributo data-forced-orientation força a rotação via CSS
        }
      }
    };
    aplicarBloqueioOrientacao();
  }, [orientacaoFixa]);

  useEffect(() => {
    const atualizarVozes = () => {
      const lista = listarVozesPortuguesas();
      if (lista.length > 0) setVozesPtDisponiveis(lista);
    };
    atualizarVozes();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = atualizarVozes;
    }
  }, []);

  const falarTexto = useCallback(
    (texto: string) => {
      falarComIntercom(texto, vozAtiva, vozPtUri);
    },
    [vozAtiva, vozPtUri]
  );

  const alternarSilenciarAlertas = useCallback(() => {
    setVozAtiva((prev) => {
      const novoEstado = !prev;
      if (!novoEstado && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {}
      }
      return novoEstado;
    });
  }, []);

  // WakeLock para manter ecrã sempre ligado durante a condução
  useEffect(() => {
    const gerirWakeLock = async () => {
      const nav = navigator as any;
      if (!nav.wakeLock) return;

      if ((emNavegacao || modoConducaoLivre) && !appEncerrada) {
        try {
          wakeLockRef.current = await nav.wakeLock.request('screen');
          setWakeLockAtivo(true);
          wakeLockRef.current.addEventListener('release', () => {
            setWakeLockAtivo(false);
          });
        } catch {
          setWakeLockAtivo(false);
        }
      } else if (wakeLockRef.current) {
        await wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
        setWakeLockAtivo(false);
      }
    };

    gerirWakeLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && (emNavegacao || modoConducaoLivre)) {
        gerirWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [emNavegacao, appEncerrada]);

  const rotaSelecionada = useMemo(() => {
    if (rotas.length === 0) return undefined;
    if (rotaManualId) {
      return rotas.find((r) => r.id === rotaManualId) || rotas[0];
    }
    if (modoAtivo === 'ia' && decisaoIA) {
      return rotas.find((r) => r.id === decisaoIA.rota_escolhida_id) || rotas[0];
    }
    if (modoAtivo === 'sem_portagens') {
      return (
        rotas.find((r) => r.tipoVia === 'sem_portagens') ||
        rotas.find((r) => !r.temPortagens) ||
        rotas[0]
      );
    }
    if (modoAtivo === 'sinuosa') {
      return (
        rotas.find((r) => r.tipoVia === 'sinuosa') ||
        [...rotas].sort((a, b) => (b.indiceSinuosidade || 0) - (a.indiceSinuosidade || 0))[0]
      );
    }
    return (
      rotas.find((r) => r.tipoVia === 'rapida') ||
      [...rotas].sort((a, b) => a.tempoEstimadoMin - b.tempoEstimadoMin)[0]
    );
  }, [rotas, modoAtivo, decisaoIA, rotaManualId]);

  const passosLista = rotaSelecionada?.passos || [];
  const passoAtual = passosLista[indicePassoAtivo] || passosLista[0];
  const proximoPasso = passosLista[indicePassoAtivo + 1];
  const limiteVia = radarProximo
    ? radarProximo.radar.limiteKmh
    : modoConducaoLivre
    ? infoViaLivre?.limiteKmh ?? 50
    : passoAtual?.limiteViaKmh ?? 50;

  // Enriquecer rota selecionada com radares dinâmicos OSM (PT/ES)
  useEffect(() => {
    if (!rotaSelecionada || rotaSelecionada.coordenadas.length < 2) return;
    let cancelado = false;

    procurarRadaresOSMNaRota(rotaSelecionada.coordenadas).then((osmRadares) => {
      if (cancelado || osmRadares.length === 0) return;
      setRadaresOsmRota(osmRadares);
      setRotas((prev) =>
        prev.map((r) => ({
          ...r,
          radaresRota: detetarRadaresNaRota(r.coordenadas, [
            ...RADARES_SINCRO_PT,
            ...radaresPessoais,
            ...osmRadares,
          ]),
        }))
      );
    });

    return () => {
      cancelado = true;
    };
  }, [rotaSelecionada?.id]);

  // Navegação turn-by-turn e recálculo automático fora da rota
  useEffect(() => {
    if (!emNavegacao || !rotaSelecionada || !posicaoGpsAtual || !destino) {
      setDistanciaAteManobraMetros(null);
      return;
    }

    const passos = rotaSelecionada.passos;
    if (passos && passos.length > 0) {
      const passoCorrente = passos[indicePassoAtivo];
      if (passoCorrente) {
        const dist = calcularDistanciaMetros(
          posicaoGpsAtual.lat,
          posicaoGpsAtual.lng,
          passoCorrente.coordenada[0],
          passoCorrente.coordenada[1]
        );
        setDistanciaAteManobraMetros(dist);

        const formatarTextoManobra = (p: typeof passoCorrente, distM: number) => {
          const ehRotunda = isManobraRotunda(p.tipoManobra, p.modificador);

          // Nas rotundas: frase ultra-curta para terminar antes de entrar no anel sem sobreposições
          if (ehRotunda) {
            if (typeof p.saidaRotunda === 'number' && p.saidaRotunda > 0) {
              return distM <= 75
                ? `Saia na ${p.saidaRotunda}.ª saída.`
                : `Rotunda, ${p.saidaRotunda}.ª saída.`;
            }
            return distM <= 75 ? 'Saia da rotunda.' : 'Entre na rotunda.';
          }

          const viaAnterior =
            indicePassoAtivo > 0
              ? passos[indicePassoAtivo - 1]?.rua
              : infoViaLivre?.nomeVia;
          const mesmaEstrada = saoMesmaVia(p.rua, viaAnterior);
          const alvoVia =
            p.rua && p.rua !== 'Via sem nome' && !mesmaEstrada
              ? ` para ${p.rua}`
              : '';

          if (distM <= 70) {
            return `Agora, ${p.instrucao}${alvoVia}.`;
          }

          const distArredondada =
            distM >= 1000
              ? formatarDistanciaVoz(distM)
              : `${Math.max(50, Math.round(distM / 50) * 50)} metros`;
          return `A ${distArredondada}, ${p.instrucao}${alvoVia}.`;
        };

        // Apenas 2 patamares limpos (pré-aviso e execução), sem disparo extra ao trocar de passo
        const limiarPreAviso = velocidadeAtualKmh > 85 ? 450 : 250;
        const chavePreAviso = `${indicePassoAtivo}_pre`;
        const chaveFinal = `${indicePassoAtivo}_final`;

        if (
          dist <= limiarPreAviso &&
          dist > 95 &&
          !passosAnunciadosRef.current.has(chavePreAviso)
        ) {
          passosAnunciadosRef.current.add(chavePreAviso);
          falarTexto(formatarTextoManobra(passoCorrente, dist));
        } else if (dist <= 65 && !passosAnunciadosRef.current.has(chaveFinal)) {
          passosAnunciadosRef.current.add(chaveFinal);
          falarTexto(formatarTextoManobra(passoCorrente, dist));
        }

        if (dist < 30 && indicePassoAtivo < passos.length - 1) {
          setIndicePassoAtivo(indicePassoAtivo + 1);
        }
      }
    }

    if (!modoTrilhoGpxAtivo && rotaSelecionada.coordenadas.length > 2) {
      const { distanciaMetros: distLinha, rumoSegmentoGraus } = analisarProximidadeRota(
        posicaoGpsAtual.lat,
        posicaoGpsAtual.lng,
        rotaSelecionada.coordenadas
      );

      // Tolerância adaptativa à imprecisão GPS urbana para eliminar falsos "fora de rota"
      const margemGpsUrbana = Math.min(60, Math.round((precisaoGpsMetros || 15) * 1.6));
      const limiarForaRotaM = Math.max(95, 70 + margemGpsUrbana);

      if (distLinha > limiarForaRotaM) {
        contadorForaRotaRef.current += 1;
        const agora = Date.now();
        if (
          contadorForaRotaRef.current >= 3 &&
          !aRecalcularRota &&
          agora - ultimoRecalculoTsRef.current > 16000
        ) {
          ultimoRecalculoTsRef.current = agora;
          contadorForaRotaRef.current = 0;
          setARecalcularRota(true);

          const diffRumo = Math.abs(
            ((headingGpsGraus - rumoSegmentoGraus + 540) % 360) - 180
          );
          const sentidoInverso = velocidadeAtualKmh >= 6 && diffRumo > 125;

          if (sentidoInverso) {
            falarTexto('Fora de rota, faça inversão de marcha.');
          } else {
            falarTexto('Fora de rota. A recalcular novo trajeto.');
          }

          calcularRotasAlternativas(
            {
              nome: 'Posição GPS Atual',
              lat: posicaoGpsAtual.lat,
              lng: posicaoGpsAtual.lng,
            },
            destino,
            paragemIntermedia,
            todosRadaresAtivos,
            tomtomKey,
            perfilCondutor
          )
            .then((novasRotas) => {
              if (novasRotas.length > 0) {
                const passoAnteriorRef = rotaSelecionada.passos?.[indicePassoAtivo];
                const instrucaoAnterior = `${passoAnteriorRef?.instrucao || ''}_${passoAnteriorRef?.rua || ''}`;
                const primeiroPasso = novasRotas[0]?.passos?.[0];
                const novaInstrucao = `${primeiroPasso?.instrucao || ''}_${primeiroPasso?.rua || ''}`;

                setRotas(novasRotas);
                passosAnunciadosRef.current.clear();
                if (instrucaoAnterior === novaInstrucao) {
                  passosAnunciadosRef.current.add('0_pre');
                }
                setIndicePassoAtivo(0);
                setRotaManualId(null);
                const exigeInversao =
                  !sentidoInverso &&
                  primeiroPasso &&
                  (primeiroPasso.modificador === 'uturn' ||
                    /invers[aã]o/i.test(primeiroPasso.instrucao || ''));
                if (exigeInversao) {
                  falarTexto('Fora de rota, faça inversão de marcha.');
                }
              }
            })
            .finally(() => {
              setARecalcularRota(false);
            });
        }
      } else {
        contadorForaRotaRef.current = 0;
      }
    }
  }, [
    posicaoGpsAtual,
    emNavegacao,
    rotaSelecionada,
    indicePassoAtivo,
    destino,
    paragemIntermedia,
    modoTrilhoGpxAtivo,
    aRecalcularRota,
    todosRadaresAtivos,
    falarTexto,
  ]);

  // Alerta de radares (SINCRO PT + Dinâmicos OSM PT/ES + Pessoais)
  useEffect(() => {
    if (!alertasRadaresAtivos || !posicaoGpsAtual || appEncerrada) {
      setRadarProximo(null);
      return;
    }

    let maisProximo: { radar: RadarSINCRO; distanciaMetros: number } | null = null;

    for (const rad of todosRadaresAtivos) {
      const dist = calcularDistanciaMetros(
        posicaoGpsAtual.lat,
        posicaoGpsAtual.lng,
        rad.lat,
        rad.lng
      );
      if (dist <= rad.raioAlertaMetros) {
        if (!maisProximo || dist < maisProximo.distanciaMetros) {
          maisProximo = { radar: rad, distanciaMetros: dist };
        }
      } else if (dist > rad.raioAlertaMetros + 650) {
        radaresAnunciadosRef.current.delete(rad.id);
      }
    }

    setRadarProximo(maisProximo);

    if (maisProximo && !radaresAnunciadosRef.current.has(maisProximo.radar.id)) {
      radaresAnunciadosRef.current.add(maisProximo.radar.id);
      const tipoTxt =
        maisProximo.radar.tipo === 'velocidade_media'
          ? 'radar de velocidade média'
          : 'radar';
      const acimaLimite = velocidadeAtualKmh > maisProximo.radar.limiteKmh + excessoVelocidade;
      falarTexto(
        `${acimaLimite ? 'Atenção, excesso de velocidade! ' : ''}Aproximação de ${tipoTxt} na ${
          maisProximo.radar.via
        }, limite ${maisProximo.radar.limiteKmh} quilómetros por hora.`
      );
    }
  }, [
    posicaoGpsAtual,
    alertasRadaresAtivos,
    appEncerrada,
    todosRadaresAtivos,
    velocidadeAtualKmh,
    excessoVelocidade,
    falarTexto,
  ]);

  // Monitorização de Trânsito, Acidentes e Cortes de Estrada em Tempo Real (TomTom Live)
  useEffect(() => {
    if (!alertasTransitoAtivos || !tomtomKey.trim() || !posicaoGpsAtual || appEncerrada) {
      setIncidenteProximo(null);
      return;
    }

    const agora = Date.now();
    const precisaConsultar =
      !ultimaConsultaTransitoRef.current ||
      agora - ultimaConsultaTransitoRef.current.ts > 180_000 ||
      calcularDistanciaMetros(
        ultimaConsultaTransitoRef.current.lat,
        ultimaConsultaTransitoRef.current.lng,
        posicaoGpsAtual.lat,
        posicaoGpsAtual.lng
      ) > 4000;

    if (precisaConsultar) {
      ultimaConsultaTransitoRef.current = {
        lat: posicaoGpsAtual.lat,
        lng: posicaoGpsAtual.lng,
        ts: agora,
      };
      consultarIncidentesEmRaio(tomtomKey, posicaoGpsAtual.lat, posicaoGpsAtual.lng, 12).then(
        (lista) => {
          if (lista.length > 0) setIncidentesArea(lista);
        }
      );
    }

    const temRotaAtiva = Boolean(
      !modoConducaoLivre &&
        rotaSelecionada &&
        rotaSelecionada.coordenadas &&
        rotaSelecionada.coordenadas.length > 1
    );

    const candidatosBrutos = [
      ...(rotaSelecionada?.incidentesTransitoRota || []),
      ...incidentesArea,
    ];

    // Deduplicar por ID
    const mapaUnicos = new Map<string, IncidenteTransito>();
    for (const item of candidatosBrutos) {
      if (!mapaUnicos.has(item.id)) {
        mapaUnicos.set(item.id, item);
      }
    }

    // Se houver rota programada (ou nova rota recalculada), restringir estritamente a ocorrências
    // que estejam sobre o traçado da rota ativa (<= 65 metros do eixo da via), ignorando ruas paralelas!
    const candidatos = Array.from(mapaUnicos.values()).filter((inc) => {
      if (!temRotaAtiva || !rotaSelecionada) return true;
      const distAoEixoRota = distanciaMinimaARotaMetros(
        inc.lat,
        inc.lng,
        rotaSelecionada.coordenadas
      );
      return distAoEixoRota <= 65;
    });

    let maisProximo: { incidente: IncidenteTransito; distanciaMetros: number } | null = null;
    for (const inc of candidatos) {
      const dist = calcularDistanciaMetros(
        posicaoGpsAtual.lat,
        posicaoGpsAtual.lng,
        inc.lat,
        inc.lng
      );
      if (dist <= 1500) {
        if (!maisProximo || dist < maisProximo.distanciaMetros) {
          maisProximo = { incidente: inc, distanciaMetros: dist };
        }
      }
    }

    setIncidenteProximo(maisProximo);

    if (maisProximo && !incidentesAnunciadosRef.current.has(maisProximo.incidente.id)) {
      incidentesAnunciadosRef.current.add(maisProximo.incidente.id);
      const inc = maisProximo.incidente;

      // Automatismo IA: reduz avisos sonoros de engarrafamento/trânsito parado em ambiente urbano e hora de ponta
      const agoraDt = new Date();
      const diaSemana = agoraDt.getDay(); // 1..5 dias úteis
      const minutosDia = agoraDt.getHours() * 60 + agoraDt.getMinutes();
      const emHoraPonta =
        diaSemana >= 1 &&
        diaSemana <= 5 &&
        ((minutosDia >= 7 * 60 + 30 && minutosDia <= 10 * 60) ||
          (minutosDia >= 17 * 60 && minutosDia <= 20 * 60));
      const ambienteUrbano = limiteVia <= 60 || velocidadeAtualKmh <= 55;
      const ehApenasEngarrafamento =
        inc.tipo === 'engarrafamento' ||
        /engarrafamento|tr[âa]nsito lento|fila/i.test(`${inc.titulo} ${inc.descricao}`);

      const suprimirSomHoraPonta =
        iaAtiva && emHoraPonta && ambienteUrbano && ehApenasEngarrafamento;

      if (!suprimirSomHoraPonta) {
        falarTexto(
          `Alerta de trânsito a ${maisProximo.distanciaMetros} metros na ${inc.via}. ${inc.titulo}. ${inc.descricao}.`
        );
      }
    }
  }, [posicaoGpsAtual, alertasTransitoAtivos, tomtomKey, appEncerrada, rotaSelecionada, incidentesArea, modoConducaoLivre, falarTexto]);

  // Alerta de Pontos Negros ANSR
  useEffect(() => {
    if (!alertasPontosNegrosAtivos || !posicaoGpsAtual || appEncerrada) {
      setPontoNegroProximo(null);
      return;
    }

    let maisProximo: { ponto: PontoNegroANSR; distanciaMetros: number } | null = null;

    for (const pn of PONTOS_NEGROS_ANSR) {
      const dist = calcularDistanciaMetros(
        posicaoGpsAtual.lat,
        posicaoGpsAtual.lng,
        pn.lat,
        pn.lng
      );
      if (dist <= pn.raioAlertaMetros) {
        if (!maisProximo || dist < maisProximo.distanciaMetros) {
          maisProximo = { ponto: pn, distanciaMetros: dist };
        }
      } else if (dist > pn.raioAlertaMetros + 650) {
        pontosNegrosAnunciadosRef.current.delete(pn.id);
      }
    }

    setPontoNegroProximo(maisProximo);

    if (maisProximo && !pontosNegrosAnunciadosRef.current.has(maisProximo.ponto.id)) {
      pontosNegrosAnunciadosRef.current.add(maisProximo.ponto.id);
      falarTexto(
        `Atenção! Zona de ponto negro ANSR na ${maisProximo.ponto.via}, ${maisProximo.ponto.zona}. ${maisProximo.ponto.riscoMotociclistas}.`
      );
    }
  }, [posicaoGpsAtual, alertasPontosNegrosAtivos, appEncerrada, falarTexto]);


  // Atualização contínua da estrada atual, limite de velocidade OSM e radares em raio de 15km na Condução Livre
  useEffect(() => {
    if (!modoConducaoLivre || !posicaoGpsAtual || appEncerrada) return;

    const precisaAtualizarVia =
      !ultimaConsultaViaPosRef.current ||
      calcularDistanciaMetros(
        ultimaConsultaViaPosRef.current.lat,
        ultimaConsultaViaPosRef.current.lng,
        posicaoGpsAtual.lat,
        posicaoGpsAtual.lng
      ) >= 220;

    if (precisaAtualizarVia) {
      ultimaConsultaViaPosRef.current = { ...posicaoGpsAtual };
      obterInfoViaAtualOSM(posicaoGpsAtual.lat, posicaoGpsAtual.lng).then((info) => {
        if (info) setInfoViaLivre(info);
      });
    }

    const precisaAtualizarRadares =
      !ultimaConsultaRadarRaioPosRef.current ||
      calcularDistanciaMetros(
        ultimaConsultaRadarRaioPosRef.current.lat,
        ultimaConsultaRadarRaioPosRef.current.lng,
        posicaoGpsAtual.lat,
        posicaoGpsAtual.lng
      ) >= 8000;

    if (precisaAtualizarRadares) {
      ultimaConsultaRadarRaioPosRef.current = { ...posicaoGpsAtual };
      procurarRadaresEmRaioOSM(posicaoGpsAtual.lat, posicaoGpsAtual.lng, 15000).then((lista) => {
        if (lista.length > 0) setRadaresOsmRota(lista);
      });
    }
  }, [modoConducaoLivre, posicaoGpsAtual, appEncerrada]);

  // Bússola inercial em tempo real (iOS webkitCompassHeading + Android deviceorientation)
  // Atua instantaneamente parado ou a baixa velocidade (< 8 km/h) ao mexer o telemóvel/guiador
  const ativarBussolaDispositivo = async () => {
    if (bussolaAutorizadaRef.current) return;
    try {
      const DeviceOrientationEvt = window.DeviceOrientationEvent as any;
      if (DeviceOrientationEvt && typeof DeviceOrientationEvt.requestPermission === 'function') {
        const res = await DeviceOrientationEvt.requestPermission();
        if (res === 'granted') {
          bussolaAutorizadaRef.current = true;
        }
      } else {
        bussolaAutorizadaRef.current = true;
      }
    } catch {
      // ignora se o utilizador recusar ou não houver sensor
    }
  };

  const tocarBeepAlertaInclinacao = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1046, ctx.currentTime);
      gain.gain.setValueAtTime(0.16, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.14);
      setTimeout(() => {
        ctx.close().catch(() => {});
      }, 200);
    } catch {}
  }, []);

  const calibrarZeroInclinacao = useCallback(() => {
    const novaTara = inclinacaoBrutaRef.current;
    setTaraInclinacaoGraus(novaTara);
    localStorage.setItem('motoatlas_tara_inclinacao', String(novaTara));
    inclinacaoAtualRef.current = 0;
    estavaAcimaLimiarInclRef.current = false;
    setAlertaInclinacaoBanner(null);
    setInclinacaoMotaGraus(0);
    setMaxInclinacaoSessao({ esq: 0, dir: 0 });
  }, []);

  useEffect(() => {
    if (appEncerrada) return;
    let ultimoUpdateBussolaMs = 0;

    const handleOrientation = (event: DeviceOrientationEvent) => {
      const now = performance.now();
      if (now - ultimoUpdateBussolaMs < 32) return; // ~30 Hz de leitura de sensor
      ultimoUpdateBussolaMs = now;

      const screenAngle =
        (window.screen?.orientation?.angle ?? (window as any).orientation ?? 0) as number;

      // 1. Medição do ângulo de inclinação lateral (Lean Angle) a qualquer velocidade
      if (typeof event.gamma === 'number' && typeof event.beta === 'number') {
        let rollBruto = 0;
        if (screenAngle === 90) {
          rollBruto = -event.beta;
        } else if (screenAngle === 270 || screenAngle === -90) {
          rollBruto = event.beta;
        } else {
          rollBruto = event.gamma;
        }

        if (Number.isFinite(rollBruto)) {
          inclinacaoBrutaRef.current = rollBruto;
          const calibrado = Math.max(-65, Math.min(65, rollBruto - taraInclinacaoGraus));
          const suavizado = inclinacaoAtualRef.current * 0.72 + calibrado * 0.28;
          const arredondado = Math.round(suavizado);
          inclinacaoAtualRef.current = suavizado;
          setInclinacaoMotaGraus(arredondado);

          const absGraus = Math.abs(arredondado);
          if (arredondado < -2) {
            setMaxInclinacaoSessao((prev) =>
              absGraus > prev.esq ? { ...prev, esq: absGraus } : prev
            );
          } else if (arredondado > 2) {
            setMaxInclinacaoSessao((prev) =>
              arredondado > prev.dir ? { ...prev, dir: arredondado } : prev
            );
          }

          // Alerta de inclinação limite (ex.: >= 40°) com histerese de 6° para evitar repetições na mesma curva
          if (alertaInclinacaoAtivo && absGraus >= limiarAlertaInclinacao) {
            const ladoAtual: 'ESQ' | 'DIR' = arredondado < 0 ? 'ESQ' : 'DIR';
            setAlertaInclinacaoBanner({ graus: absGraus, lado: ladoAtual });
            if (!estavaAcimaLimiarInclRef.current && now - ultimoAlertaInclMsRef.current > 5000) {
              estavaAcimaLimiarInclRef.current = true;
              ultimoAlertaInclMsRef.current = now;
              tocarBeepAlertaInclinacao();
            }
          } else if (absGraus < Math.max(15, limiarAlertaInclinacao - 6)) {
            if (estavaAcimaLimiarInclRef.current) {
              estavaAcimaLimiarInclRef.current = false;
              setAlertaInclinacaoBanner(null);
            }
          }
        }
      }

      // 2. Bússola inercial: acima de 8 km/h prevalece o rumo GPS para estabilidade total
      if (velocidadeAtualRef.current >= 8) return;

      const evAny = event as any;
      let headingDeg: number | null = null;

      if (typeof evAny.webkitCompassHeading === 'number' && !Number.isNaN(evAny.webkitCompassHeading)) {
        headingDeg = evAny.webkitCompassHeading;
      } else if (event.alpha !== null && typeof event.alpha === 'number') {
        headingDeg = (360 - event.alpha) % 360;
      }

      if (headingDeg !== null && Number.isFinite(headingDeg)) {
        const ajustado = (headingDeg + screenAngle + 360) % 360;
        setHeadingGpsGraus(Math.round(ajustado));
      }
    };

    window.addEventListener('deviceorientationabsolute' as any, handleOrientation, true);
    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => {
      window.removeEventListener('deviceorientationabsolute' as any, handleOrientation, true);
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [
    appEncerrada,
    taraInclinacaoGraus,
    alertaInclinacaoAtivo,
    limiarAlertaInclinacao,
    tocarBeepAlertaInclinacao,
    falarTexto,
  ]);

  // Monitorização contínua GPS + Heading + Altitude + Odómetro + Blackbox
  useEffect(() => {
    if (appEncerrada || !navigator.geolocation) return;

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };

        const velInstantaneaKmh =
          typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
            ? pos.coords.speed * 3.6
            : 0;
        velocidadeAtualRef.current = velInstantaneaKmh;

        // Calcular rumo (heading) GPS em andamento (>= 6 km/h) para evitar trepidação magnético-elétrica
        if (
          typeof pos.coords.heading === 'number' &&
          !Number.isNaN(pos.coords.heading) &&
          velInstantaneaKmh >= 6
        ) {
          setHeadingGpsGraus(Math.round(pos.coords.heading));
        } else if (ultimaPosicaoRef.current) {
          const distMov = calcularDistanciaMetros(
            ultimaPosicaoRef.current.lat,
            ultimaPosicaoRef.current.lng,
            coords.lat,
            coords.lng
          );
          if (distMov >= 4) {
            setHeadingGpsGraus(
              calcularBearingGraus(
                ultimaPosicaoRef.current.lat,
                ultimaPosicaoRef.current.lng,
                coords.lat,
                coords.lng
              )
            );
          }
        }

        // Acumular odómetro de autonomia e manutenção
        if (ultimaPosicaoRef.current) {
          const deltaM = calcularDistanciaMetros(
            ultimaPosicaoRef.current.lat,
            ultimaPosicaoRef.current.lng,
            coords.lat,
            coords.lng
          );
          if (deltaM >= 5 && deltaM < 2000) {
            const deltaKm = deltaM / 1000;
            setKmDesdeAbastecimento((prev) => Number((prev + deltaKm).toFixed(2)));
            setKmDesdeLubrificacao((prev) => Number((prev + deltaKm).toFixed(2)));
            setKmTotaisApp((prev) => Number((prev + deltaKm).toFixed(2)));
            if (modoConducaoLivre) {
              setKmSessaoLivre((prev) => Number((prev + deltaKm).toFixed(2)));
            }
          }
        }
        ultimaPosicaoRef.current = coords;

        setPosicaoGpsAtual(coords);
        if (typeof pos.coords.accuracy === 'number') {
          setPrecisaoGpsMetros(Math.round(pos.coords.accuracy));
        }
        if (typeof pos.coords.altitude === 'number' && !Number.isNaN(pos.coords.altitude)) {
          setAltitudeGpsMetros(Math.round(pos.coords.altitude));
        }
        const velKmh =
          typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
            ? Math.round(pos.coords.speed * 3.6)
            : 0;
        setVelocidadeAtualKmh(velKmh);

        // Registar ponto na Blackbox se em navegação (inclui velocidade, inclinação, clima e tráfego)
        if (emNavegacao || modoConducaoLivre) {
          const agoraMs = Date.now();
          const climaCache = climaAtualLogRef.current;
          const distDesdeClimaM = climaCache
            ? calcularDistanciaMetros(climaCache.lat, climaCache.lng, coords.lat, coords.lng)
            : Infinity;

          if (
            !aConsultarClimaRef.current &&
            (agoraMs - ultimaConsultaClimaTsRef.current >= 15 * 60 * 1000 ||
              distDesdeClimaM >= 12000)
          ) {
            aConsultarClimaRef.current = true;
            ultimaConsultaClimaTsRef.current = agoraMs;
            void obterClimaAtualOpenMeteo(coords.lat, coords.lng)
              .then((resClima) => {
                if (resClima) {
                  climaAtualLogRef.current = resClima;
                }
              })
              .finally(() => {
                aConsultarClimaRef.current = false;
              });
          }

          const trafegoSnap = avaliarTrafegoInstantaneo({
            lat: coords.lat,
            lng: coords.lng,
            speedKmh: velKmh,
            limiteViaKmh: limiteVia,
            incidentesProximos: incidentesArea,
            nivelRota: rotaSelecionada?.nivelTransito,
            temTomTom: Boolean(tomtomKey && tomtomKey.trim()),
          });

          const cAtivo = climaAtualLogRef.current;
          pontosGravacaoRef.current.push({
            lat: coords.lat,
            lng: coords.lng,
            alt: typeof pos.coords.altitude === 'number' ? pos.coords.altitude : null,
            speedKmh: velKmh,
            leanDeg: Math.round(inclinacaoAtualRef.current),
            tempC: cAtivo ? cAtivo.tempC : null,
            windKmh: cAtivo ? cAtivo.ventoKmh : null,
            humidityPct: cAtivo ? cAtivo.humidadePct : null,
            weatherCode: cAtivo ? cAtivo.weatherCode : null,
            weatherText: cAtivo ? cAtivo.estadoTexto : null,
            trafficLevel: trafegoSnap.nivel,
            trafficSource: trafegoSnap.fonte,
            timestampISO: new Date().toISOString(),
          });
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 1500, timeout: 8000 }
    );

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [appEncerrada, emNavegacao, modoConducaoLivre]);

  const iniciarConducaoLivre = () => {
    void ativarBussolaDispositivo();
    pontosGravacaoRef.current = [];
    inicioGravacaoTsRef.current = Date.now();
    ultimaConsultaViaPosRef.current = null;
    ultimaConsultaRadarRaioPosRef.current = null;
    setKmSessaoLivre(0);
    setInicioSessaoLivreMs(Date.now());
    setDestino(null);
    setParagemIntermedia(null);
    setRotas([]);
    setEmNavegacao(false);
    setModoTrilhoGpxAtivo(false);
    setModoConducaoLivre(true);
    setModoMinimalistaPreto(false);
    setSeguirMotoNoMapa(true);
    setSoMapaExpandido(false);
    setEcraAtivo('mapa_rota');
    falarTexto('Modo condução livre ativado. Radares, pontos negros e limites de velocidade ativos.');
  };

  const finalizarEGuardarTelemetria = (
    mostrarResumo = true,
    encerrarDepois = false
  ): ViagemGravada | null => {
    const nomePasseio =
      destino?.nome ||
      (modoConducaoLivre
        ? `Passeio Livre (${infoViaLivre?.nomeVia || new Date().toLocaleDateString('pt-PT')})`
        : 'Passeio MotoAtlas');
    const viagem = resumirTelemetria(
      nomePasseio,
      pontosGravacaoRef.current,
      inicioGravacaoTsRef.current
    );
    if (viagem && viagem.distanciaKm > 1) {
      setViagensGravadas((prev) => [viagem, ...prev].slice(0, 20));
      const viaResumo = rotaSelecionada?.resumo || infoViaLivre?.nomeVia;
      const novoPerfil = registarViagemNosHabitos(viagem, viaResumo);
      setPerfilHabitos(novoPerfil);

      const cfgAtual = obterConfiguracaoDriveSolo();
      const vaiSincronizar = cfgAtual.autoSyncEnabled && Boolean(cfgAtual.clientId);

      if (mostrarResumo) {
        setNomeFavoritoChegada(destino?.nome || '');
        setEditandoFavoritoChegada(false);
        setResumoPosViagem({
          viagem,
          encerrarDepois,
          destinoViagem: destino,
          driveSyncStatus: vaiSincronizar ? 'a_enviar' : 'desativado',
        });
      }

      if (vaiSincronizar) {
        exportarViagemAutomaticoParaDrive(viagem).then((resSync) => {
          setDriveConfig(obterConfiguracaoDriveSolo());
          setResumoPosViagem((prev) =>
            prev && prev.viagem.id === viagem.id
              ? {
                  ...prev,
                  driveSyncStatus: resSync.status,
                  driveFileName: resSync.fileName,
                }
              : prev
          );
        });
      }
    }
    pontosGravacaoRef.current = [];
    return viagem && viagem.distanciaKm > 1 ? viagem : null;
  };

  const [ultimoRadarMarcadoId, setUltimoRadarMarcadoId] = useState<string | null>(null);

  const handleMarcarRadarPessoal = () => {
    if (!posicaoGpsAtual) return;
    const novoId = `pessoal-${Date.now()}`;
    const novoRadar: RadarSINCRO = {
      id: novoId,
      via: 'Alerta Marcado',
      local: `Ponto Guardado (${posicaoGpsAtual.lat.toFixed(4)}, ${posicaoGpsAtual.lng.toFixed(4)})`,
      tipo: 'pessoal',
      limiteKmh: limiteVia,
      lat: posicaoGpsAtual.lat,
      lng: posicaoGpsAtual.lng,
      raioAlertaMetros: 550,
    };
    setRadaresPessoais((prev) => [novoRadar, ...prev]);
    setUltimoRadarMarcadoId(novoId);
    falarTexto(`Radar ou ponto de atenção gravado nesta posição com limite ${limiteVia}.`);
  };

  const handleRemoverRadarPessoal = useCallback((idRemover: string) => {
    setRadaresPessoais((prev) => prev.filter((r) => r.id !== idRemover));
    setUltimoRadarMarcadoId((prevId) => (prevId === idRemover ? null : prevId));
    setRadarProximo((prevProx) =>
      prevProx && prevProx.radar.id === idRemover ? null : prevProx
    );
    falarTexto('Ponto de atenção removido.');
  }, [falarTexto]);

  const handleDesfazerUltimoRadarPessoal = () => {
    if (ultimoRadarMarcadoId) {
      handleRemoverRadarPessoal(ultimoRadarMarcadoId);
      return;
    }
    if (radaresPessoais.length > 0) {
      handleRemoverRadarPessoal(radaresPessoais[0].id);
    }
  };

  const concluirEncerramentoApp = async () => {
    try {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (wakeLockRef.current) {
        await wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
    } finally {
      setWakeLockAtivo(false);
      setEcraInteiro(false);
      setEmNavegacao(false);
      setModoConducaoLivre(false);
      setModoMinimalistaPreto(false);
      setDestino(null);
      setParagemIntermedia(null);
      setRotas([]);
      setDecisaoIA(null);
      setVelocidadeAtualKmh(0);
      setPontoNegroProximo(null);
      setRadarProximo(null);
      setResumoPosViagem(null);
      setAppEncerrada(true);
    }
  };

  const handleEncerrarApp = async () => {
    if (emNavegacao || modoConducaoLivre) {
      const viagem = finalizarEGuardarTelemetria(true, true);
      if (viagem) {
        setEmNavegacao(false);
        setModoConducaoLivre(false);
        setModoMinimalistaPreto(false);
        return;
      }
    }
    await concluirEncerramentoApp();
  };

  const ciclarOrientacaoFixa = () => {
    setOrientacaoFixa((prev) => {
      if (prev === 'auto') return 'landscape';
      if (prev === 'landscape') return 'portrait';
      return 'auto';
    });
  };

  const [estadoBackupMsg, setEstadoBackupMsg] = useState<string>('');
  const inputRestauroBackupRef = useRef<HTMLInputElement | null>(null);

  const handleExportarCopiaSeguranca = () => {
    try {
      const dadosLocalStorage: Record<string, string> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const chave = localStorage.key(i);
        if (chave) {
          const valor = localStorage.getItem(chave);
          if (valor !== null) {
            dadosLocalStorage[chave] = valor;
          }
        }
      }

      const pacoteBackup = {
        app: 'MotoAtlas Solo',
        versao: '2.5.1',
        exportadoEm: new Date().toISOString(),
        totalChaves: Object.keys(dadosLocalStorage).length,
        dados: dadosLocalStorage,
      };

      const conteudoJson = JSON.stringify(pacoteBackup, null, 2);
      const blob = new Blob([conteudoJson], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const dataStr = new Date().toISOString().slice(0, 10);
      const nomeFicheiro = `motoatlas-solo-backup-${dataStr}.json`;

      const link = document.createElement('a');
      link.href = url;
      link.download = nomeFicheiro;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);

      setEstadoBackupMsg(
        `Cópia de segurança gerada (${Object.keys(dadosLocalStorage).length} registos guardados).`
      );
    } catch {
      setEstadoBackupMsg('Não foi possível exportar a cópia de segurança neste navegador.');
    }
  };

  const handleImportarCopiaSeguranca = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const mapaDados =
          parsed && typeof parsed.dados === 'object' && parsed.dados !== null
            ? parsed.dados
            : parsed && typeof parsed === 'object'
            ? parsed
            : null;

        if (!mapaDados || Object.keys(mapaDados).length === 0) {
          setEstadoBackupMsg('Ficheiro inválido ou vazio. Seleciona um backup .json da MotoAtlas Solo.');
          return;
        }

        const chavesValidadas = Object.entries(mapaDados).filter(
          ([k, v]) => typeof k === 'string' && typeof v === 'string'
        );

        if (chavesValidadas.length === 0) {
          setEstadoBackupMsg('O ficheiro não contém dados compatíveis com a MotoAtlas Solo.');
          return;
        }

        localStorage.clear();
        for (const [k, v] of chavesValidadas) {
          localStorage.setItem(k, v as string);
        }

        setEstadoBackupMsg(
          `Restauro concluído (${chavesValidadas.length} registos aplicados). A reiniciar a aplicação...`
        );
        window.setTimeout(() => {
          window.location.reload();
        }, 900);
      } catch {
        setEstadoBackupMsg('Erro ao ler o ficheiro JSON de cópia de segurança.');
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleReiniciarAplicacaoTotal = async () => {
    try {
      // Limpar todas as chaves do localStorage e sessionStorage
      localStorage.clear();
      sessionStorage.clear();
      document.documentElement.removeAttribute('data-forced-orientation');

      // Limpar caches do Service Worker (mantendo os ficheiros PMTiles offline se existirem em IndexedDB, ou limpando caches HTTP)
      if ('caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map((name) => caches.delete(name)));
      }
    } catch {
      // Ignorar erros de storage bloqueado
    } finally {
      window.location.reload();
    }
  };

  const alternarModoMotaLandscape = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setEcraInteiro(true);
        const orientation = (screen as any).orientation;
        if (orientation && orientation.lock) {
          await orientation.lock('landscape').catch(() => {});
        }
      } else {
        await document.exitFullscreen();
        setEcraInteiro(false);
      }
    } catch {
      setEcraInteiro(Boolean(document.fullscreenElement));
    }
  };

  const atualizarGPS = (silencioso = false) => {
    setSeguirMotoNoMapa(true);
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const novoPonto = {
          nome: 'Posição GPS Atual',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setPosicaoGpsAtual({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setPrecisaoGpsMetros(Math.round(pos.coords.accuracy || 0));
        if (!emNavegacao) {
          setOrigemRota(novoPonto);
        }
      },
      () => {
        if (!silencioso) {
          alert('Não foi possível obter o sinal GPS. Verifica as permissões do navegador.');
        }
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  useEffect(() => {
    atualizarGPS(true);
    inicializarProtocoloPMTiles(maplibregl).then((lista) => {
      if (lista.length > 0) {
        setRegioesOffline(lista);
        setOfflineMapVersion((v) => v + 1);
      }
    });
  }, []);

  const handleImportarPMTiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setProgressoDownloadPMTiles({ percentagem: null, texto: 'A preparar mapa regional offline...' });
      const lista = await registarArquivoPMTilesRegiao(file, maplibregl, {
        onProgresso: (msg) => setProgressoDownloadPMTiles({ percentagem: 100, texto: msg }),
      });
      setRegioesOffline(lista);
      setOfflineMapVersion((v) => v + 1);
    } catch {
      alert(
        'Não foi possível ler o ficheiro .pmtiles. Confirma que é um arquivo vetorial PMTiles válido (ex.: portugal.pmtiles ou andaluzia.pmtiles).'
      );
    } finally {
      setProgressoDownloadPMTiles(null);
      e.target.value = '';
    }
  };

  const handleIniciarDownloadRegiaoPMTiles = async (
    url: string,
    regiaoId?: string,
    nomeRegiao?: string
  ) => {
    if (!url.trim()) {
      alert('Cola primeiro o link HTTPS direto do ficheiro .pmtiles da região.');
      return;
    }
    const controller = new AbortController();
    abortDownloadPMTilesRef.current = controller;
    try {
      setProgressoDownloadPMTiles({ percentagem: 0, texto: 'A iniciar transferência...' });
      const lista = await descarregarRegiaoPMTilesPorUrl(url, maplibregl, {
        regiaoId,
        nomeRegiao,
        signal: controller.signal,
        onProgresso: (percentagem, texto) =>
          setProgressoDownloadPMTiles({ percentagem, texto }),
      });
      setRegioesOffline(lista);
      setOfflineMapVersion((v) => v + 1);
      setUrlDownloadDiretoPMTiles('');
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        alert(
          err?.message ||
            'Não foi possível descarregar o ficheiro .pmtiles. Verifica o link HTTPS e a ligação Wi-Fi.'
        );
      }
    } finally {
      abortDownloadPMTilesRef.current = null;
      setProgressoDownloadPMTiles(null);
    }
  };

  const handleImportarFicheiroGPX = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    importarFicheiroTrilho(file)
      .then((parsed) => {
        if (!parsed) {
          alert('Ficheiro GPX / KMZ / KML inválido ou sem coordenadas de trilho.');
          return;
        }
        setRotasGpxSalvas((prev) => [parsed, ...prev]);
      })
      .catch(() => {
        alert('Não foi possível ler o ficheiro GPX / KMZ / KML.');
      });
    e.target.value = '';
  };

  const abrirRotaGPX = (gpx: RotaGPXSalva) => {
    const rotaCompleta = converterGPXParaRotaCompleta(gpx, todosRadaresAtivos);
    const inicio = gpx.coordenadas[0];
    const fim = gpx.coordenadas[gpx.coordenadas.length - 1];

    pontosGravacaoRef.current = [];
    inicioGravacaoTsRef.current = Date.now();
    setModoTrilhoGpxAtivo(true);
    setParagemIntermedia(null);
    setOrigemRota({ nome: `Início: ${gpx.nome}`, lat: inicio[0], lng: inicio[1] });
    setDestino({ nome: gpx.nome, lat: fim[0], lng: fim[1] });
    setRotas([rotaCompleta]);
    setRotaManualId(rotaCompleta.id);
    setIndicePassoAtivo(0);
    setDistanciaAteManobraMetros(null);
    setModoMinimalistaPreto(false);
    setSeguirMotoNoMapa(true);
    setEmNavegacao(true);
    setSoMapaExpandido(false);
    setEcraAtivo('mapa_rota');
    falarTexto(`Trilho GPX ${gpx.nome} carregado, com ${gpx.distanciaKm} quilómetros.`);
  };

  const handleAbrirParagensRota = async (categoria: 'combustivel' | 'cafe') => {
    if (!rotaSelecionada) return;
    setModalParagensAberto(categoria);
    setAProcurarParagens(true);
    setParagensEncontradas([]);
    const lista = await procurarParagensNaRota(rotaSelecionada.coordenadas, categoria);
    setParagensEncontradas(lista);
    setAProcurarParagens(false);
  };

  const handleAdicionarParagemAoTrajeto = (paragem: ParagemRota) => {
    setParagemIntermedia(paragem);
    setModalParagensAberto(null);
    setModoTrilhoGpxAtivo(false);
    falarTexto(`Paragem adicionada: ${paragem.nome}. A recalcular rota.`);
  };

  const handleExecutarPesquisa = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!queryPesquisa.trim()) return;
    setAPesquisar(true);
    const res = await pesquisarLocal(queryPesquisa, {
      googleApiKey: geminiKey,
      posicaoAtual: posicaoGpsAtual,
    });
    setSugestoesPesquisa(res);
    setAPesquisar(false);
  };

  useEffect(() => {
    if (ecraAtivo !== 'pesquisa_ab') return;
    const termo = queryPesquisa.trim();
    if (termo.length < 3) return;
    let cancelado = false;
    const timer = setTimeout(async () => {
      setAPesquisar(true);
      const res = await pesquisarLocal(termo, {
        googleApiKey: geminiKey,
        posicaoAtual: posicaoGpsAtual,
      });
      if (!cancelado) {
        setSugestoesPesquisa(res);
        setAPesquisar(false);
      }
    }, 400);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [queryPesquisa, ecraAtivo, geminiKey, posicaoGpsAtual]);

  const handleAdicionarLocalPredefinido = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoLocalQuery.trim()) return;
    setAdicionandoLocal(true);
    const res = await pesquisarLocal(novoLocalQuery, {
      googleApiKey: geminiKey,
      posicaoAtual: posicaoGpsAtual,
    });
    setAdicionandoLocal(false);
    if (res.length > 0) {
      setLocaisSalvos((prev) => [res[0], ...prev]);
      setNovoLocalQuery('');
    } else {
      alert('Local ou ponto de interesse não encontrado. Tenta incluir a localidade (ex: Sintra, Córdoba).');
    }
  };

  const iniciarTrajetoParaDestino = (dest: LocalPonto) => {
    void ativarBussolaDispositivo();
    setModoTrilhoGpxAtivo(false);
    setParagemIntermedia(null);
    if (posicaoGpsAtual) {
      setOrigemRota({
        nome: 'Posição GPS Atual',
        lat: posicaoGpsAtual.lat,
        lng: posicaoGpsAtual.lng,
      });
    }
    setIndicePassoAtivo(0);
    setDistanciaAteManobraMetros(null);
    setModoMinimalistaPreto(false);
    setEmNavegacao(false);
    setSeguirMotoNoMapa(false);
    setModalSalvarAtalhoDestino(false);
    setDestino(dest);
    setMarcarNoMapaAtivo(false);
    setSoMapaExpandido(false);
    setEcraAtivo('mapa_rota');
  };

  useEffect(() => {
    if (!origemRota || !destino || modoTrilhoGpxAtivo) return;

    let cancelado = false;
    setCarregandoRotas(true);
    setCarregandoIA(iaAtiva);
    setRotaManualId(null);
    setModoAtivo(iaAtiva ? 'ia' : 'rapida');

    calcularRotasAlternativas(
      origemRota,
      destino,
      paragemIntermedia,
      todosRadaresAtivos,
      tomtomKey,
      perfilCondutor
    )
      .then(async (rotasCalculadas) => {
        if (cancelado) return;
        setRotas(rotasCalculadas);
        setCarregandoRotas(false);

        if (rotasCalculadas.length > 0 && iaAtiva) {
          const habitosCtx = obterContextoHabitosParaDestino(destino.nome, new Date());
          const decisao = await avaliarRotasComIA(geminiKey, rotasCalculadas, {
            veiculo: 'mota',
            perfilCondutor,
            toleranciaDesvioMinutos: toleranciaDesvioMin,
            contextoHabitosPrompt: habitosCtx.resumoPrompt,
            viasPreferidasHabito: habitosCtx.viasPreferidas,
          });
          if (!cancelado) {
            if (habitosCtx.alertaPreventivo) {
              decisao.alertas_ativos = [
                habitosCtx.alertaPreventivo,
                ...(decisao.alertas_ativos || []),
              ];
            }
            setDecisaoIA(decisao);
          }
        } else if (!iaAtiva) {
          setDecisaoIA(null);
        }
      })
      .finally(() => {
        if (!cancelado) {
          setCarregandoRotas(false);
          setCarregandoIA(false);
        }
      });

    return () => {
      cancelado = true;
    };
  }, [
    origemRota,
    destino,
    paragemIntermedia,
    geminiKey,
    tomtomKey,
    toleranciaDesvioMin,
    iaAtiva,
    perfilCondutor,
    modoTrilhoGpxAtivo,
  ]);

  // Gestos de deslize horizontal (Swipe para luvas entre Cockpit e Ecrã Preto)
  // Ignora totalmente qualquer toque iniciado no mapa (1 ou 2 dedos) para nunca interferir
  // com o movimento panorâmico ou pinch-zoom do mapa!
  const handleTouchStart = (e: React.TouchEvent) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest?.('.maplibregl-map, main')) {
      touchStartXRef.current = null;
      touchStartYRef.current = null;
      touchMultiFingerRef.current = true;
      return;
    }
    if (e.touches.length !== 1) {
      touchStartXRef.current = null;
      touchStartYRef.current = null;
      touchMultiFingerRef.current = true;
      return;
    }
    touchMultiFingerRef.current = false;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length > 1) {
      touchMultiFingerRef.current = true;
      touchStartXRef.current = null;
      touchStartYRef.current = null;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (
      touchMultiFingerRef.current ||
      touchStartXRef.current === null ||
      touchStartYRef.current === null ||
      (!emNavegacao && !modoConducaoLivre)
    ) {
      if (e.touches.length === 0) {
        touchMultiFingerRef.current = false;
        touchStartXRef.current = null;
        touchStartYRef.current = null;
      }
      return;
    }

    const diffX = e.changedTouches[0].clientX - touchStartXRef.current;
    const diffY = e.changedTouches[0].clientY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;

    // Exige deslize claramente horizontal (>130px e quase 2x maior que o movimento vertical)
    if (Math.abs(diffX) < 130 || Math.abs(diffX) < Math.abs(diffY) * 1.8) return;
    if (diffX < -130) {
      // Deslizar para a esquerda no painel Cockpit -> Modo Minimalista Preto OLED
      setModoMinimalistaPreto(true);
    } else if (diffX > 130) {
      // Deslizar para a direita -> Volta ao Cockpit + Mapa
      setModoMinimalistaPreto(false);
      setSoMapaExpandido(false);
    }
  };

  // Radar e Ponto Negro mais próximos na área (mesmo antes de entrar no raio crítico de 600m)
  const alertaAreaMaisProximo = useMemo(() => {
    if (!posicaoGpsAtual) return null;
    let melhor: { tipo: 'radar' | 'ansr'; titulo: string; sub: string; distM: number; limite?: number } | null = null;

    if (alertasRadaresAtivos) {
      for (const r of todosRadaresAtivos) {
        const d = calcularDistanciaMetros(posicaoGpsAtual.lat, posicaoGpsAtual.lng, r.lat, r.lng);
        if (d <= 5000 && (!melhor || d < melhor.distM)) {
          melhor = { tipo: 'radar', titulo: `Radar ${r.via}`, sub: r.local, distM: d, limite: r.limiteKmh };
        }
      }
    }
    if (alertasPontosNegrosAtivos) {
      for (const pn of PONTOS_NEGROS_ANSR) {
        const d = calcularDistanciaMetros(posicaoGpsAtual.lat, posicaoGpsAtual.lng, pn.lat, pn.lng);
        if (d <= 5000 && (!melhor || d < melhor.distM)) {
          melhor = { tipo: 'ansr', titulo: `Ponto Negro ${pn.via}`, sub: pn.zona, distM: d };
        }
      }
    }
    return melhor;
  }, [posicaoGpsAtual, alertasRadaresAtivos, alertasPontosNegrosAtivos, todosRadaresAtivos]);

  const assinaturaAlertaAtivo = useMemo(() => {
    const parts: string[] = [];
    if (incidenteProximo) parts.push(`inc_${incidenteProximo.incidente.id}`);
    if (radarProximo) parts.push(`rad_${radarProximo.radar.id}`);
    if (pontoNegroProximo) parts.push(`pn_${pontoNegroProximo.ponto.id}`);
    return parts.join('|');
  }, [incidenteProximo, radarProximo, pontoNegroProximo]);

  useEffect(() => {
    if (!assinaturaAlertaAtivo) {
      setAlertaEcraPretoExpandido(false);
      setAlertaCockpitExpandido(false);
      return;
    }
    // Quando surge um novo aviso durante a condução, destaca durante 6 segundos e depois recolhe automaticamente
    setAlertaCockpitExpandido(true);
    const timer = setTimeout(() => {
      setAlertaCockpitExpandido(false);
    }, 6000);
    return () => clearTimeout(timer);
  }, [assinaturaAlertaAtivo]);

  const paletaEcraPreto = useMemo(() => {
    switch (corEcraPreto) {
      case 'verde_neon':
        return { hex: '#4ade80', textCls: 'text-[#4ade80]', borderCls: 'border-[#4ade80]' };
      case 'azul_neon':
        return { hex: '#38bdf8', textCls: 'text-[#38bdf8]', borderCls: 'border-[#38bdf8]' };
      case 'branco':
        return { hex: '#ffffff', textCls: 'text-white', borderCls: 'border-white' };
      case 'laranja_neon':
        return { hex: '#fb923c', textCls: 'text-[#fb923c]', borderCls: 'border-[#fb923c]' };
      case 'amarelo_neon':
      default:
        return { hex: '#fde047', textCls: 'text-[#fde047]', borderCls: 'border-[#fde047]' };
    }
  }, [corEcraPreto]);

  // ============================================================================
  // SPLASH SCREEN PERSONALIZÁVEL POR MARCA DE MOTA
  // ============================================================================
  if (mostrarSplash) {
    return (
      <div
        onClick={() => setMostrarSplash(false)}
        className="fixed inset-0 z-[9999] bg-slate-950 flex flex-col items-center justify-center p-6 select-none cursor-pointer"
      >
        <div className="relative flex flex-col items-center gap-4">
          <MotoBrandLogo marcaId={marcaMotaId} size="lg" />
          <div className="text-center space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              MotoAtlas{' '}
              <span style={{ color: marcaAtivaObj.corPrimaria }}>
                {marcaMotaId === 'motoatlas' ? 'Premium' : marcaAtivaObj.nome}
              </span>
            </h1>
            <p
              className="text-xs sm:text-sm font-bold tracking-wide uppercase"
              style={{ color: marcaAtivaObj.corSecundaria }}
            >
              {marcaAtivaObj.lema}
            </p>
          </div>
          <div className="w-44 h-1.5 bg-slate-800 rounded-full overflow-hidden mt-2">
            <div
              className="h-full w-full animate-pulse"
              style={{
                background: `linear-gradient(90deg, ${marcaAtivaObj.corPrimaria}, ${marcaAtivaObj.corSecundaria})`,
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // ECRÃ DE STAND-BY
  // ============================================================================
  // ============================================================================
  // MODAL DE RESUMO PÓS-VIAGEM (DISTÂNCIA, TEMPO, VELOCIDADE, ALTITUDE & GPX)
  // ============================================================================
  if (resumoPosViagem) {
    const { viagem, encerrarDepois, destinoViagem, driveSyncStatus, driveFileName } = resumoPosViagem;
    const horas = Math.floor(viagem.duracaoMin / 60);
    const mins = viagem.duracaoMin % 60;
    const duracaoFormatada = horas > 0 ? `${horas}h ${mins}m` : `${mins} min`;
    const destinoJaFavorito = destinoViagem
      ? locaisSalvos.some(
          (l) =>
            Math.abs(l.lat - destinoViagem.lat) < 0.0008 &&
            Math.abs(l.lng - destinoViagem.lng) < 0.0008
        )
      : false;

    const fecharResumo = async () => {
      setResumoPosViagem(null);
      setEditandoFavoritoChegada(false);
      if (encerrarDepois) {
        await concluirEncerramentoApp();
      }
    };

    const exportarELimparResumo = async () => {
      descarregarFicheiroGPX(viagem);
      setViagensGravadas((prev) => prev.filter((item) => item.id !== viagem.id));
      await fecharResumo();
    };

    return (
      <div className="fixed inset-0 z-[6000] bg-slate-950/95 backdrop-blur-md text-white p-3 sm:p-5 landscape:p-2.5 flex items-center justify-center overflow-y-auto select-none">
        <div className="w-full max-w-lg landscape:max-w-3xl bg-slate-900 border-2 border-emerald-400/70 rounded-3xl landscape:rounded-2xl p-4 sm:p-6 landscape:p-3 shadow-2xl space-y-4 landscape:space-y-2">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <MotoBrandLogo marcaId={marcaMotaId} size="sm" />
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-emerald-400">
                  Resumo Pós-Viagem Concluída
                </div>
                <h2 className="text-sm sm:text-lg landscape:text-sm font-black text-white truncate">
                  {viagem.nome}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={fecharResumo}
              className="w-9 h-9 landscape:w-8 landscape:h-8 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center text-slate-300 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 landscape:grid-cols-4 gap-2.5 landscape:gap-2">
            <div className="bg-slate-950 border border-slate-800 rounded-2xl landscape:rounded-xl p-3 landscape:p-2 text-center">
              <div className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Distância
              </div>
              <div className="text-2xl sm:text-3xl landscape:text-xl font-black text-emerald-400 mt-0.5">
                {viagem.distanciaKm} <span className="text-xs font-bold text-slate-400">km</span>
              </div>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl landscape:rounded-xl p-3 landscape:p-2 text-center">
              <div className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Duração
              </div>
              <div className="text-2xl sm:text-3xl landscape:text-xl font-black text-sky-400 mt-0.5">
                {duracaoFormatada}
              </div>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl landscape:rounded-xl p-3 landscape:p-2 text-center">
              <div className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Média / Máx
              </div>
              <div className="text-lg sm:text-2xl landscape:text-lg font-black text-white mt-0.5">
                {viagem.velocidadeMediaKmh} <span className="text-[11px] text-slate-400">km/h</span>
                <span className="text-slate-600 mx-1">/</span>
                <span className="text-amber-400">{viagem.velocidadeMaxKmh}</span>
              </div>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl landscape:rounded-xl p-3 landscape:p-2 text-center">
              <div className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Altitude Máx
              </div>
              <div className="text-xl sm:text-2xl landscape:text-lg font-black text-purple-300 mt-0.5">
                {viagem.altitudeMaxM !== null ? `${viagem.altitudeMaxM} m` : '--'}
              </div>
            </div>
          </div>

          <div className={`grid grid-cols-1 ${destinoViagem ? 'landscape:grid-cols-2' : ''} gap-2`}>
            <div className="bg-slate-950/70 border border-slate-800 rounded-2xl landscape:rounded-xl px-3 py-2 landscape:py-1.5 flex items-center justify-between gap-2 text-xs landscape:text-[11px] text-slate-300">
              <span>
                GPS: <strong className="text-white">{viagem.pontos.length}</strong>
                {((viagem.inclinacaoMaxEsqGraus || 0) > 0 || (viagem.inclinacaoMaxDirGraus || 0) > 0) && (
                  <span className="ml-2 text-amber-300 font-extrabold">
                    • Incl. {viagem.inclinacaoMaxEsqGraus || 0}°E/{viagem.inclinacaoMaxDirGraus || 0}°D
                  </span>
                )}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {driveSyncStatus === 'a_enviar' && (
                  <span className="text-sky-300 font-bold flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    <span>Drive...</span>
                  </span>
                )}
                {driveSyncStatus === 'enviado' && (
                  <span
                    title={driveFileName ? `Guardado em ${driveConfig.folderName}/${driveFileName}` : 'Sincronizado com Google Drive'}
                    className="text-sky-300 font-bold flex items-center gap-1"
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    <span>Drive ✓</span>
                  </span>
                )}
                {driveSyncStatus === 'pendente' && (
                  <span
                    title="Sem rede: ficará na fila e será enviado ao Google Drive assim que houver internet"
                    className="text-amber-300 font-bold flex items-center gap-1"
                  >
                    <CloudOff className="w-3.5 h-3.5" />
                    <span>Fila Drive</span>
                  </span>
                )}
                <span className="text-emerald-400 font-bold">✓ Diário</span>
              </div>
            </div>

            {destinoViagem && (
              <div className="bg-amber-950/35 border border-amber-500/45 rounded-2xl landscape:rounded-xl px-3 py-2 landscape:py-1.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[9px] font-black uppercase tracking-wider text-amber-300">
                      Destino Alcançado
                    </div>
                    <div className="text-xs landscape:text-[11px] font-bold text-white truncate">{destinoViagem.nome}</div>
                  </div>
                  {destinoJaFavorito ? (
                    <button
                      type="button"
                      onClick={() =>
                        setLocaisSalvos((prev) =>
                          prev.filter(
                            (l) =>
                              !(
                                Math.abs(l.lat - destinoViagem.lat) < 0.0008 &&
                                Math.abs(l.lng - destinoViagem.lng) < 0.0008
                              )
                          )
                        )
                      }
                      className="h-8 px-2.5 rounded-xl bg-amber-500/25 border border-amber-400 text-amber-300 font-extrabold text-[11px] flex items-center gap-1 shrink-0"
                    >
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <span>Favorito</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setNomeFavoritoChegada(destinoViagem.nome);
                        setEditandoFavoritoChegada((v) => !v);
                      }}
                      className="h-8 px-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] flex items-center gap-1 shrink-0 shadow"
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>Guardar Favorito</span>
                    </button>
                  )}
                </div>

                {editandoFavoritoChegada && !destinoJaFavorito && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const nomeFinal = nomeFavoritoChegada.trim() || destinoViagem.nome;
                      setLocaisSalvos((prev) => [
                        {
                          ...destinoViagem,
                          nome: nomeFinal,
                          subtitulo:
                            destinoViagem.subtitulo ||
                            `${destinoViagem.lat.toFixed(4)}, ${destinoViagem.lng.toFixed(4)}`,
                        },
                        ...prev,
                      ]);
                      setEditandoFavoritoChegada(false);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={nomeFavoritoChegada}
                      onChange={(e) => setNomeFavoritoChegada(e.target.value)}
                      placeholder="Nome do favorito (ex: Casa, Hotel...)"
                      className="flex-1 min-w-0 !min-h-[32px] !py-1 !px-2 !text-xs rounded-lg"
                    />
                    <button
                      type="submit"
                      className="h-8 px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] shrink-0"
                    >
                      OK
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 landscape:gap-2">
            <button
              type="button"
              onClick={exportarELimparResumo}
              className="h-11 landscape:h-9 px-3 rounded-2xl landscape:rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm landscape:text-xs flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition-transform"
            >
              <Download className="w-4 h-4 landscape:w-3.5 landscape:h-3.5" />
              <span>Exportar .GPX</span>
            </button>

            <button
              type="button"
              onClick={fecharResumo}
              className="h-11 landscape:h-9 px-3 rounded-2xl landscape:rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-extrabold text-xs sm:text-sm landscape:text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
            >
              <span>{encerrarDepois ? 'Concluir & Encerrar' : 'Continuar'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (appEncerrada) {
    return (
      <div className="min-h-screen w-screen bg-slate-950 text-white p-6 flex flex-col items-center justify-center text-center gap-5 select-none">
        <div className="opacity-75 grayscale">
          <MotoBrandLogo marcaId={marcaMotaId} size="lg" />
        </div>
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-white">MotoAtlas Premium Encerrado</h1>
          <p className="text-sm text-slate-400">
            GPS, radares, alertas ANSR e intercomunicador desligados para poupar bateria.
          </p>
        </div>
        <button
          onClick={() => {
            setAppEncerrada(false);
            setEcraAtivo('home');
          }}
          className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-base px-8 py-4 rounded-2xl shadow-xl min-h-[56px] active:scale-95 transition-transform"
        >
          Ligar MotoAtlas Novamente
        </button>
      </div>
    );
  }

  // ============================================================================
  // ECRÃ 1: PAINEL PRINCIPAL MOTOATLAS PREMIUM
  // ============================================================================
  if (ecraAtivo === 'home') {
    const alertaCorrente = kmDesdeLubrificacao >= 600;
    const alertaReserva = autonomiaRestanteKm <= 45;

    return (
      <div className="min-h-screen w-full bg-slate-950 text-white p-3 sm:p-4 landscape:py-2 landscape:px-3 pb-10 landscape:pb-3 flex flex-col gap-3 landscape:gap-2">
        <header className="flex flex-wrap items-center justify-between gap-2 pb-2.5 landscape:pb-1.5 border-b border-slate-800/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <MotoBrandLogo marcaId={marcaMotaId} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-base sm:text-xl landscape:text-base font-extrabold tracking-tight text-white truncate">
                  MotoAtlas{' '}
                  <span style={{ color: marcaAtivaObj.corPrimaria }}>
                    {marcaMotaId === 'motoatlas' ? 'Premium' : marcaAtivaObj.nome}
                  </span>
                </h1>
                <span className="text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-full shrink-0">
                  ● GPS {precisaoGpsMetros ? `±${precisaoGpsMetros}m` : 'Ativo'}
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block landscape:hidden">
                Curvy Roads • Radares PT/ES • Heading-Up • Telemetria GPX • Offline SW
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={ciclarOrientacaoFixa}
              className={`h-10 landscape:h-9 px-2.5 sm:px-3.5 rounded-xl border font-extrabold text-xs flex items-center gap-1.5 transition-colors ${
                orientacaoFixa === 'auto'
                  ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/60 text-amber-300'
                  : 'bg-sky-500/20 hover:bg-sky-500/30 border-sky-400 text-sky-300'
              }`}
              title="Fixar rotação do ecrã (Auto → Horizontal → Vertical) e memorizar preferência"
            >
              {orientacaoFixa === 'auto' ? (
                <Unlock className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              <Smartphone
                className={`w-3.5 h-3.5 transition-transform ${
                  orientacaoFixa === 'landscape' ? 'rotate-90' : ''
                }`}
              />
              <span>
                {orientacaoFixa === 'auto'
                  ? 'Auto'
                  : orientacaoFixa === 'landscape'
                  ? 'Horiz.'
                  : 'Vert.'}
              </span>
            </button>

            <button
              onClick={() => setEcraAtivo('definicoes')}
              className="h-10 landscape:h-9 px-2.5 sm:px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-bold text-xs sm:text-sm flex items-center gap-1.5"
              title="Configuração da Mota e Mapas Offline"
            >
              <Settings className="w-4 h-4 text-amber-400" />
              <span className="hidden sm:inline">Config & Mota</span>
            </button>

            <button
              onClick={handleEncerrarApp}
              className="h-10 landscape:h-9 px-3 sm:px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs sm:text-sm flex items-center gap-1 shadow-lg active:scale-95 transition-transform"
            >
              <Power className="w-4 h-4" />
              <span>Encerrar</span>
            </button>
          </div>
        </header>

        {/* Layout Inteligente: 1 Coluna em Vertical (Portrait) e 2 Colunas Equilibradas em Horizontal (Landscape) */}
        <main className="grid grid-cols-1 landscape:grid-cols-12 md:grid-cols-12 gap-3 landscape:gap-2.5 items-start">
          {/* COLUNA ESQUERDA (Navegação Principal, Atalhos Rápidos e Telemetria da Mota) */}
          <div className="landscape:col-span-7 md:col-span-7 space-y-3 landscape:space-y-2">
            {/* Barra Principal Estilo Navegador Automóvel: Pesquisa "Para onde vamos?" + Botão Compacto "Ride Free" */}
            <section className="bg-slate-900/95 border border-slate-800 rounded-3xl p-3 sm:p-3.5 landscape:p-2.5 shadow-2xl space-y-2.5 landscape:space-y-2">
              <div className="flex items-stretch gap-2">
                {/* Caixa de Pesquisa Limpa estilo Waze */}
                <button
                  type="button"
                  onClick={() => {
                    setModoConducaoLivre(false);
                    setSugestoesPesquisa([]);
                    setQueryPesquisa('');
                    setEcraAtivo('pesquisa_ab');
                  }}
                  className="flex-1 min-w-0 h-14 landscape:h-12 px-3.5 landscape:px-3 rounded-2xl bg-slate-800/95 hover:bg-slate-800 border border-slate-700 hover:border-sky-400/70 flex items-center gap-3 landscape:gap-2.5 text-left shadow-inner transition-all active:scale-[0.99]"
                >
                  <div className="w-9 h-9 landscape:w-8 landscape:h-8 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center shrink-0">
                    <Search className="w-4 h-4 text-sky-300" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm sm:text-base landscape:text-sm font-extrabold text-white truncate">
                      Para onde vamos?
                    </div>
                    <div className="text-[11px] landscape:text-[10px] font-medium text-slate-400 truncate">
                      Pesquisar destino, serra ou marcar no mapa
                    </div>
                  </div>
                </button>

                {/* Botão Compacto "Ride Free" com Ilustração de Mota */}
                <button
                  type="button"
                  onClick={iniciarConducaoLivre}
                  title="Condução Livre sem destino (Ride Free)"
                  className="h-14 landscape:h-12 px-3.5 sm:px-4 landscape:px-3 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-black flex items-center gap-2.5 landscape:gap-2 shadow-lg border border-amber-300/70 shrink-0 active:scale-95 transition-transform"
                >
                  <svg
                    viewBox="0 0 64 40"
                    className="w-8 h-6 landscape:w-7 landscape:h-5 shrink-0 text-slate-950"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="13" cy="29" r="7.5" />
                    <circle cx="51" cy="29" r="7.5" />
                    <path d="M13 29l11-12h13l6 12" />
                    <path d="M24 17l-4-6h-6" />
                    <path d="M37 17l5-8h6" />
                    <path d="M26 24h11" />
                  </svg>
                  <div className="text-left leading-none">
                    <div className="text-xs sm:text-sm landscape:text-xs font-black tracking-tight uppercase">
                      Ride Free
                    </div>
                    <div className="text-[9px] font-extrabold opacity-80 mt-0.5 hidden sm:block landscape:hidden">
                      Sem destino
                    </div>
                  </div>
                </button>
              </div>

              {/* Faixa Horizontal de Atalhos Rápidos (Casa, Trabalho, Favoritos) */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5">
                {locaisSalvos.map((local, idx) => {
                  const nomeLower = local.nome.toLowerCase();
                  const isCasa = nomeLower.includes('casa') || nomeLower.includes('parque') || nomeLower.includes('rinchoa');
                  const isTrabalho = nomeLower.includes('trabalho') || nomeLower.includes('carmo') || nomeLower.includes('comando');
                  return (
                    <div
                      key={idx}
                      className="flex items-center bg-slate-800/90 hover:bg-slate-800 border border-slate-700/90 rounded-2xl shrink-0 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => iniciarTrajetoParaDestino(local)}
                        className="px-3 py-2 landscape:py-1.5 flex items-center gap-2 text-left min-w-0 max-w-[185px]"
                      >
                        <div
                          className={`w-7 h-7 landscape:w-6 landscape:h-6 rounded-lg flex items-center justify-center shrink-0 ${
                            isCasa
                              ? 'bg-rose-500/20 text-rose-300'
                              : isTrabalho
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-sky-500/20 text-sky-300'
                          }`}
                        >
                          {isCasa ? (
                            <Home className="w-3.5 h-3.5" />
                          ) : isTrabalho ? (
                            <Briefcase className="w-3.5 h-3.5" />
                          ) : (
                            <MapPin className="w-3.5 h-3.5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-white truncate">
                            {local.nome}
                          </div>
                          {local.subtitulo && (
                            <div className="text-[10px] text-slate-400 truncate">
                              {local.subtitulo}
                            </div>
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLocaisSalvos((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remover atalho"
                        title="Remover atalho"
                        className="px-2 py-3 landscape:py-2 text-slate-500 hover:text-rose-400 border-l border-slate-700/70"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}

                {locaisSalvos.length === 0 && (
                  <span className="text-[11px] font-semibold text-slate-400 py-1.5">
                    Escolhe um destino e toca em ★ Guardar para o fixar aqui.
                  </span>
                )}
              </div>
            </section>

            {/* Painel Rápido de Autonomia e Manutenção da Mota (2 colunas lado a lado) */}
            <div className="space-y-2.5 landscape:space-y-2">
              <div className="grid grid-cols-2 gap-2.5 landscape:gap-2">
                <div
                  className={`rounded-2xl p-3 landscape:p-2.5 border flex items-center justify-between gap-2 ${
                    alertaReserva
                      ? 'bg-rose-950/70 border-rose-500'
                      : 'bg-slate-900/90 border-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase text-amber-400 flex items-center gap-1">
                      <Fuel className="w-3.5 h-3.5" />
                      <span>Autonomia</span>
                    </div>
                    <div className="text-base sm:text-lg landscape:text-base font-black text-white">
                      ~{autonomiaRestanteKm} km
                    </div>
                  </div>
                  <button
                    onClick={() => setKmDesdeAbastecimento(0)}
                    className="bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-300 font-extrabold text-[11px] px-2.5 py-2 landscape:py-1.5 rounded-xl shrink-0"
                  >
                    Atestar
                  </button>
                </div>

                <div
                  className={`rounded-2xl p-3 landscape:p-2.5 border flex items-center justify-between gap-2 ${
                    alertaCorrente
                      ? 'bg-amber-950/70 border-amber-500'
                      : 'bg-slate-900/90 border-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase text-sky-400 flex items-center gap-1">
                      <Wrench className="w-3.5 h-3.5" />
                      <span>Corrente</span>
                    </div>
                    <div className="text-base sm:text-lg landscape:text-base font-black text-white">
                      {Math.round(kmDesdeLubrificacao)} / 600 km
                    </div>
                  </div>
                  <button
                    onClick={() => setKmDesdeLubrificacao(0)}
                    className="bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/60 text-sky-300 font-extrabold text-[11px] px-2.5 py-2 landscape:py-1.5 rounded-xl shrink-0"
                  >
                    Lubrifiquei
                  </button>
                </div>
              </div>

              {/* Janela Compacta de Odómetro Total por baixo da Autonomia e Corrente */}
              <div className="rounded-2xl px-3.5 py-2.5 landscape:py-2 border bg-slate-900/90 border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                    <Route className="w-3.5 h-3.5 text-emerald-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                      Odómetro Total de Viagens
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      Distância acumulada registada pela MotoAtlas
                    </div>
                  </div>
                </div>
                <div className="text-base sm:text-lg landscape:text-base font-black text-white shrink-0">
                  {kmTotaisApp >= 100
                    ? `${Math.round(kmTotaisApp)} km`
                    : `${kmTotaisApp.toFixed(1)} km`}
                </div>
              </div>
            </div>
          </div>

          {/* COLUNA DIREITA (Alertas Rápidos, Trilhos GPX/KMZ e Diário de Bordo) */}
          <div className="landscape:col-span-5 md:col-span-5 space-y-3 landscape:space-y-2">
            {/* Controlos Rápidos de Condução */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3 landscape:p-2.5">
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  onClick={() => setIaAtiva(!iaAtiva)}
                  className={`min-h-[48px] landscape:min-h-[42px] rounded-xl font-extrabold text-[11px] flex flex-col items-center justify-center gap-0.5 border-2 transition-all ${
                    iaAtiva
                      ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  <span>✨ IA</span>
                  <span>{iaAtiva ? 'On' : 'Off'}</span>
                </button>

                <button
                  onClick={() => setAlertasRadaresAtivos(!alertasRadaresAtivos)}
                  className={`min-h-[48px] landscape:min-h-[42px] rounded-xl font-extrabold text-[11px] flex flex-col items-center justify-center gap-0.5 border-2 transition-all ${
                    alertasRadaresAtivos
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Radares</span>
                </button>

                <button
                  onClick={() => setAlertasPontosNegrosAtivos(!alertasPontosNegrosAtivos)}
                  className={`min-h-[48px] landscape:min-h-[42px] rounded-xl font-extrabold text-[11px] flex flex-col items-center justify-center gap-0.5 border-2 transition-all ${
                    alertasPontosNegrosAtivos
                      ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>ANSR</span>
                </button>

                <button
                  onClick={() => setVozAtiva(!vozAtiva)}
                  className={`min-h-[48px] landscape:min-h-[42px] rounded-xl font-extrabold text-[11px] flex flex-col items-center justify-center gap-0.5 border-2 transition-all ${
                    vozAtiva
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  {vozAtiva ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  <span>Intercom</span>
                </button>
              </div>
            </div>

            {/* Rotas GPX Importadas */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3 landscape:p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase text-slate-200 flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-sky-400" />
                  <span>Trilhos GPX / KMZ ({rotasGpxSalvas.length})</span>
                </span>
                <label className="bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-xs px-3 py-2 landscape:py-1.5 rounded-xl cursor-pointer flex items-center gap-1.5 min-h-[40px] landscape:min-h-[34px] active:scale-95 transition-transform">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importar GPX / KMZ</span>
                  <input
                    type="file"
                    accept=".gpx,.kmz,.kml,application/gpx+xml,application/vnd.google-earth.kmz,application/vnd.google-earth.kml+xml"
                    onChange={handleImportarFicheiroGPX}
                    className="hidden"
                  />
                </label>
              </div>

              {rotasGpxSalvas.length > 0 && (
                <div className="space-y-1.5 max-h-28 landscape:max-h-20 overflow-y-auto pr-1">
                  {rotasGpxSalvas.map((gpx) => (
                    <div
                      key={gpx.id}
                      className="flex items-center justify-between bg-slate-800 border border-slate-700 rounded-xl overflow-hidden"
                    >
                      <button
                        onClick={() => abrirRotaGPX(gpx)}
                        className="flex-1 text-left px-3 py-2 landscape:py-1.5 min-w-0"
                      >
                        <div className="text-xs font-extrabold text-sky-300 truncate">
                          {gpx.nome}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {gpx.distanciaKm} km • {gpx.dataImportacao}
                        </div>
                      </button>
                      <button
                        onClick={() =>
                          setRotasGpxSalvas((prev) => prev.filter((item) => item.id !== gpx.id))
                        }
                        className="px-2.5 py-2.5 landscape:py-2 text-slate-400 hover:text-rose-400 border-l border-slate-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Diário de Bordo / Telemetria Gravada (Exportar GPX) */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3 landscape:p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase text-emerald-400 flex items-center gap-1.5">
                  <Gauge className="w-4 h-4" />
                  <span>Diário de Bordo ({viagensGravadas.length})</span>
                </span>
                <span className="text-[10px] text-slate-400">Gravação automática</span>
              </div>

              {viagensGravadas.length > 0 ? (
                <div className="space-y-1.5 max-h-32 landscape:max-h-20 overflow-y-auto pr-1">
                  {viagensGravadas.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-2 landscape:py-1.5 gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-white truncate">{v.nome}</div>
                        <div className="text-[10px] text-slate-300">
                          {v.distanciaKm} km • {v.duracaoMin}m • Méd {v.velocidadeMediaKmh} km/h
                          {v.altitudeMaxM ? ` • Alt ${v.altitudeMaxM}m` : ''}
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          descarregarFicheiroGPX(v);
                          setViagensGravadas((prev) => prev.filter((item) => item.id !== v.id));
                        }}
                        title="Exportar ficheiro .GPX e libertar memória da app"
                        className="bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-300 font-extrabold text-[11px] px-2.5 py-1.5 rounded-lg flex items-center gap-1 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Exportar .GPX</span>
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] landscape:text-[10px] text-slate-400 leading-snug">
                  Os teus passeios são gravados com data/hora de início e fim. Após exportares o <strong className="text-emerald-300">.GPX</strong>, o registo é removido automaticamente para manter a app leve.
                </p>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ============================================================================
  // ECRÃ 2: PESQUISAR MORADA / LOCAL
  // ============================================================================
  if (ecraAtivo === 'pesquisa_ab') {
    return (
      <div className="min-h-screen w-full bg-slate-950 text-white p-3 sm:p-5 flex flex-col gap-3 overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => setEcraAtivo('home')}
            className="h-12 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-extrabold text-sm flex items-center gap-2"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Voltar</span>
          </button>

          <button
            onClick={() => {
              setMarcarNoMapaAtivo(true);
              setEcraAtivo('mapa_rota');
            }}
            className="h-12 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border-2 border-amber-500/60 text-amber-300 font-extrabold text-sm flex items-center gap-2"
          >
            <MapPin className="w-5 h-5" />
            <span>Marcar no Mapa</span>
          </button>
        </div>

        <form onSubmit={handleExecutarPesquisa} className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <input
              type="text"
              autoFocus
              value={queryPesquisa}
              onChange={(e) => setQueryPesquisa(e.target.value)}
              placeholder="Morada, restaurante, miradouro, hotel, serra..."
              className="w-full h-14 rounded-2xl pl-4 pr-10 text-base sm:text-lg font-bold"
            />
            {queryPesquisa && (
              <button
                type="button"
                onClick={() => {
                  setQueryPesquisa('');
                  setSugestoesPesquisa([]);
                }}
                className="absolute right-2.5 top-3.5 text-slate-400 hover:text-white p-1"
              >
                <X className="w-6 h-6" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={aPesquisar}
            className="h-14 px-4 sm:px-6 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm sm:text-base flex items-center gap-1.5 shadow-lg shrink-0"
          >
            <Search className="w-5 h-5" />
            <span>{aPesquisar ? '...' : 'Procurar'}</span>
          </button>
        </form>

        {sugestoesPesquisa.length > 0 ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-400">
              <span>Resultados encontrados (toca para calcular rota):</span>
              {sugestoesPesquisa.some((s) => s.fonte === 'google') && (
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/50 text-sky-300">
                  Google POI
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {sugestoesPesquisa.map((item, idx) => (
                <button
                  key={idx}
                  onClick={() => iniciarTrajetoParaDestino(item)}
                  className="text-left bg-slate-900 hover:bg-slate-800 border-2 border-slate-700 hover:border-amber-500 rounded-2xl p-4 transition-all min-h-[64px]"
                >
                  <div className="text-base font-extrabold text-white flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin
                        className={`w-5 h-5 shrink-0 ${
                          item.fonte === 'google' ? 'text-sky-400' : 'text-amber-400'
                        }`}
                      />
                      <span className="truncate">{item.nome}</span>
                    </div>
                    {item.categoria && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-800 border border-slate-700 text-sky-300 shrink-0">
                        {item.categoria}
                      </span>
                    )}
                  </div>
                  {item.subtitulo && (
                    <div className="text-xs font-medium text-slate-300 mt-1 pl-7 truncate">
                      {item.subtitulo}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-2 pt-1">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              Ou escolhe um local guardado:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {locaisSalvos.map((local, idx) => (
                <button
                  key={idx}
                  onClick={() => iniciarTrajetoParaDestino(local)}
                  className="text-left bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-2xl p-3.5 min-h-[58px]"
                >
                  <div className="text-sm font-extrabold text-amber-300">★ {local.nome}</div>
                  {local.subtitulo && (
                    <div className="text-xs text-slate-300 truncate">{local.subtitulo}</div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // ECRÃ 3: DEFINIÇÕES DA MOTA, AUTONOMIA & COPILOTO IA
  // ============================================================================
  if (ecraAtivo === 'definicoes') {
    const autonomiaCalculadaPorConsumo =
      consumoMedioL100 > 0
        ? Math.round((capacidadeDepositoL / consumoMedioL100) * 100)
        : autonomiaDepositoKm;

    const abaAtivaEfetiva = abaConfigAberta || 'mota';

    const renderConteudoMota = () => (
      <div className="space-y-3.5">
        {/* Sub-aba extensível para escolha do Logótipo */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/90 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setAbaLogotipoAberta((v) => !v)}
                    className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-800/70"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MotoBrandLogo marcaId={marcaMotaId} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-amber-300">
                          Emblema / Marca da Mota
                        </div>
                        <div className="text-[11px] text-slate-300 truncate">
                          Selecionado: <strong className="text-white">{marcaAtivaObj.nome}</strong>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-bold text-sky-300">
                        {abaLogotipoAberta ? 'Fechar' : 'Alterar'}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 transition-transform ${
                          abaLogotipoAberta ? 'rotate-180 text-amber-300' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {abaLogotipoAberta && (
                    <div className="p-3 pt-2 border-t border-slate-800 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-slate-400">
                          Escolhe o logótipo apresentado no arranque e no painel:
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            localStorage.setItem('motoatlas_marca_mota', marcaMotaId);
                            setEcraAtivo('home');
                            setMostrarSplash(true);
                            setTimeout(() => setMostrarSplash(false), 1800);
                          }}
                          className="text-[11px] font-extrabold text-sky-300 underline shrink-0"
                        >
                          Pré-visualizar Splash
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                        {MARCAS_MOTA.map((marca) => {
                          const selecionada = marcaMotaId === marca.id;
                          return (
                            <button
                              key={marca.id}
                              type="button"
                              onClick={() => {
                                setMarcaMotaId(marca.id);
                                setAbaLogotipoAberta(false);
                              }}
                              className={`p-2 rounded-xl border-2 text-left flex items-center gap-2.5 transition-all ${
                                selecionada
                                  ? 'bg-slate-800 border-amber-400 shadow-md'
                                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-600'
                              }`}
                            >
                              <MotoBrandLogo marcaId={marca.id} size="sm" />
                              <span className="text-xs font-extrabold text-white truncate">
                                {marca.nome}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Dados da Máquina: Modelo e Matrícula (lado a lado em vertical e horizontal) */}
                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <label className="text-[11px] font-extrabold uppercase tracking-wide text-slate-300 block truncate">
                        Modelo da Mota
                      </label>
                      <input
                        type="text"
                        value={modeloMota}
                        onChange={(e) => setModeloMota(e.target.value)}
                        placeholder="Ex: NC750X, NT1100..."
                        className="w-full rounded-xl px-2.5 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <label className="text-[11px] font-extrabold uppercase tracking-wide text-slate-300 block truncate">
                        Matrícula
                      </label>
                      <input
                        type="text"
                        value={matriculaMota}
                        onChange={(e) => setMatriculaMota(e.target.value.toUpperCase())}
                        placeholder="00-AA-00"
                        className="w-full rounded-xl px-2.5 py-2 text-sm uppercase"
                      />
                    </div>
                  </div>

                  {/* Depósito, Consumo Médio e Autonomia (3 colunas alinhadas com rótulos de 1 linha) */}
                  <div className="grid grid-cols-3 gap-2 items-end pt-1 border-t border-slate-800/80">
                    <div className="space-y-1 min-w-0">
                      <label className="text-[11px] font-extrabold text-slate-200 block truncate">
                        Depósito (L)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min={4}
                        max={40}
                        value={capacidadeDepositoL}
                        onChange={(e) => {
                          const litros = Number(e.target.value);
                          setCapacidadeDepositoL(litros);
                          if (litros > 0 && consumoMedioL100 > 0) {
                            setAutonomiaDepositoKm(Math.round((litros / consumoMedioL100) * 100));
                          }
                        }}
                        className="w-full rounded-xl px-2.5 py-2 text-sm font-bold text-center"
                      />
                    </div>

                    <div className="space-y-1 min-w-0">
                      <label className="text-[11px] font-extrabold text-slate-200 block truncate">
                        Consumo (L/100)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min={1.5}
                        max={15}
                        value={consumoMedioL100}
                        onChange={(e) => {
                          const cons = Number(e.target.value);
                          setConsumoMedioL100(cons);
                          if (capacidadeDepositoL > 0 && cons > 0) {
                            setAutonomiaDepositoKm(Math.round((capacidadeDepositoL / cons) * 100));
                          }
                        }}
                        className="w-full rounded-xl px-2.5 py-2 text-sm font-bold text-center"
                      />
                    </div>

                    <div className="space-y-1 min-w-0">
                      <label className="text-[11px] font-extrabold text-amber-300 block truncate">
                        Autonomia (km)
                      </label>
                      <input
                        type="number"
                        min={80}
                        max={700}
                        value={autonomiaDepositoKm}
                        onChange={(e) => setAutonomiaDepositoKm(Number(e.target.value))}
                        className="w-full rounded-xl px-2.5 py-2 text-sm font-bold text-center"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2 text-[11px] text-slate-300">
                  <div className="truncate">
                    Cálculo consumo:{' '}
                    <strong className="text-emerald-300">~{autonomiaCalculadaPorConsumo} km</strong>
                  </div>
                  <div className="text-right truncate">
                    Corrente:{' '}
                    <strong className="text-sky-300">{Math.round(kmDesdeLubrificacao)} / 600 km</strong>
                  </div>
                </div>
      </div>
    );

    const renderConteudoCondutor = () => (
      <div className="space-y-2.5">
        {/* Perfil do Piloto & Preferências de Alerta */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1 min-w-0">
              <label className="text-[11px] font-extrabold uppercase tracking-wide text-slate-300 block truncate">
                Nome / Alcunha
              </label>
              <input
                type="text"
                value={nomeCondutor}
                onChange={(e) => setNomeCondutor(e.target.value)}
                placeholder="Ex: Piloto MotoAtlas"
                className="w-full rounded-xl px-2.5 py-2 text-sm"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-[11px] font-extrabold uppercase tracking-wide text-slate-300 block truncate">
                Margem Radar
              </label>
              <select
                value={excessoVelocidade}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setExcessoVelocidade(val);
                  localStorage.setItem('excesso_velocidade_kmh', String(val));
                }}
                className="w-full rounded-xl px-2.5 py-2 text-sm font-extrabold"
              >
                <option value={0}>0 km/h (Rigoroso)</option>
                <option value={5}>+5 km/h</option>
                <option value={10}>+10 km/h</option>
                <option value={15}>+15 km/h</option>
                <option value={20}>+20 km/h</option>
              </select>
            </div>
          </div>

          {/* Perfil de Condução / Configuração da Mota */}
          <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-extrabold uppercase tracking-wide text-sky-300">
                Perfil de Condução & Carga
              </label>
              <span className="text-[10px] font-bold text-slate-400">
                Ajusta trânsito & IA Waze
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(['urban', 'standard', 'touring'] as PerfilCondutorMota[]).map((pId) => {
                const cfg = PERFIS_CONDUTOR_CONFIG[pId];
                const ativo = perfilCondutor === pId;
                return (
                  <button
                    key={pId}
                    type="button"
                    onClick={() => {
                      setPerfilCondutor(pId);
                      localStorage.setItem('motoatlas_perfil_condutor', pId);
                    }}
                    className={`p-2 rounded-xl border-2 text-left transition-all ${
                      ativo
                        ? 'bg-sky-500/20 border-sky-400 text-white shadow'
                        : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-black flex items-center gap-1">
                      <span>{cfg.icone}</span>
                      <span className="truncate">{cfg.nome}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 font-semibold leading-tight mt-0.5 line-clamp-2">
                      {cfg.resumoCurto}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-2 text-[11px] text-slate-300 leading-snug">
              <span className="font-extrabold text-sky-300">
                {PERFIS_CONDUTOR_CONFIG[perfilCondutor].icone}{' '}
                {PERFIS_CONDUTOR_CONFIG[perfilCondutor].nome}:
              </span>{' '}
              {PERFIS_CONDUTOR_CONFIG[perfilCondutor].descricao}
            </div>
          </div>

          <div className="pt-1.5 border-t border-slate-800/80 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-extrabold text-slate-200 truncate">
                Desvio máximo IA (chuva / pontos negros)
              </label>
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[11px] font-black shrink-0">
                +{toleranciaDesvioMin} min
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={45}
              step={5}
              value={toleranciaDesvioMin}
              onChange={(e) => setToleranciaDesvioMin(Number(e.target.value))}
              className="w-full accent-amber-500 h-6"
            />
          </div>
        </div>

        {/* Aprendizagem Local de Hábitos de Condução (100% Offline) */}
        <div className="bg-slate-900/90 border border-sky-500/40 rounded-xl p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase text-sky-300 flex items-center gap-1.5 truncate">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Memória & Hábitos (100% Local)</span>
            </span>
            {perfilHabitos.totalViagensAnalisadas > 0 && (
              <button
                type="button"
                onClick={() => setPerfilHabitos(limparPerfilHabitos())}
                className="text-[11px] font-bold text-rose-300 hover:text-rose-200 underline shrink-0"
              >
                Limpar
              </button>
            )}
          </div>

          {perfilHabitos.totalViagensAnalisadas > 0 ? (
            <div className="space-y-1.5">
              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="bg-slate-950/80 border border-slate-800 rounded-lg py-1.5 px-1">
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Viagens</div>
                  <div className="text-xs font-black text-white">{perfilHabitos.totalViagensAnalisadas}</div>
                </div>
                <div className="bg-slate-950/80 border border-slate-800 rounded-lg py-1.5 px-1">
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Distância</div>
                  <div className="text-xs font-black text-emerald-300">{perfilHabitos.totalKmAnalisados} km</div>
                </div>
                <div className="bg-slate-950/80 border border-slate-800 rounded-lg py-1.5 px-1">
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Ritmo</div>
                  <div className="text-xs font-black text-amber-300">{perfilHabitos.velocidadeCruzeiroGlobalKmh} km/h</div>
                </div>
              </div>
              {perfilHabitos.corredores.length > 0 && (
                <div className="text-[11px] text-slate-400 truncate">
                  Rotas frequentes:{' '}
                  <strong className="text-slate-200">
                    {perfilHabitos.corredores
                      .slice(0, 3)
                      .map((c) => `${c.destinoChave} (${c.totalViagens}x)`)
                      .join(' • ')}
                  </strong>
                </div>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-slate-400 leading-snug">
              Aprende automaticamente os teus corredores habituais, tempos reais e travagens fortes a cada percurso concluído — guardado apenas neste dispositivo.
            </p>
          )}
        </div>
      </div>
    );

    const renderConteudoAplicacao = () => (
      <div className="space-y-3.5">
        {/* 4 Vistas do Mapa de Navegação */}
                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-2">
                  <label className="text-xs font-extrabold uppercase text-sky-300 block">
                    Vista & Câmara do Mapa (4 Modos)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: '2d', nome: '2D', desc: 'Plana' },
                        { id: '3d_simples', nome: '3D Simples', desc: 'Rota Limpa' },
                        { id: 'bird_view', nome: 'Bird View', desc: 'Aérea + 3D' },
                        { id: 'carta_militar', nome: 'Carta Militar', desc: 'Topográfica' },
                      ] as const
                    ).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setPerspetivaMapa(v.id);
                          localStorage.setItem('motoatlas_perspetiva_mapa', v.id);
                        }}
                        className={`py-2 px-2 rounded-xl border-2 text-center transition-all ${
                          perspetivaMapa === v.id
                            ? v.id === 'carta_militar'
                              ? 'bg-emerald-500/20 border-emerald-400 text-white'
                              : 'bg-sky-500/20 border-sky-400 text-white'
                            : 'bg-slate-950 border-slate-800 text-slate-400'
                        }`}
                      >
                        <div className="text-xs font-extrabold leading-tight">{v.nome}</div>
                        <div className="text-[10px] text-slate-400 leading-tight mt-0.5">{v.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Voz do Intercomunicador & Cor Néon do Ecrã Preto */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <label className="text-xs font-extrabold text-slate-200 block truncate">
                      Voz do Copiloto / Intercomunicador (PT)
                    </label>
                    <div className="flex items-center gap-2 min-w-0">
                      <select
                        value={vozPtUri}
                        onChange={(e) => setVozPtUri(e.target.value)}
                        className="min-w-0 flex-1 w-full rounded-xl px-2.5 py-2 text-xs sm:text-sm bg-slate-950 border border-slate-700 text-white truncate"
                      >
                        <option value="">Voz Portuguesa Automática</option>
                        {vozesPtDisponiveis.map((v) => (
                          <option key={v.voiceURI} value={v.voiceURI}>
                            {v.name} ({v.lang})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          falarComIntercom(
                            'Teste de voz do MotoAtlas Solo. A duzentos metros, sair na segunda saída da rotunda.',
                            true,
                            vozPtUri
                          )
                        }
                        className="px-3 py-2 rounded-xl bg-sky-500/20 border border-sky-400 text-sky-300 text-xs font-extrabold shrink-0"
                      >
                        Testar
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <label className="text-xs font-extrabold text-slate-200 block truncate">
                      Cor dos Sinais no Ecrã Preto
                    </label>
                    <div className="grid grid-cols-5 gap-1">
                      {[
                        { id: 'amarelo_neon', nome: 'Amarelo', hex: '#fde047' },
                        { id: 'verde_neon', nome: 'Verde', hex: '#4ade80' },
                        { id: 'azul_neon', nome: 'Azul', hex: '#38bdf8' },
                        { id: 'branco', nome: 'Branco', hex: '#ffffff' },
                        { id: 'laranja_neon', nome: 'Laranja', hex: '#fb923c' },
                      ].map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setCorEcraPreto(c.id as any)}
                          className={`py-1.5 px-0.5 rounded-xl border-2 flex flex-col items-center justify-center gap-1 min-w-0 transition-all ${
                            corEcraPreto === c.id
                              ? 'border-white bg-slate-800'
                              : 'border-slate-700 bg-slate-950 opacity-80'
                          }`}
                        >
                          <span
                            className="w-4 h-4 rounded-full border border-black/40 shadow shrink-0"
                            style={{ backgroundColor: c.hex }}
                          />
                          <span className="text-[9px] font-extrabold text-slate-200 truncate max-w-full">
                            {c.nome}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Sensor de Inclinação da Mota (Lean Angle) & Calibração 0° */}
                <div className="space-y-2 pt-2 border-t border-slate-800/80">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-slate-200 block">
                      Inclinação da Mota (Lean Angle) • Gravado no GPX
                    </label>
                    <span className="text-xs font-black text-amber-300">
                      {Math.abs(inclinacaoMotaGraus)}°{' '}
                      {inclinacaoMotaGraus < -1 ? 'Esq' : inclinacaoMotaGraus > 1 ? 'Dir' : 'Centro'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl p-2">
                    <div className="text-[11px] text-slate-300 leading-tight">
                      Máx sessão: <strong className="text-sky-300">{maxInclinacaoSessao.esq}° Esq</strong> /{' '}
                      <strong className="text-amber-300">{maxInclinacaoSessao.dir}° Dir</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void ativarBussolaDispositivo();
                        calibrarZeroInclinacao();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] shrink-0 active:scale-95"
                    >
                      Calibrar 0° (Mota Direita)
                    </button>
                  </div>

                  {/* Alerta Sonoro & Visual de Inclinação Limite */}
                  <div className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !alertaInclinacaoAtivo;
                        setAlertaInclinacaoAtivo(next);
                        localStorage.setItem('motoatlas_alerta_inclinacao_ativo', String(next));
                      }}
                      className={`px-2.5 py-1 rounded-lg font-extrabold text-[11px] border ${
                        alertaInclinacaoAtivo
                          ? 'bg-rose-600/25 border-rose-500 text-rose-200'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {alertaInclinacaoAtivo ? `🔔 Alerta ≥ ${limiarAlertaInclinacao}°` : '🔕 Alerta Off'}
                    </button>

                    <div className="flex items-center gap-1">
                      {[35, 40, 45].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => {
                            setLimiarAlertaInclinacao(deg);
                            setAlertaInclinacaoAtivo(true);
                            localStorage.setItem('motoatlas_limiar_alerta_inclinacao', String(deg));
                            localStorage.setItem('motoatlas_alerta_inclinacao_ativo', 'true');
                          }}
                          className={`px-2 py-1 rounded-lg text-[11px] font-black border ${
                            limiarAlertaInclinacao === deg && alertaInclinacaoAtivo
                              ? 'bg-amber-400 border-amber-300 text-slate-950'
                              : 'bg-slate-900 border-slate-700 text-slate-300'
                          }`}
                        >
                          {deg}°
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Cor Fluorescente da Rota no Mapa */}
                <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-slate-200 block">
                      Cor Fluorescente da Rota no Mapa
                    </label>
                    <span className="text-[10px] font-bold text-slate-400">
                      Alto contraste dia/noite
                    </span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                    {[
                      { id: 'auto', nome: 'Atual (Auto)', hex: '#00f0ff', hex2: '#ff2e93' },
                      { id: '#00f0ff', nome: 'Ciano Flúor', hex: '#00f0ff' },
                      { id: '#ff2e93', nome: 'Magenta', hex: '#ff2e93' },
                      { id: '#39ff14', nome: 'Verde Lima', hex: '#39ff14' },
                      { id: '#fefe22', nome: 'Amarelo Flúor', hex: '#fefe22' },
                      { id: '#ff5f1f', nome: 'Laranja Flúor', hex: '#ff5f1f' },
                      { id: '#bf00ff', nome: 'Violeta Néon', hex: '#bf00ff' },
                    ].map((opt) => {
                      const selecionado = corRotaFluorescente === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setCorRotaFluorescente(opt.id);
                            localStorage.setItem('motoatlas_cor_rota_fluorescente', opt.id);
                          }}
                          className={`py-2 px-1 rounded-xl border-2 flex flex-col items-center justify-center gap-1.5 min-w-0 transition-all ${
                            selecionado
                              ? 'border-white bg-slate-800 shadow-md'
                              : 'border-slate-700/90 bg-slate-950 hover:border-slate-500 opacity-85'
                          }`}
                        >
                          <span
                            className="w-5 h-5 rounded-full border-2 border-slate-950 shadow shrink-0"
                            style={{
                              background: opt.hex2
                                ? `linear-gradient(135deg, ${opt.hex} 50%, ${opt.hex2} 50%)`
                                : opt.hex,
                              boxShadow: `0 0 8px ${opt.hex}88`,
                            }}
                          />
                          <span className="text-[9px] font-extrabold text-slate-100 truncate max-w-full leading-tight">
                            {opt.nome}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Chaves API (Gemini IA & TomTom Traffic) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                  <div className="space-y-1">
                    <label className="text-xs font-extrabold text-slate-200">
                      Google API Key (Copiloto IA + Pesquisa POI)
                    </label>
                    <input
                      type="password"
                      value={geminiKey}
                      onChange={(e) => setGeminiKey(e.target.value)}
                      placeholder="AIzaSy..."
                      className="w-full rounded-xl px-3 py-2 text-sm"
                    />
                    <p className="text-[10px] text-slate-400">
                      Ativa a IA e a pesquisa de Pontos de Interesse Google (se Places API estiver ativa na chave).
                    </p>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-extrabold text-slate-200">
                      TomTom Traffic API Key (Trânsito Live)
                    </label>
                    <input
                      type="password"
                      value={tomtomKey}
                      onChange={(e) => setTomtomKey(e.target.value)}
                      placeholder="Chave developer.tomtom.com..."
                      className="w-full rounded-xl px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                {/* Sincronização Automática GPX para Google Drive (MotoAtlas Replay) */}
                <div className="bg-sky-950/30 border border-sky-500/40 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-extrabold uppercase text-sky-300 flex items-center gap-1.5">
                      <Cloud className="w-4 h-4 shrink-0" />
                      <span>Google Drive Sync • Telemetria GPX</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                        driveConfig.isConnected
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {driveConfig.isConnected ? 'Ligado' : 'Desligado'}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-300 leading-snug">
                    Exporta automaticamente cada passeio concluído em <strong className="text-sky-300">.GPX</strong> para a tua pasta do Google Drive (com fila offline se estiveres sem rede), pronto a abrir no <strong>MotoAtlas Replay</strong>.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-extrabold text-slate-200">
                        Google OAuth Client ID (Web)
                      </label>
                      <input
                        type="text"
                        value={driveClientIdInput}
                        onChange={(e) => setDriveClientIdInput(e.target.value)}
                        placeholder="123456789-xxxx.apps.googleusercontent.com"
                        className="w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-extrabold text-slate-200">
                        Pasta no Google Drive
                      </label>
                      <input
                        type="text"
                        value={driveFolderInput}
                        onChange={(e) => setDriveFolderInput(e.target.value)}
                        placeholder="MotoAtlas_Logs"
                        className="w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={driveAutoSyncInput}
                        onChange={(e) => {
                          const ativo = e.target.checked;
                          setDriveAutoSyncInput(ativo);
                          guardarConfiguracaoDriveSolo(driveClientIdInput, driveFolderInput, ativo);
                          setDriveConfig(obterConfiguracaoDriveSolo());
                        }}
                        className="rounded border-slate-600 text-sky-500 focus:ring-sky-500"
                      />
                      <span>Envio automático ao terminar passeio</span>
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      {driveConfig.pendingCount > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            const n = await sincronizarPendentesDrive();
                            setDriveConfig(obterConfiguracaoDriveSolo());
                            setDriveFeedback(
                              n > 0
                                ? `${n} ficheiro(s) pendente(s) sincronizado(s) com o Drive.`
                                : 'Sem ligação ou sem permissão ativa para enviar agora.'
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-extrabold text-[11px]"
                        >
                          Sincronizar Fila ({driveConfig.pendingCount})
                        </button>
                      )}

                      {driveConfig.isConnected ? (
                        <button
                          type="button"
                          onClick={() => {
                            desligarContaGoogleDriveSolo();
                            setDriveConfig(obterConfiguracaoDriveSolo());
                            setDriveFeedback('Conta Google Drive desligada neste dispositivo.');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/60 text-rose-200 font-extrabold text-[11px]"
                        >
                          Desligar Drive
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={driveLigando}
                          onClick={async () => {
                            setDriveLigando(true);
                            setDriveFeedback(null);
                            try {
                              guardarConfiguracaoDriveSolo(
                                driveClientIdInput,
                                driveFolderInput,
                                driveAutoSyncInput
                              );
                              await ligarContaGoogleDriveSolo(driveClientIdInput);
                              setDriveConfig(obterConfiguracaoDriveSolo());
                              setDriveFeedback('Google Drive ligado com sucesso!');
                            } catch (err: any) {
                              setDriveFeedback(err?.message || 'Erro ao ligar ao Google Drive.');
                            } finally {
                              setDriveLigando(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-black text-[11px] flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{driveLigando ? 'A ligar...' : 'Ligar Google Drive'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {driveFeedback && (
                    <div className="text-[11px] font-bold text-sky-200 bg-slate-950/80 border border-sky-500/30 rounded-lg px-2.5 py-1.5">
                      {driveFeedback}
                    </div>
                  )}
                </div>

                {/* Gestão de Radares & Pontos de Atenção Pessoais */}
                <div className="bg-purple-950/30 border border-purple-500/40 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-extrabold uppercase text-purple-300 flex items-center gap-1.5">
                      <Camera className="w-4 h-4 shrink-0" />
                      <span>Pontos de Atenção Marcados ({radaresPessoais.length})</span>
                    </div>
                    {radaresPessoais.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setRadaresPessoais([]);
                          setUltimoRadarMarcadoId(null);
                          setRadarProximo(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-600/25 hover:bg-rose-600/45 border border-rose-500/60 text-rose-200 font-extrabold text-[11px]"
                      >
                        Remover Todos
                      </button>
                    )}
                  </div>

                  {radaresPessoais.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      Nenhum ponto de atenção pessoal guardado. Também podes tocar num ponto roxo no mapa para o apagar.
                    </p>
                  ) : (
                    <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                      {radaresPessoais.map((rad) => (
                        <div
                          key={rad.id}
                          className="bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-purple-200 truncate">
                              {rad.local}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Limite associado: <strong className="text-white">{rad.limiteKmh} km/h</strong>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoverRadarPessoal(rad.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black text-[11px] shrink-0 active:scale-95"
                          >
                            Remover
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cópia de Segurança Integral (Exportar / Restaurar) */}
                <div className="bg-sky-950/35 border border-sky-500/40 rounded-xl p-3 space-y-2.5">
                  <div className="space-y-1">
                    <div className="text-xs font-extrabold uppercase text-sky-300 flex items-center gap-1.5">
                      <Download className="w-4 h-4 shrink-0" />
                      <span>Cópia de Segurança Integral (Backup)</span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug">
                      Exporta ou restaura num único ficheiro <span className="font-mono text-sky-200">.json</span> toda a tua MotoAtlas (mota, odómetros, atalhos, trilhos GPX/KMZ, diário de bordo, radares pessoais, chaves API e definições).
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleExportarCopiaSeguranca}
                      className="w-full py-2 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>Guardar Cópia</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => inputRestauroBackupRef.current?.click()}
                      className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-sky-400/50 text-sky-200 font-extrabold text-xs flex items-center justify-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      <span>Restaurar...</span>
                    </button>
                    <input
                      ref={inputRestauroBackupRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportarCopiaSeguranca}
                      className="hidden"
                    />
                  </div>
                  {estadoBackupMsg && (
                    <div className="text-[11px] font-bold text-emerald-300 bg-slate-950/80 border border-emerald-500/40 rounded-lg px-2.5 py-1.5">
                      {estadoBackupMsg}
                    </div>
                  )}
                </div>

                {/* Zona Segura de Reinicialização Total da Aplicação */}
                <div className="bg-rose-950/35 border border-rose-500/40 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-extrabold uppercase text-rose-300 flex items-center gap-1.5">
                      <RefreshCw className="w-4 h-4 shrink-0" />
                      <span>Repor de Fábrica</span>
                    </div>
                    {!confirmarResetTotal && (
                      <button
                        type="button"
                        onClick={() => setConfirmarResetTotal(true)}
                        className="px-3 py-1.5 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/60 text-rose-200 font-extrabold text-xs shrink-0"
                      >
                        Reiniciar App...
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">
                    Apaga todas as preferências, atalhos, histórico de viagens, odómetro, radares pessoais e chaves API guardadas neste dispositivo.
                  </p>

                  {confirmarResetTotal && (
                    <div className="bg-slate-950/90 border border-rose-500 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="text-xs font-bold text-rose-200">
                        Tens a certeza? Esta ação limpa todos os dados locais e reinicia a MotoAtlas do zero.
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmarResetTotal(false)}
                          className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={handleReiniciarAplicacaoTotal}
                          className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black text-xs shadow-lg"
                        >
                          Confirmar e Limpar Tudo
                        </button>
                      </div>
                    </div>
                  )}
                </div>
      </div>
    );

    const renderConteudoMapas = () => (
      <div className="space-y-3">
        <input
                  ref={pmtilesInputRef}
                  type="file"
                  accept=".pmtiles,application/octet-stream"
                  onChange={handleImportarPMTiles}
                  className="hidden"
                />

                {/* Barra de progresso de download/importação */}
                {progressoDownloadPMTiles && (
                  <div className="bg-slate-900 border border-amber-400/60 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-amber-300">
                        {progressoDownloadPMTiles.texto}
                      </span>
                      {abortDownloadPMTilesRef.current && (
                        <button
                          type="button"
                          onClick={() => abortDownloadPMTilesRef.current?.abort()}
                          className="text-[11px] font-extrabold text-rose-300 underline shrink-0"
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                    {progressoDownloadPMTiles.percentagem !== null && (
                      <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-200"
                          style={{ width: `${progressoDownloadPMTiles.percentagem}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Lista de Regiões já guardadas no iPhone */}
                {regioesOffline.length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-extrabold uppercase text-slate-400">
                      Mapas offline guardados no dispositivo (troca automática por GPS):
                    </div>
                    {regioesOffline.map((reg) => (
                      <div
                        key={reg.id}
                        className="text-xs text-slate-200 flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-700 rounded-xl px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="font-extrabold text-white truncate">{reg.nomeRegiao}</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {reg.nomeFicheiro} • {formatarTamanhoMB(reg.tamanhoBytes)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const restante = await removerRegiaoPMTiles(reg.id);
                            setRegioesOffline(restante);
                            setOfflineMapVersion((v) => v + 1);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-950/70 border border-rose-500/50 text-[11px] font-extrabold text-rose-300 shrink-0"
                        >
                          Remover
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 bg-slate-900/70 border border-slate-800 rounded-xl p-3">
                    Ainda não tens nenhum mapa vetorial <strong className="text-slate-200">.pmtiles</strong> guardado offline. Importa da pasta Ficheiros ou descarrega abaixo.
                  </div>
                )}

                {/* Opção 1: Importar região .pmtiles da pasta Ficheiros do iPhone */}
                <button
                  type="button"
                  onClick={() => pmtilesInputRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border-2 border-emerald-400 text-emerald-200 text-xs font-black flex items-center justify-center gap-1.5"
                >
                  <span>📂 Adicionar Região da Pasta Ficheiros (.pmtiles)</span>
                </button>

                {/* Opção 2: Descarregar diretamente para o iPhone por link HTTPS */}
                <div className="bg-slate-900/75 border border-slate-800 rounded-xl p-2.5 space-y-2">
                  <div className="text-[11px] font-extrabold text-sky-300">
                    ⬇️ Descarregar Região Diretamente no iPhone (Link HTTPS .pmtiles):
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="url"
                      value={urlDownloadDiretoPMTiles}
                      onChange={(e) => setUrlDownloadDiretoPMTiles(e.target.value)}
                      placeholder="https://.../andaluzia.pmtiles"
                      className="min-w-0 flex-1 rounded-xl px-2.5 py-2 text-xs bg-slate-950 border border-slate-700 text-white"
                    />
                    <button
                      type="button"
                      disabled={Boolean(progressoDownloadPMTiles)}
                      onClick={() => handleIniciarDownloadRegiaoPMTiles(urlDownloadDiretoPMTiles)}
                      title="Descarregar região .pmtiles"
                      aria-label="Descarregar região .pmtiles"
                      className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-black flex items-center justify-center shrink-0 shadow"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Catálogo rápido de Regiões Ibéricas / França */}
                <details className="bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2">
                  <summary className="text-[11px] font-extrabold text-slate-300 cursor-pointer select-none">
                    🗺️ Catálogo Regional (Portugal, Andaluzia, Extremadura, Galiza, Sul de França)
                  </summary>
                  <div className="mt-2.5 space-y-2">
                    {REGIOES_IBERIA_PRESETS.map((preset) => {
                      const jaInstalada = regioesOffline.some((r) => r.id === preset.id);
                      const urlPreset = urlsCatalogoRegioes[preset.id] || '';
                      return (
                        <div
                          key={preset.id}
                          className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                                <span>{preset.nome}</span>
                                <span className="text-[10px] font-bold text-slate-400">
                                  ({preset.tamanhoEstimado})
                                </span>
                                {jaInstalada && (
                                  <span className="text-[10px] font-black text-emerald-400">
                                    ✓ Instalada
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400">{preset.descricao}</div>
                            </div>
                          </div>
                          <div className="flex gap-1.5">
                            <input
                              type="url"
                              value={urlPreset}
                              onChange={(e) => {
                                const atualizado = {
                                  ...urlsCatalogoRegioes,
                                  [preset.id]: e.target.value,
                                };
                                setUrlsCatalogoRegioes(atualizado);
                                guardarUrlsCatalogoRegioes(atualizado);
                              }}
                              placeholder={`Link HTTPS de ${preset.id}.pmtiles`}
                              className="flex-1 rounded-lg px-2.5 py-1.5 text-[11px] bg-slate-900 border border-slate-700 text-white"
                            />
                            <button
                              type="button"
                              disabled={!urlPreset.trim() || Boolean(progressoDownloadPMTiles)}
                              onClick={() =>
                                handleIniciarDownloadRegiaoPMTiles(urlPreset, preset.id, preset.nome)
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 text-[11px] font-black shrink-0"
                            >
                              Descarregar
                            </button>
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono truncate">
                            Recorte PC: pmtiles extract &lt;build.pmtiles&gt; {preset.id}.pmtiles{' '}
                            {preset.bboxCmd}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </details>
      </div>
    );

    return (
      <div className="min-h-screen w-full bg-slate-950 text-white p-3 sm:p-5 landscape:p-2.5 flex items-start sm:items-center justify-center overflow-y-auto">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            localStorage.setItem('motoatlas_marca_mota', marcaMotaId);
            localStorage.setItem('motoatlas_modelo_mota', modeloMota.trim());
            localStorage.setItem('motoatlas_matricula_mota', matriculaMota.trim().toUpperCase());
            localStorage.setItem('motoatlas_capacidade_deposito_l', String(capacidadeDepositoL));
            localStorage.setItem('motoatlas_consumo_medio_l100', String(consumoMedioL100));
            localStorage.setItem('motoatlas_autonomia_deposito', String(autonomiaDepositoKm));
            localStorage.setItem('motoatlas_nome_condutor', nomeCondutor.trim());
            localStorage.setItem('motoatlas_perfil_condutor', perfilCondutor);
            localStorage.setItem('excesso_velocidade_kmh', String(excessoVelocidade));
            localStorage.setItem('gemini_api_key', geminiKey.trim());
            localStorage.setItem('tomtom_api_key', tomtomKey.trim());
            localStorage.setItem('ia_tolerancia_min', String(toleranciaDesvioMin));
            localStorage.setItem('motoatlas_voz_pt_uri', vozPtUri);
            localStorage.setItem('motoatlas_cor_ecra_preto', corEcraPreto);
            localStorage.setItem('motoatlas_cor_rota_fluorescente', corRotaFluorescente);
            setConfirmarResetTotal(false);
            setEcraAtivo('home');
          }}
          className="bg-slate-900 border-2 border-slate-700 rounded-3xl p-4 sm:p-5 landscape:p-3.5 w-full max-w-2xl landscape:max-w-5xl space-y-3 landscape:space-y-2.5 shadow-2xl my-auto"
        >
          {/* Cabeçalho das Configurações */}
          <div className="flex items-center justify-between pb-2 landscape:pb-1.5 border-b border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 landscape:w-8 landscape:h-8 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center">
                <Settings className="w-5 h-5 landscape:w-4 landscape:h-4 text-amber-400" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg landscape:text-base font-extrabold text-white leading-tight">
                  Configurações MotoAtlas
                </h2>
                <p className="text-[11px] landscape:text-[10px] text-slate-400">
                  Mota • Condutor • Aplicação • Mapas Offline
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setConfirmarResetTotal(false);
                setEcraAtivo('home');
              }}
              className="p-2 landscape:p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
              aria-label="Fechar configurações"
            >
              <X className="w-6 h-6 landscape:w-5 landscape:h-5" />
            </button>
          </div>

          {/* ================================================================ */}
          {/* LAYOUT VERTICAL (PORTRAIT): ACORDEÕES EXPANSÍVEIS               */}
          {/* ================================================================ */}
          <div className="landscape:hidden space-y-3">
            {/* 1. Mota */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 overflow-hidden">
              <button
                type="button"
                onClick={() => setAbaConfigAberta((prev) => (prev === 'mota' ? null : 'mota'))}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-900/80 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                    <Bike className="w-5 h-5 text-amber-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-white">Mota</div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {marcaAtivaObj.nome}{modeloMota ? ` ${modeloMota}` : ''} • Depósito {capacidadeDepositoL}L • ~{autonomiaDepositoKm} km
                    </div>
                  </div>
                </div>
                <ChevronDown
                  className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
                    abaConfigAberta === 'mota' ? 'rotate-180 text-amber-400' : ''
                  }`}
                />
              </button>
              {abaConfigAberta === 'mota' && (
                <div className="px-4 pb-4 pt-2 border-t border-slate-800/80">
                  {renderConteudoMota()}
                </div>
              )}
            </div>

            {/* 2. Condutor */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 overflow-hidden">
              <button
                type="button"
                onClick={() => setAbaConfigAberta((prev) => (prev === 'condutor' ? null : 'condutor'))}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-900/80 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/50 flex items-center justify-center shrink-0">
                    <User className="w-5 h-5 text-sky-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-white">Condutor</div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {nomeCondutor ? nomeCondutor : 'Piloto'} • {PERFIS_CONDUTOR_CONFIG[perfilCondutor].nome} • Radar +{excessoVelocidade} km/h
                    </div>
                  </div>
                </div>
                <ChevronDown
                  className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
                    abaConfigAberta === 'condutor' ? 'rotate-180 text-sky-400' : ''
                  }`}
                />
              </button>
              {abaConfigAberta === 'condutor' && (
                <div className="px-4 pb-4 pt-2 border-t border-slate-800/80">
                  {renderConteudoCondutor()}
                </div>
              )}
            </div>

            {/* 3. Aplicação */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 overflow-hidden">
              <button
                type="button"
                onClick={() => setAbaConfigAberta((prev) => (prev === 'aplicacao' ? null : 'aplicacao'))}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-900/80 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-purple-500/20 border border-purple-400/50 flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5 text-purple-300" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-white">Aplicação</div>
                    <div className="text-[11px] text-slate-400 truncate">
                      Vista {mapaModo3D ? '3D' : '2D'} • Ecrã Preto • Intercomunicador • Chaves API & Reposição
                    </div>
                  </div>
                </div>
                <ChevronDown
                  className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
                    abaConfigAberta === 'aplicacao' ? 'rotate-180 text-purple-300' : ''
                  }`}
                />
              </button>
              {abaConfigAberta === 'aplicacao' && (
                <div className="px-4 pb-4 pt-2 border-t border-slate-800/80">
                  {renderConteudoAplicacao()}
                </div>
              )}
            </div>

            {/* 4. Mapas Offline */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 overflow-hidden">
              <button
                type="button"
                onClick={() => setAbaConfigAberta((prev) => (prev === 'mapas' ? null : 'mapas'))}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-900/80 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
                    <MapIcon className="w-5 h-5 text-emerald-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-white flex items-center gap-2">
                      <span>Mapas Offline</span>
                      {regioesOffline.length > 0 && (
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400 text-emerald-300">
                          {regioesOffline.length} {regioesOffline.length === 1 ? 'região' : 'regiões'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {regioesOffline.length > 0
                        ? regioesOffline.map((r) => r.nomeRegiao).join(', ')
                        : 'Gerir pacotes vetoriais .PMTiles (Portugal, Andaluzia, Galiza...)'}
                    </div>
                  </div>
                </div>
                <ChevronDown
                  className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
                    abaConfigAberta === 'mapas' ? 'rotate-180 text-emerald-400' : ''
                  }`}
                />
              </button>
              {abaConfigAberta === 'mapas' && (
                <div className="px-4 pb-4 pt-2 border-t border-slate-800/80">
                  {renderConteudoMapas()}
                </div>
              )}
            </div>

            {/* Botões de Ação do Rodapé (Vertical) */}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmarResetTotal(false);
                  setEcraAtivo('home');
                }}
                className="px-5 py-3 rounded-xl text-sm font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 min-h-[48px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-6 py-3 rounded-xl text-sm font-extrabold bg-amber-500 hover:bg-amber-400 text-slate-950 min-h-[48px] shadow-lg"
              >
                Guardar (v2.8.6)
              </button>
            </div>
          </div>

          {/* ================================================================ */}
          {/* LAYOUT HORIZONTAL (LANDSCAPE): 2 COLUNAS LADO A LADO             */}
          {/* Coluna Esquerda: Menu das 4 Áreas + Botões Guardar/Cancelar      */}
          {/* Coluna Direita: Conteúdo detalhado da Área selecionada           */}
          {/* ================================================================ */}
          <div className="hidden landscape:grid landscape:grid-cols-12 gap-3 items-stretch">
            {/* Coluna Esquerda (Menu de Navegação + Ações) */}
            <div className="col-span-5 flex flex-col justify-between gap-2 bg-slate-950/75 border border-slate-800 rounded-2xl p-2.5">
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setAbaConfigAberta('mota')}
                  className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                    abaAtivaEfetiva === 'mota'
                      ? 'bg-amber-500/20 border-amber-400 text-white shadow'
                      : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800/70'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                    <Bike className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold truncate">Mota</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {marcaAtivaObj.nome}{modeloMota ? ` ${modeloMota}` : ''} • ~{autonomiaDepositoKm} km
                    </div>
                  </div>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${abaAtivaEfetiva === 'mota' ? 'text-amber-400' : 'text-slate-600'}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setAbaConfigAberta('condutor')}
                  className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                    abaAtivaEfetiva === 'condutor'
                      ? 'bg-sky-500/20 border-sky-400 text-white shadow'
                      : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800/70'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/50 flex items-center justify-center shrink-0">
                    <User className="w-4 h-4 text-sky-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold truncate">Condutor</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {PERFIS_CONDUTOR_CONFIG[perfilCondutor].icone} {PERFIS_CONDUTOR_CONFIG[perfilCondutor].nome} • Radar +{excessoVelocidade} km/h
                    </div>
                  </div>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${abaAtivaEfetiva === 'condutor' ? 'text-sky-400' : 'text-slate-600'}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setAbaConfigAberta('aplicacao')}
                  className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                    abaAtivaEfetiva === 'aplicacao'
                      ? 'bg-purple-500/20 border-purple-400 text-white shadow'
                      : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800/70'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-purple-500/20 border border-purple-400/50 flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4 text-purple-300" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold truncate">Aplicação</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {mapaModo3D ? '3D' : '2D'} • Voz • API Keys • Reset
                    </div>
                  </div>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${abaAtivaEfetiva === 'aplicacao' ? 'text-purple-300' : 'text-slate-600'}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setAbaConfigAberta('mapas')}
                  className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                    abaAtivaEfetiva === 'mapas'
                      ? 'bg-emerald-500/20 border-emerald-400 text-white shadow'
                      : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800/70'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
                    <MapIcon className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold flex items-center gap-1.5">
                      <span>Mapas Offline</span>
                      {regioesOffline.length > 0 && (
                        <span className="text-[9px] font-black px-1.5 py-0.2 rounded-full bg-emerald-500/25 text-emerald-300">
                          {regioesOffline.length}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {regioesOffline.length > 0
                        ? regioesOffline.map((r) => r.nomeRegiao).join(', ')
                        : 'Pacotes .PMTiles'}
                    </div>
                  </div>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${abaAtivaEfetiva === 'mapas' ? 'text-emerald-400' : 'text-slate-600'}`} />
                </button>
              </div>

              {/* Botões Guardar / Cancelar sempre visíveis no fundo da coluna esquerda */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmarResetTotal(false);
                    setEcraAtivo('home');
                  }}
                  className="py-2.5 px-3 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="py-2.5 px-3 rounded-xl text-xs font-extrabold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-lg"
                >
                  Guardar (v2.8.6)
                </button>
              </div>
            </div>

            {/* Coluna Direita (Painel de Detalhes da Aba Ativa) */}
            <div className="col-span-7 bg-slate-950/75 border border-slate-800 rounded-2xl p-3 max-h-[76vh] overflow-y-auto">
              {abaAtivaEfetiva === 'mota' && renderConteudoMota()}
              {abaAtivaEfetiva === 'condutor' && renderConteudoCondutor()}
              {abaAtivaEfetiva === 'aplicacao' && renderConteudoAplicacao()}
              {abaAtivaEfetiva === 'mapas' && renderConteudoMapas()}
            </div>
          </div>
        </form>
      </div>
    );
  }

  // ============================================================================
  // DADOS DA MANOBRA ATIVA E PROGRESSO DA VIAGEM
  // ============================================================================

  const emExcesso = velocidadeAtualKmh > limiteVia + excessoVelocidade;
  const climaAtual = decisaoIA?.clima_rota_escolhida?.[0];

  const percentagemConcluida =
    passosLista.length > 1
      ? Math.min(100, Math.round((indicePassoAtivo / (passosLista.length - 1)) * 100))
      : 0;

  const isRotundaAtual = isManobraRotunda(passoAtual?.tipoManobra, passoAtual?.modificador);
  const etiquetaSaidaRotunda =
    isRotundaAtual && typeof passoAtual?.saidaRotunda === 'number' && passoAtual.saidaRotunda > 0
      ? `${passoAtual.saidaRotunda}.ª SAÍDA`
      : isRotundaAtual
      ? 'ROTUNDA'
      : null;

  const distanciaExibidaMetros = Math.max(
    0,
    Math.round(
      distanciaAteManobraMetros !== null && Number.isFinite(distanciaAteManobraMetros)
        ? distanciaAteManobraMetros
        : passoAtual?.distanciaMetros ?? 0
    )
  );
  const distanciaExibidaTexto = formatarDistanciaNatural(distanciaExibidaMetros);

  const horaChegadaPrevista = rotaSelecionada
    ? new Date(Date.now() + rotaSelecionada.tempoEstimadoMin * 60_000).toLocaleTimeString('pt-PT', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '--:--';

  const lerAlertasVoz = () => {
    const viaAnterior =
      indicePassoAtivo > 0
        ? passosLista[indicePassoAtivo - 1]?.rua
        : infoViaLivre?.nomeVia;
    const omitirVia =
      !passoAtual?.rua ||
      passoAtual.rua === 'Via sem nome' ||
      saoMesmaVia(passoAtual.rua, viaAnterior);
    const msgManobra = passoAtual
      ? `Em ${formatarDistanciaVoz(distanciaExibidaMetros)}, ${passoAtual.instrucao}${
          omitirVia ? '' : ` na ${passoAtual.rua}`
        }.`
      : '';
    const msgRad =
      rotaSelecionada && rotaSelecionada.radaresRota.length > 0
        ? `${rotaSelecionada.radaresRota.length} radares detetados no trajeto.`
        : '';
    const msgPn =
      rotaSelecionada && rotaSelecionada.pontosNegrosRota.length > 0
        ? `Atenção a ${rotaSelecionada.pontosNegrosRota.length} pontos negros ANSR.`
        : '';
    const msgClima = climaAtual
      ? `Temperatura ${climaAtual.temperaturaC} graus, vento ${climaAtual.ventoKmh} quilómetros por hora.`
      : '';
    falarTexto(`${msgManobra} ${msgRad} ${msgPn} ${msgClima}`);
  };

  const avancarProximoPasso = () => {
    if (passosLista.length === 0) return;
    const proxIdx = (indicePassoAtivo + 1) % passosLista.length;
    setIndicePassoAtivo(proxIdx);
    setDistanciaAteManobraMetros(null);
    const p = passosLista[proxIdx];
    if (p) {
      const viaPrev = proxIdx > 0 ? passosLista[proxIdx - 1]?.rua : infoViaLivre?.nomeVia;
      const omitirVia =
        !p.rua || p.rua === 'Via sem nome' || saoMesmaVia(p.rua, viaPrev);
      falarTexto(
        `Em ${formatarDistanciaVoz(p.distanciaMetros)}, ${p.instrucao}${
          omitirVia ? '' : ` na ${p.rua}`
        }.`
      );
      if (Array.isArray(p.coordenada) && p.coordenada.length >= 2) {
        setSeguirMotoNoMapa(false);
        setManobraFocadaMapa({
          lat: p.coordenada[0],
          lng: p.coordenada[1],
          instrucao: p.instrucao,
          trigger: Date.now(),
        });
      }
    }
  };

  // ============================================================================
  // ECRÃ 4A: MODO MINIMALISTA TURN-BY-TURN (OLED PRETO OU LCD DIA INVERTIDO)
  // ============================================================================
  if ((emNavegacao || modoConducaoLivre) && modoMinimalistaPreto && (rotaSelecionada || modoConducaoLivre)) {
    const inv = ecraPretoInvertido;
    const corDestaqueHex = inv ? '#09090b' : paletaEcraPreto.hex;
    const corDestaqueTextCls = inv ? 'text-zinc-950' : paletaEcraPreto.textCls;
    const corDestaqueBorderCls = inv ? 'border-zinc-900' : paletaEcraPreto.borderCls;

    const alternarInversaoSolar = (e: React.MouseEvent) => {
      e.stopPropagation();
      setEcraPretoInvertido((prev) => {
        const next = !prev;
        localStorage.setItem('motoatlas_ecra_preto_invertido', String(next));
        return next;
      });
    };

    const totalAlertasOled =
      (radarProximo ? 1 : 0) +
      (incidenteProximo ? 1 : 0) +
      (pontoNegroProximo ? 1 : 0);

    const renderPainelAlertasExpandido = () => {
      if (totalAlertasOled === 0 || !alertaEcraPretoExpandido) return null;
      return (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setAlertaEcraPretoExpandido(false);
          }}
          className="space-y-1.5 cursor-pointer z-30"
        >
          {incidenteProximo && (
            <div
              className={`border-2 rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 ${
                inv
                  ? 'bg-orange-100 border-orange-600 text-zinc-950'
                  : 'bg-orange-950/95 border-orange-400 text-white'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-xl shrink-0">🚧</span>
                <div className="min-w-0">
                  <div
                    className={`text-xs font-black uppercase truncate ${
                      inv ? 'text-orange-900' : 'text-orange-300'
                    }`}
                  >
                    {incidenteProximo.incidente.titulo} ({incidenteProximo.incidente.via}) • A {incidenteProximo.distanciaMetros} m
                  </div>
                  <div className="text-[11px] font-bold truncate">
                    {incidenteProximo.incidente.descricao}
                  </div>
                </div>
              </div>
              <span
                className={`text-[10px] font-black uppercase shrink-0 ${
                  inv ? 'text-orange-900' : 'text-orange-300'
                }`}
              >
                ✕
              </span>
            </div>
          )}

          {radarProximo && (
            <div
              className={`border-2 rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 ${
                inv
                  ? emExcesso
                    ? 'bg-rose-100 border-rose-700 text-zinc-950'
                    : 'bg-amber-100 border-amber-700 text-zinc-950'
                  : emExcesso
                  ? 'bg-rose-950 border-rose-500 text-white'
                  : 'bg-amber-950/95 border-amber-400 text-white'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Camera className={`w-6 h-6 shrink-0 ${inv ? 'text-amber-800' : 'text-amber-300'}`} />
                <div className="min-w-0">
                  <div
                    className={`text-xs font-black uppercase truncate ${
                      inv ? 'text-amber-900' : 'text-amber-300'
                    }`}
                  >
                    📷 RADAR ({radarProximo.radar.via}) • A {radarProximo.distanciaMetros} m • LIMITE {radarProximo.radar.limiteKmh} KM/H
                  </div>
                  <div className="text-[11px] font-bold truncate">{radarProximo.radar.local}</div>
                </div>
              </div>
              <span
                className={`text-[10px] font-black uppercase shrink-0 ${
                  inv ? 'text-amber-900' : 'text-amber-300'
                }`}
              >
                ✕
              </span>
            </div>
          )}

          {pontoNegroProximo && (
            <div
              className={`border-2 rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 ${
                inv
                  ? 'bg-rose-100 border-rose-700 text-zinc-950'
                  : 'bg-rose-950/95 border-rose-500 text-white'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldAlert className={`w-6 h-6 shrink-0 ${inv ? 'text-rose-700' : 'text-rose-400'}`} />
                <div className="min-w-0">
                  <div
                    className={`text-xs font-black uppercase truncate ${
                      inv ? 'text-rose-900' : 'text-rose-300'
                    }`}
                  >
                    ⚠️ PONTO NEGRO ANSR ({pontoNegroProximo.ponto.via}) • A {pontoNegroProximo.distanciaMetros} m
                  </div>
                  <div className="text-[11px] font-bold truncate">
                    {pontoNegroProximo.ponto.zona} — {pontoNegroProximo.ponto.riscoMotociclistas}
                  </div>
                </div>
              </div>
              <span
                className={`text-[10px] font-black uppercase shrink-0 ${
                  inv ? 'text-rose-900' : 'text-rose-300'
                }`}
              >
                ✕
              </span>
            </div>
          )}
        </div>
      );
    };

    return (
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onClick={() => setModoMinimalistaPreto(false)}
        className={`fixed inset-0 z-[5000] px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col justify-between overflow-hidden select-none cursor-pointer transition-colors duration-200 ${
          inv ? 'bg-[#e7ebe4] text-zinc-950' : 'bg-black text-white'
        }`}
      >
        {/* ================================================================= */}
        {/* 1. TOPO: DESTINO / VIA + PROGRESSO + BOTÃO INVERTER SOL + COCKPIT */}
        {/* ================================================================= */}
        <div className="space-y-1.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <MotoBrandLogo marcaId={marcaMotaId} size="sm" />
              <span
                className={`text-xs sm:text-sm font-black uppercase tracking-wider truncate ${
                  inv ? 'text-zinc-900' : 'text-amber-400'
                }`}
              >
                {modoConducaoLivre ? infoViaLivre?.nomeVia || 'Condução Livre' : destino?.nome}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {altitudeGpsMetros !== null && (
                <div
                  className={`hidden sm:flex items-center gap-1 px-2 py-1 rounded-xl border text-xs font-extrabold ${
                    inv
                      ? 'bg-[#dce2d8] border-zinc-400 text-zinc-900'
                      : 'border-zinc-800 text-zinc-300'
                  }`}
                >
                  <Mountain className={`w-3.5 h-3.5 ${inv ? 'text-zinc-800' : 'text-sky-400'}`} />
                  <span>{altitudeGpsMetros}m</span>
                </div>
              )}

              <button
                type="button"
                onClick={alternarInversaoSolar}
                title={inv ? 'Mudar para Fundo Preto OLED (Noite)' : 'Inverter Cores para Sol Intenso (LCD Honda)'}
                className={`h-9 px-3 rounded-xl border-2 text-xs font-black flex items-center gap-1.5 active:scale-95 transition-transform ${
                  inv
                    ? 'bg-zinc-900 border-zinc-950 text-amber-300 shadow-sm'
                    : 'bg-zinc-900 border-amber-400/70 text-amber-300'
                }`}
              >
                {inv ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                <span>{inv ? 'Noite OLED' : 'Sol / LCD'}</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setModoMinimalistaPreto(false);
                }}
                className={`h-9 px-3 rounded-xl border text-xs font-black flex items-center gap-1.5 ${
                  inv
                    ? 'bg-[#d5dcd0] border-zinc-400 text-zinc-950'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-200'
                }`}
              >
                <Layers className={`w-4 h-4 ${inv ? 'text-zinc-900' : 'text-sky-400'}`} />
                <span>Cockpit + Mapa</span>
              </button>
            </div>
          </div>

          <div
            className={`w-full h-1.5 rounded-full overflow-hidden ${
              inv ? 'bg-zinc-400/60' : 'bg-zinc-900'
            }`}
          >
            <div
              className={`h-full transition-all duration-500 ${
                inv ? 'bg-zinc-900' : 'bg-gradient-to-r from-sky-500 to-emerald-400'
              }`}
              style={{ width: `${percentagemConcluida}%` }}
            />
          </div>
        </div>

        {/* Cartão expansível de alertas no topo quando clicado no triângulo */}
        {renderPainelAlertasExpandido()}

        {/* ================================================================= */}
        {/* 2A. MODO VERTICAL (PORTRAIT) — ZERO DISTRAÇÕES                    */}
        {/* ================================================================= */}
        <div className="landscape:hidden flex-1 min-h-0 flex flex-col justify-between py-1.5">
          {/* Velocímetro Gigante + Triângulo Amarelo + Limite */}
          <div className="flex items-center justify-between gap-2.5 shrink-0">
            <div
              className={`flex items-baseline gap-2 px-4 py-2 rounded-2xl border-[3px] ${
                emExcesso
                  ? inv
                    ? 'border-rose-700 bg-rose-200 text-rose-900 animate-pulse'
                    : 'border-rose-500 bg-rose-950/60 text-rose-400 animate-pulse'
                  : inv
                  ? 'border-zinc-900 bg-[#dfe4db] text-zinc-950'
                  : 'border-zinc-700 bg-zinc-950 text-white'
              }`}
            >
              <span className="text-[72px] font-black tracking-tighter leading-none">
                {velocidadeAtualKmh}
              </span>
              <span
                className={`text-xs font-black uppercase ${
                  inv ? 'text-zinc-700' : 'text-zinc-400'
                }`}
              >
                KM/H
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              {totalAlertasOled > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setAlertaEcraPretoExpandido((prev) => !prev);
                  }}
                  title="Toque para expandir ou recolher os avisos de via/radar"
                  className={`relative h-16 px-3.5 rounded-2xl border-[3px] flex items-center justify-center gap-1 transition-all active:scale-95 ${
                    inv
                      ? alertaEcraPretoExpandido
                        ? 'bg-zinc-950 border-zinc-950 text-amber-300'
                        : 'bg-amber-300 border-zinc-950 text-zinc-950 animate-pulse'
                      : alertaEcraPretoExpandido
                      ? 'bg-amber-400 border-white text-black shadow-[0_0_20px_rgba(251,191,36,0.65)]'
                      : 'bg-amber-500/20 border-amber-400 text-amber-300 animate-pulse'
                  }`}
                >
                  <AlertTriangle className="w-8 h-8 stroke-[2.8]" />
                  {totalAlertasOled > 1 && (
                    <span
                      className={`text-xs font-black px-1.5 py-0.5 rounded-full ${
                        inv ? 'bg-zinc-950 text-amber-300' : 'bg-black text-amber-300'
                      }`}
                    >
                      {totalAlertasOled}
                    </span>
                  )}
                </button>
              )}

              <div className="w-16 h-16 rounded-full bg-white border-[5px] border-rose-600 flex items-center justify-center shadow-lg shrink-0">
                <span className="text-2xl font-black text-black leading-none">{limiteVia}</span>
              </div>
            </div>
          </div>

          {/* Bloco Central: [Mini Próxima Curva por cima] + [Símbolo Principal] + [Distância] + [Via a seguir por baixo] */}
          <div className="flex flex-col items-center justify-center gap-2.5 my-auto">
            {/* Mini-cartão superior: próxima curva logo após a manobra atual (ex.: saída da rotunda) */}
            {!modoConducaoLivre && proximoPasso && (
              <div
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-2xl border-2 ${
                  inv
                    ? 'bg-[#dfe4db] border-zinc-800 text-zinc-950'
                    : 'bg-zinc-950 border-zinc-700 text-zinc-200'
                }`}
              >
                <div className="w-7 h-7 flex items-center justify-center shrink-0">
                  <ManeuverArrow
                    tipoManobra={proximoPasso.tipoManobra}
                    modificador={proximoPasso.modificador}
                    saidaRotunda={proximoPasso.saidaRotunda}
                        anguloSaidaRotunda={proximoPasso.anguloSaidaRotunda}
                    strokeWidth={3.2}
                    corDestaqueRotunda={corDestaqueHex}
                    invertido={inv}
                    className={`w-6 h-6 ${corDestaqueTextCls}`}
                  />
                </div>
                <span className="text-xs font-black tracking-tight opacity-85">
                  +{formatarDistanciaNatural(proximoPasso.distanciaMetros)}
                </span>
              </div>
            )}

            {/* Símbolo Principal da Manobra / Rotunda */}
            <div
              className={`w-44 h-44 rounded-3xl border-[3px] ${corDestaqueBorderCls} flex items-center justify-center shrink-0 p-3 ${
                inv
                  ? 'bg-[#dfe4db] shadow-inner'
                  : 'bg-zinc-950 shadow-[0_0_28px_rgba(255,255,255,0.1)]'
              }`}
            >
              <ManeuverArrow
                tipoManobra={passoAtual?.tipoManobra}
                modificador={passoAtual?.modificador}
                saidaRotunda={passoAtual?.saidaRotunda}
                        anguloSaidaRotunda={passoAtual?.anguloSaidaRotunda}
                strokeWidth={4.2}
                corDestaqueRotunda={corDestaqueHex}
                invertido={inv}
                className={`w-36 h-36 ${corDestaqueTextCls}`}
              />
            </div>

            {/* Distância & Instrução Direta */}
            <div className="text-center space-y-1 max-w-xl">
              <div className="flex flex-wrap items-center justify-center gap-3">
                <span
                  className={`text-6xl font-black tracking-tight ${corDestaqueTextCls} leading-none`}
                >
                  {passoAtual ? distanciaExibidaTexto : 'Em rota'}
                </span>
                {etiquetaSaidaRotunda && (
                  <span
                    style={{ backgroundColor: corDestaqueHex }}
                    className={`text-lg font-black px-3.5 py-1 rounded-2xl shadow-lg ${
                      inv ? 'text-white' : 'text-black'
                    }`}
                  >
                    {etiquetaSaidaRotunda}
                  </span>
                )}
              </div>
              <div
                className={`text-2xl font-black leading-tight ${
                  inv ? 'text-zinc-950' : 'text-white'
                }`}
              >
                {modoConducaoLivre
                  ? infoViaLivre?.nomeVia || 'Condução Livre Ativa'
                  : passoAtual?.instrucao || 'Seguir o trajeto'}
              </div>
              <div className={`text-base font-extrabold ${inv ? 'text-zinc-700' : 'text-zinc-300'}`}>
                {modoConducaoLivre
                  ? `Rumo ${grausParaPontoCardeal(headingGpsGraus)} (${headingGpsGraus}°) • ${kmSessaoLivre.toFixed(1)} km`
                  : passoAtual?.rua || rotaSelecionada?.resumo}
              </div>
            </div>

            {/* Via / Faixa a seguir por baixo do símbolo */}
            {!modoConducaoLivre && passoAtual?.faixas && passoAtual.faixas.length > 1 && (
              <div className="pt-1">
                <LaneGuidanceBar faixas={passoAtual.faixas} grande corAtivaHex={corDestaqueHex} invertido={inv} />
              </div>
            )}
          </div>

          <div className="h-1 shrink-0" />
        </div>

        {/* ================================================================= */}
        {/* 2B. MODO HORIZONTAL (LANDSCAPE) DIVIDIDO EM 2 METADES:            */}
        {/*     - ESQUERDA: [Mini Próxima Curva] + [Rotunda/Seta] + [Via]     */}
        {/*     - DIREITA: Velocímetro Gigante em cima + Limite & Avisos baixo*/}
        {/* ================================================================= */}
        <div className="hidden landscape:grid landscape:grid-cols-2 landscape:gap-4 flex-1 min-h-0 py-1">
          {/* METADE ESQUERDA: INDICAÇÕES DE MANOBRA LIMPA E SEM RODAPÉ */}
          <div
            className={`flex flex-col items-center justify-center text-center border-2 rounded-3xl px-3 py-1.5 min-h-0 gap-1.5 ${
              inv
                ? 'bg-[#dfe4db] border-zinc-400'
                : 'bg-zinc-950/65 border-zinc-900'
            }`}
          >
            {/* Mini-indicador superior da curva seguinte (ex.: logo após sair da rotunda) */}
            {!modoConducaoLivre && proximoPasso && (
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xl border ${
                  inv
                    ? 'bg-[#e7ebe4] border-zinc-800 text-zinc-950'
                    : 'bg-black border-zinc-700 text-zinc-200'
                }`}
              >
                <div className="w-5 h-5 flex items-center justify-center shrink-0">
                  <ManeuverArrow
                    tipoManobra={proximoPasso.tipoManobra}
                    modificador={proximoPasso.modificador}
                    saidaRotunda={proximoPasso.saidaRotunda}
                        anguloSaidaRotunda={proximoPasso.anguloSaidaRotunda}
                    strokeWidth={3.2}
                    corDestaqueRotunda={corDestaqueHex}
                    invertido={inv}
                    className={`w-4 h-4 ${corDestaqueTextCls}`}
                  />
                </div>
                <span className="text-[11px] font-black tracking-tight opacity-85">
                  +{formatarDistanciaNatural(proximoPasso.distanciaMetros)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-center gap-3.5">
              <div
                className={`w-28 h-28 rounded-3xl border-[3px] ${corDestaqueBorderCls} flex items-center justify-center shrink-0 p-2 ${
                  inv ? 'bg-[#e7ebe4]' : 'bg-black'
                }`}
              >
                <ManeuverArrow
                  tipoManobra={passoAtual?.tipoManobra}
                  modificador={passoAtual?.modificador}
                  saidaRotunda={passoAtual?.saidaRotunda}
                        anguloSaidaRotunda={passoAtual?.anguloSaidaRotunda}
                  strokeWidth={4.2}
                  corDestaqueRotunda={corDestaqueHex}
                  invertido={inv}
                  className={`w-24 h-24 ${corDestaqueTextCls}`}
                />
              </div>

              <div className="flex flex-col items-start">
                <span
                  className={`${distanciaExibidaMetros >= 1000 ? 'text-3xl sm:text-4xl' : 'text-5xl'} font-black tracking-tight ${corDestaqueTextCls} leading-none`}
                >
                  {passoAtual ? distanciaExibidaTexto : 'Em rota'}
                </span>
                {etiquetaSaidaRotunda && (
                  <span
                    style={{ backgroundColor: corDestaqueHex }}
                    className={`mt-1 text-sm font-black px-2.5 py-0.5 rounded-xl ${
                      inv ? 'text-white' : 'text-black'
                    }`}
                  >
                    {etiquetaSaidaRotunda}
                  </span>
                )}
              </div>
            </div>

            <div
              className={`text-base font-black leading-tight line-clamp-1 max-w-full ${
                inv ? 'text-zinc-950' : 'text-white'
              }`}
            >
              {modoConducaoLivre
                ? infoViaLivre?.nomeVia || 'Condução Livre Ativa'
                : passoAtual?.instrucao || 'Seguir o trajeto'}
            </div>

            {/* Via / Faixa recomendada bem visível por baixo */}
            {!modoConducaoLivre && passoAtual?.faixas && passoAtual.faixas.length > 1 ? (
              <LaneGuidanceBar faixas={passoAtual.faixas} corAtivaHex={corDestaqueHex} invertido={inv} />
            ) : (
              <div
                className={`text-xs font-extrabold truncate max-w-full ${
                  inv ? 'text-zinc-700' : 'text-zinc-300'
                }`}
              >
                {modoConducaoLivre
                  ? `Rumo ${grausParaPontoCardeal(headingGpsGraus)} (${headingGpsGraus}°) • ${kmSessaoLivre.toFixed(1)} km`
                  : passoAtual?.rua || rotaSelecionada?.resumo}
              </div>
            )}
          </div>

          {/* METADE DIREITA: VELOCÍMETRO GIGANTE + LIMITE & TRIÂNGULO CLICÁVEL POR BAIXO */}
          <div
            className={`flex flex-col items-center justify-between border-2 rounded-3xl px-4 py-2.5 min-h-0 ${
              inv
                ? 'bg-[#dfe4db] border-zinc-400'
                : 'bg-zinc-950/65 border-zinc-900'
            }`}
          >
            <div
              className={`w-full flex-1 flex items-baseline justify-center gap-2 rounded-2xl border-[3px] px-4 py-1 ${
                emExcesso
                  ? inv
                    ? 'border-rose-700 bg-rose-200 text-rose-900 animate-pulse'
                    : 'border-rose-500 bg-rose-950/60 text-rose-400 animate-pulse'
                  : inv
                  ? 'border-zinc-900 bg-[#e7ebe4] text-zinc-950'
                  : 'border-zinc-700 bg-black text-white'
              }`}
            >
              <span className="text-[84px] font-black tracking-tighter leading-none my-auto">
                {velocidadeAtualKmh}
              </span>
              <span
                className={`text-sm font-black uppercase ${
                  inv ? 'text-zinc-700' : 'text-zinc-400'
                }`}
              >
                KM/H
              </span>
            </div>

            <div className="w-full flex items-center justify-center gap-3 pt-2 shrink-0">
              <div className="w-16 h-16 rounded-full bg-white border-[5px] border-rose-600 flex items-center justify-center shadow-lg shrink-0">
                <span className="text-2xl font-black text-black leading-none">{limiteVia}</span>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  alternarSilenciarAlertas();
                }}
                title={vozAtiva ? 'Silenciar alertas por voz' : 'Ativar alertas por voz'}
                className={`h-16 px-4 rounded-2xl border-[3px] flex items-center justify-center gap-2 font-black text-sm uppercase tracking-wide transition-all active:scale-95 shrink-0 ${
                  !vozAtiva
                    ? inv
                      ? 'bg-rose-600 border-zinc-950 text-white shadow-lg'
                      : 'bg-rose-600/90 border-rose-300 text-white shadow-[0_0_20px_rgba(244,63,94,0.55)]'
                    : inv
                    ? 'bg-[#e7ebe4] border-zinc-900 text-zinc-950'
                    : 'bg-zinc-900 border-zinc-600 text-zinc-100'
                }`}
              >
                {vozAtiva ? (
                  <>
                    <Volume2 className="w-7 h-7 text-emerald-400 shrink-0" />
                    <span>Voz</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-7 h-7 text-white shrink-0" />
                    <span>Mudo</span>
                  </>
                )}
              </button>

              {totalAlertasOled > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setAlertaEcraPretoExpandido((prev) => !prev);
                  }}
                  title="Toque para expandir ou recolher os avisos de via/radar"
                  className={`h-16 px-4 rounded-2xl border-[3px] flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
                    inv
                      ? alertaEcraPretoExpandido
                        ? 'bg-zinc-950 border-zinc-950 text-amber-300'
                        : 'bg-amber-300 border-zinc-950 text-zinc-950 animate-pulse'
                      : alertaEcraPretoExpandido
                      ? 'bg-amber-400 border-white text-black shadow-[0_0_20px_rgba(251,191,36,0.65)]'
                      : 'bg-amber-500/20 border-amber-400 text-amber-300 animate-pulse'
                  }`}
                >
                  <AlertTriangle className="w-8 h-8 stroke-[2.8]" />
                  {totalAlertasOled > 1 && (
                    <span
                      className={`text-xs font-black px-1.5 py-0.5 rounded-full ${
                        inv ? 'bg-zinc-950 text-amber-300' : 'bg-black text-amber-300'
                      }`}
                    >
                      {totalAlertasOled}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // ECRÃ 4B: COCKPIT FIXO + MAPA SEMPRE VISÍVEL (SPLIT-SCREEN LANDSCAPE)
  // ============================================================================
  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="fixed inset-0 w-screen h-screen bg-slate-950 flex flex-col sm:flex-row overflow-hidden select-none"
    >
      {!soMapaExpandido && (
        <aside className="w-full sm:w-[48%] md:w-[46%] max-h-[54vh] sm:max-h-full sm:h-full bg-slate-900 border-b-2 sm:border-b-0 sm:border-r-2 border-slate-700 flex flex-col z-20 overflow-y-auto overscroll-contain touch-pan-y">
          <div className="p-2 bg-slate-950/95 border-b border-slate-800 flex items-center justify-between gap-1.5 shrink-0">
            <button
              onClick={() => {
                if (emNavegacao || modoConducaoLivre) finalizarEGuardarTelemetria();
                setEmNavegacao(false);
                setModoConducaoLivre(false);
                setEcraAtivo('home');
              }}
              className="h-10 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-extrabold text-xs flex items-center gap-1"
            >
              <ArrowLeft className="w-4 h-4 text-amber-400" />
              <span>Início</span>
            </button>

            <div className="min-w-0 flex-1 text-center">
              <div className="text-[11px] font-extrabold uppercase text-amber-400 truncate">
                {modoConducaoLivre
                  ? infoViaLivre?.nomeVia || 'Condução Livre'
                  : destino?.nome || 'Toca no mapa'}
              </div>
              <div className="flex items-center justify-center gap-2 text-[9px] font-bold leading-none">
                {wakeLockAtivo && (emNavegacao || modoConducaoLivre) && (
                  <span className="text-emerald-400">● Ecrã Ativo</span>
                )}
                {(emNavegacao || modoConducaoLivre) && (
                  <span className="text-rose-400 flex items-center gap-0.5">
                    <Radio className="w-2.5 h-2.5 animate-pulse" /> REC GPX
                  </span>
                )}
                {altitudeGpsMetros !== null && (
                  <span className="text-sky-300">{altitudeGpsMetros}m alt</span>
                )}
              </div>
            </div>

            {!modoConducaoLivre && !emNavegacao && destino && (() => {
              const jaGuardado = locaisSalvos.some(
                (l) =>
                  Math.abs(l.lat - destino.lat) < 0.0008 &&
                  Math.abs(l.lng - destino.lng) < 0.0008
              );
              return (
                <button
                  type="button"
                  onClick={() => {
                    if (jaGuardado) {
                      setLocaisSalvos((prev) =>
                        prev.filter(
                          (l) =>
                            !(
                              Math.abs(l.lat - destino.lat) < 0.0008 &&
                              Math.abs(l.lng - destino.lng) < 0.0008
                            )
                        )
                      );
                      setModalSalvarAtalhoDestino(false);
                    } else {
                      setNomeAtalhoDestino(destino.nome);
                      setModalSalvarAtalhoDestino((v) => !v);
                    }
                  }}
                  title={jaGuardado ? 'Remover dos atalhos rápidos' : 'Guardar este destino como atalho rápido'}
                  className={`h-10 px-2.5 rounded-xl font-extrabold text-xs border flex items-center gap-1 shrink-0 transition-colors ${
                    jaGuardado
                      ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${jaGuardado ? 'fill-amber-400 text-amber-400' : 'text-amber-300'}`} />
                  <span className="hidden sm:inline">{jaGuardado ? 'Atalho' : 'Guardar'}</span>
                </button>
              );
            })()}

            <button
              onClick={() => {
                if (emNavegacao || modoConducaoLivre) finalizarEGuardarTelemetria();
                setEmNavegacao(false);
                setModoConducaoLivre(false);
                setEcraAtivo('pesquisa_ab');
              }}
              className="h-10 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs border border-slate-600"
            >
              {modoConducaoLivre ? 'Destino' : 'Alterar'}
            </button>

            <button
              onClick={handleEncerrarApp}
              title="Encerrar App"
              className="h-10 px-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs flex items-center gap-1"
            >
              <Power className="w-3.5 h-3.5" />
              <span>Sair</span>
            </button>
          </div>

          {/* Barra de confirmação rápida para criar atalho do destino verificado no mapa */}
          {modalSalvarAtalhoDestino && destino && !modoConducaoLivre && !emNavegacao && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const nomeFinal = nomeAtalhoDestino.trim() || destino.nome;
                const novoAtalho: LocalPonto = {
                  ...destino,
                  nome: nomeFinal,
                  subtitulo: destino.subtitulo || `${destino.lat.toFixed(4)}, ${destino.lng.toFixed(4)}`,
                };
                setLocaisSalvos((prev) => [novoAtalho, ...prev]);
                setModalSalvarAtalhoDestino(false);
              }}
              className="mx-2.5 mt-2 bg-amber-950/90 border-2 border-amber-400/80 rounded-2xl p-2 flex items-center gap-2 shrink-0"
            >
              <Star className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0" />
              <input
                type="text"
                value={nomeAtalhoDestino}
                onChange={(e) => setNomeAtalhoDestino(e.target.value)}
                placeholder="Nome do atalho (ex: Casa, Trabalho...)"
                className="flex-1 min-w-0 !min-h-[38px] !py-1.5 !px-2.5 !text-xs rounded-xl"
              />
              <button
                type="submit"
                className="h-9 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shrink-0"
              >
                Criar Atalho
              </button>
              <button
                type="button"
                onClick={() => setModalSalvarAtalhoDestino(false)}
                className="h-9 px-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold shrink-0"
              >
                ✕
              </button>
            </form>
          )}

          {/* Barra de Progresso Visual da Viagem */}
          {emNavegacao && rotaSelecionada && (
            <div className="w-full h-1.5 bg-slate-950 shrink-0">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-500"
                style={{ width: `${percentagemConcluida}%` }}
              />
            </div>
          )}

          {aRecalcularRota && (
            <div className="mx-2.5 mt-2 bg-amber-500/20 border border-amber-400 rounded-xl px-3 py-1.5 flex items-center gap-2 text-xs font-extrabold text-amber-200 animate-pulse shrink-0">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Fora da rota • A recalcular novo trajeto...</span>
            </div>
          )}

          {(() => {
            const totalAlertasCockpit =
              (radarProximo ? 1 : 0) +
              (incidenteProximo ? 1 : 0) +
              (pontoNegroProximo ? 1 : 0);

            if (totalAlertasCockpit === 0) return null;

            const resumoCurto = incidenteProximo
              ? `${incidenteProximo.incidente.titulo} • ${incidenteProximo.distanciaMetros} m`
              : radarProximo
              ? `Radar ${radarProximo.radar.limiteKmh} km/h • ${radarProximo.distanciaMetros} m`
              : pontoNegroProximo
              ? `Ponto Negro ANSR • ${pontoNegroProximo.distanciaMetros} m`
              : 'Aviso ativo';

            return (
              <div className="mx-2.5 mt-1.5 shrink-0">
                {!alertaCockpitExpandido ? (
                  <button
                    type="button"
                    onClick={() => setAlertaCockpitExpandido(true)}
                    title="Toque para expandir o aviso"
                    className="w-full bg-amber-500/20 hover:bg-amber-500/30 border-2 border-amber-400 rounded-xl px-3 py-1.5 flex items-center justify-between gap-2 animate-pulse transition-all"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 stroke-[2.6]" />
                      <span className="text-xs font-black uppercase text-amber-200 truncate">
                        {resumoCurto}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {totalAlertasCockpit > 1 && (
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-amber-400 text-black">
                          +{totalAlertasCockpit - 1}
                        </span>
                      )}
                      <span className="text-[10px] font-extrabold uppercase text-amber-300">
                        Ver
                      </span>
                    </div>
                  </button>
                ) : (
                  <div
                    onClick={() => setAlertaCockpitExpandido(false)}
                    className="space-y-1.5 cursor-pointer"
                  >
                    {incidenteProximo && (
                      <div className="bg-orange-950/95 border-2 border-orange-400 rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-xl shrink-0">🚧</span>
                          <div className="min-w-0">
                            <div className="text-xs font-black uppercase text-orange-300 truncate">
                              {incidenteProximo.incidente.titulo} ({incidenteProximo.incidente.via}) • A {incidenteProximo.distanciaMetros} m
                            </div>
                            <div className="text-[11px] text-white truncate">
                              {incidenteProximo.incidente.descricao}
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-black uppercase text-orange-300 shrink-0">
                          Recolher ✕
                        </span>
                      </div>
                    )}

                    {radarProximo && (
                      <div
                        className={`border-2 rounded-2xl px-3 py-2 flex items-center justify-between gap-2 ${
                          emExcesso
                            ? 'bg-rose-950 border-rose-500'
                            : 'bg-amber-950/95 border-amber-400'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Camera className="w-5 h-5 text-amber-300 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-black uppercase text-amber-300 truncate">
                              📷 RADAR ({radarProximo.radar.via}) • {radarProximo.distanciaMetros} m • {radarProximo.radar.limiteKmh} KM/H
                            </div>
                            <div className="text-[11px] text-white truncate">
                              {radarProximo.radar.local}
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-black uppercase text-amber-300 shrink-0">
                          Recolher ✕
                        </span>
                      </div>
                    )}

                    {pontoNegroProximo && (
                      <div className="bg-rose-950/95 border-2 border-rose-500 rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-black uppercase text-rose-300 truncate">
                              ⚠️ PONTO NEGRO ANSR ({pontoNegroProximo.ponto.via}) • {pontoNegroProximo.distanciaMetros} m
                            </div>
                            <div className="text-[11px] text-white truncate">
                              {pontoNegroProximo.ponto.riscoMotociclistas}
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-black uppercase text-rose-300 shrink-0">
                          Recolher ✕
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {modoConducaoLivre ? (
            <div className="p-2.5 flex-1 flex flex-col gap-2.5 overflow-y-auto touch-pan-y">
              {/* Cartão Principal da Estrada Atual + Botão Ecrã Preto */}
              <div
                className="bg-gradient-to-r from-amber-950/90 to-slate-800 border-2 border-amber-400/60 rounded-2xl p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                    <Bike className="w-3.5 h-3.5" />
                    <span>Via Atual (Condução Livre)</span>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setModoMinimalistaPreto(true);
                    }}
                    className="text-[10px] font-extrabold bg-black/80 hover:bg-black text-amber-300 px-2.5 py-1 rounded-full border border-amber-400/60 shrink-0 active:scale-95"
                  >
                    ⬛ Ecrã Preto
                  </button>
                </div>

                <div className="text-base sm:text-lg font-black text-white truncate">
                  {infoViaLivre?.nomeVia || 'A detetar via GPS...'}
                </div>

                <div className="flex items-center justify-between text-xs text-slate-300 pt-0.5">
                  <span className="flex items-center gap-1 font-bold text-sky-300">
                    <Mountain className="w-3.5 h-3.5" />
                    {altitudeGpsMetros !== null ? `${altitudeGpsMetros} m` : '-- m'}
                  </span>
                  <span className="flex items-center gap-1 font-bold text-emerald-300">
                    <Compass className="w-3.5 h-3.5" />
                    {grausParaPontoCardeal(headingGpsGraus)} ({headingGpsGraus}°)
                  </span>
                  <span className="font-extrabold text-amber-300">
                    {kmSessaoLivre.toFixed(1)} km
                  </span>
                </div>
              </div>

              {/* Velocímetro GPS Ampliado & Limite Real da Via */}
              <div className="grid grid-cols-5 gap-2">
                <div
                  className={`col-span-3 rounded-2xl px-3 py-2 border-2 flex items-center justify-between ${
                    emExcesso
                      ? 'bg-rose-950/90 border-rose-500 animate-pulse'
                      : 'bg-slate-950/95 border-emerald-400/70'
                  }`}
                >
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Velocidade GPS
                    </div>
                    <div className="flex items-baseline gap-1 mt-0.5">
                      <span
                        className={`text-4xl sm:text-5xl font-black leading-none tracking-tight ${
                          emExcesso ? 'text-rose-300' : 'text-white'
                        }`}
                      >
                        {velocidadeAtualKmh}
                      </span>
                      <span className="text-xs font-extrabold text-slate-400">KM/H</span>
                    </div>
                  </div>
                </div>

                <div className="col-span-2 bg-slate-950/95 border-2 border-slate-700 rounded-2xl p-2 flex flex-col items-center justify-center">
                  <div className="w-14 h-14 rounded-full bg-white border-[5px] border-rose-600 flex items-center justify-center shadow-md">
                    <span className="text-xl font-black text-slate-950 leading-none">
                      {limiteVia}
                    </span>
                  </div>
                  <span className="text-[10px] font-extrabold uppercase text-slate-400 mt-1">
                    {radarProximo ? 'Radar' : `Limite (+${excessoVelocidade})`}
                  </span>
                </div>
              </div>

              {/* Radar / Ponto Negro mais próximo num raio de 5 km */}
              <div className="bg-slate-800/90 border border-slate-700 rounded-2xl p-2.5">
                {alertaAreaMaisProximo ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-black uppercase truncate ${
                          alertaAreaMaisProximo.tipo === 'radar'
                            ? 'text-amber-300'
                            : 'text-rose-300'
                        }`}
                      >
                        {alertaAreaMaisProximo.tipo === 'radar' ? '📷' : '⚠️'}{' '}
                        {alertaAreaMaisProximo.titulo} ({alertaAreaMaisProximo.distM} m)
                      </div>
                      <div className="text-[11px] text-slate-200 truncate">
                        {alertaAreaMaisProximo.sub}
                      </div>
                    </div>
                    {alertaAreaMaisProximo.limite && (
                      <span className="bg-white text-black font-black text-xs px-2 py-1 rounded-full border-2 border-rose-600 shrink-0">
                        {alertaAreaMaisProximo.limite}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="text-xs font-bold text-emerald-300 text-center py-0.5">
                    ✓ Sem radares ou pontos negros num raio de 5 km
                  </div>
                )}
              </div>

              {/* Indicador em Tempo Real de Inclinação da Mota (Lean Angle) + Alerta >= 40° + Tara 0° */}
              <div
                className={`rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 border transition-colors ${
                  alertaInclinacaoAtivo && Math.abs(inclinacaoMotaGraus) >= limiarAlertaInclinacao
                    ? 'bg-rose-950/95 border-rose-500 animate-pulse'
                    : 'bg-slate-950/90 border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {alertaInclinacaoAtivo && Math.abs(inclinacaoMotaGraus) >= limiarAlertaInclinacao ? (
                    <span
                      aria-label="Alerta de inclinação"
                      className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-500 text-white text-xs font-black leading-none shrink-0"
                    >
                      !
                    </span>
                  ) : (
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      Inclinação:
                    </span>
                  )}
                  <span
                    className={`text-xs font-black ${
                      alertaInclinacaoAtivo && Math.abs(inclinacaoMotaGraus) >= limiarAlertaInclinacao
                        ? 'text-rose-200'
                        : 'text-amber-300'
                    }`}
                  >
                    {Math.abs(inclinacaoMotaGraus)}°{' '}
                    {inclinacaoMotaGraus < -1 ? 'ESQ' : inclinacaoMotaGraus > 1 ? 'DIR' : '0°'}
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 truncate">
                    (Máx {maxInclinacaoSessao.esq}°E / {maxInclinacaoSessao.dir}°D)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void ativarBussolaDispositivo();
                    calibrarZeroInclinacao();
                  }}
                  title="Definir posição atual da mota como 0°"
                  className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-extrabold text-sky-300 shrink-0"
                >
                  Zero 0°
                </button>
              </div>

              {/* Botões Rápidos com Luvas */}
              <div className={`grid ${radaresPessoais.length > 0 ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                <button
                  onClick={handleMarcarRadarPessoal}
                  className="bg-purple-950/90 hover:bg-purple-900 border border-purple-500 text-purple-200 font-extrabold text-xs py-2.5 rounded-xl flex items-center justify-center gap-1.5 min-h-[46px]"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>+Radar</span>
                </button>

                {radaresPessoais.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDesfazerUltimoRadarPessoal}
                    title="Remover o último radar ou ponto pessoal marcado"
                    className="bg-rose-950/90 hover:bg-rose-900 border border-rose-500/80 text-rose-200 font-extrabold text-xs py-2.5 rounded-xl flex items-center justify-center gap-1 min-h-[46px]"
                  >
                    <X className="w-4 h-4 shrink-0" />
                    <span>-Radar</span>
                  </button>
                )}

                <button
                  onClick={() => {
                    finalizarEGuardarTelemetria();
                    setModoConducaoLivre(false);
                    setEcraAtivo('home');
                  }}
                  className="bg-rose-600/90 hover:bg-rose-500 text-white font-extrabold text-xs py-2.5 rounded-xl min-h-[46px]"
                >
                  Terminar & Guardar GPX
                </button>
              </div>
            </div>
          ) : emNavegacao && rotaSelecionada ? (
            <div className="p-2.5 flex-1 flex flex-col gap-2.5 overflow-y-auto touch-pan-y">
              <div
                className="bg-gradient-to-r from-sky-900/90 to-slate-800 border-2 border-sky-400/60 rounded-2xl p-2.5 space-y-2"
              >
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl bg-sky-500/20 border border-sky-400 flex items-center justify-center shrink-0 p-1.5">
                    <ManeuverArrow
                      tipoManobra={passoAtual?.tipoManobra}
                      modificador={passoAtual?.modificador}
                      saidaRotunda={passoAtual?.saidaRotunda}
                        anguloSaidaRotunda={passoAtual?.anguloSaidaRotunda}
                      className="w-10 h-10 text-sky-300"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xl font-extrabold text-white leading-none">
                          {passoAtual ? distanciaExibidaTexto : 'Agora'}
                        </span>
                        {etiquetaSaidaRotunda && (
                          <span className="bg-amber-500 text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-md">
                            {etiquetaSaidaRotunda}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setModoMinimalistaPreto(true);
                        }}
                        className="text-[10px] font-extrabold bg-black/80 hover:bg-black text-amber-300 px-2.5 py-1 rounded-full border border-amber-400/60 shrink-0 active:scale-95"
                      >
                        ⬛ Ecrã Preto
                      </button>
                    </div>
                    <div className="text-sm font-extrabold text-sky-200 truncate mt-0.5">
                      {passoAtual?.instrucao || 'Seguir o trajeto'}
                    </div>
                    <div className="text-[11px] text-slate-300 truncate">
                      {passoAtual?.rua || rotaSelecionada.resumo}
                    </div>
                  </div>
                </div>

                {passoAtual?.faixas && passoAtual.faixas.length > 1 && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                      Faixas:
                    </span>
                    <LaneGuidanceBar faixas={passoAtual.faixas} />
                  </div>
                )}

                {proximoPasso && (
                  <div className="bg-slate-950/70 border border-slate-700/80 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div className="w-4 h-4 shrink-0">
                        <ManeuverArrow
                          tipoManobra={proximoPasso.tipoManobra}
                          modificador={proximoPasso.modificador}
                          saidaRotunda={proximoPasso.saidaRotunda}
                        anguloSaidaRotunda={proximoPasso.anguloSaidaRotunda}
                          className="w-4 h-4 text-amber-400"
                        />
                      </div>
                      <span className="text-[11px] font-bold text-slate-200 truncate">
                        A SEGUIR: {proximoPasso.instrucao} ({proximoPasso.rua})
                      </span>
                    </div>
                    <span className="text-[11px] font-extrabold text-amber-400 shrink-0">
                      +{formatarDistanciaNatural(proximoPasso.distanciaMetros)}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-5 gap-2">
                <div
                  className={`col-span-3 rounded-2xl px-3 py-2 border-2 flex items-center justify-between ${
                    emExcesso
                      ? 'bg-rose-950/90 border-rose-500 animate-pulse'
                      : 'bg-slate-950/95 border-sky-400/70'
                  }`}
                >
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Velocidade GPS
                    </div>
                    <div className="flex items-baseline gap-1 mt-0.5">
                      <span
                        className={`text-4xl sm:text-5xl font-black leading-none tracking-tight ${
                          emExcesso ? 'text-rose-300' : 'text-white'
                        }`}
                      >
                        {velocidadeAtualKmh}
                      </span>
                      <span className="text-xs font-extrabold text-slate-400">KM/H</span>
                    </div>
                  </div>
                </div>

                <div className="col-span-2 bg-slate-950/95 border-2 border-slate-700 rounded-2xl p-2 flex flex-col items-center justify-center">
                  <div className="w-14 h-14 rounded-full bg-white border-[5px] border-rose-600 flex items-center justify-center shadow-md">
                    <span className="text-xl font-black text-slate-950 leading-none">
                      {limiteVia}
                    </span>
                  </div>
                  <span className="text-[10px] font-extrabold uppercase text-slate-400 mt-1">
                    {radarProximo ? 'Radar' : `Limite (+${excessoVelocidade})`}
                  </span>
                </div>
              </div>

              {/* Indicador em Tempo Real de Inclinação da Mota (Lean Angle) + Alerta >= 40° + Tara 0° */}
              <div
                className={`rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 border transition-colors ${
                  alertaInclinacaoAtivo && Math.abs(inclinacaoMotaGraus) >= limiarAlertaInclinacao
                    ? 'bg-rose-950/95 border-rose-500 animate-pulse'
                    : 'bg-slate-950/90 border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {alertaInclinacaoAtivo && Math.abs(inclinacaoMotaGraus) >= limiarAlertaInclinacao ? (
                    <span
                      aria-label="Alerta de inclinação"
                      className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-500 text-white text-xs font-black leading-none shrink-0"
                    >
                      !
                    </span>
                  ) : (
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                      Inclinação:
                    </span>
                  )}
                  <span
                    className={`text-xs font-black ${
                      alertaInclinacaoAtivo && Math.abs(inclinacaoMotaGraus) >= limiarAlertaInclinacao
                        ? 'text-rose-200'
                        : 'text-amber-300'
                    }`}
                  >
                    {Math.abs(inclinacaoMotaGraus)}°{' '}
                    {inclinacaoMotaGraus < -1 ? 'ESQ' : inclinacaoMotaGraus > 1 ? 'DIR' : '0°'}
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 truncate">
                    (Máx {maxInclinacaoSessao.esq}°E / {maxInclinacaoSessao.dir}°D)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void ativarBussolaDispositivo();
                    calibrarZeroInclinacao();
                  }}
                  title="Definir posição atual da mota como 0°"
                  className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-extrabold text-sky-300 shrink-0"
                >
                  Zero 0°
                </button>
              </div>

              {ultimoRadarMarcadoId && (
                <div className="bg-purple-950/90 border border-purple-400/70 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-purple-100 truncate">
                    📷 Ponto de atenção guardado agora
                  </span>
                  <button
                    type="button"
                    onClick={handleDesfazerUltimoRadarPessoal}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black text-[11px] shrink-0"
                  >
                    Anular Marcação
                  </button>
                </div>
              )}

              {/* Ações Rápidas Glove-Friendly: Gasolina, Café, +Radar e Silenciar Alertas */}
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  onClick={() => handleAbrirParagensRota('combustivel')}
                  className="bg-slate-800 hover:bg-slate-700 border border-slate-600 text-amber-300 font-extrabold text-[11px] py-2 rounded-xl flex items-center justify-center gap-1 min-h-[48px]"
                >
                  <Fuel className="w-3.5 h-3.5 shrink-0" />
                  <span>Posto</span>
                </button>
                <button
                  onClick={() => handleAbrirParagensRota('cafe')}
                  className="bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-300 font-extrabold text-[11px] py-2 rounded-xl flex items-center justify-center gap-1 min-h-[48px]"
                >
                  <Coffee className="w-3.5 h-3.5 shrink-0" />
                  <span>Café</span>
                </button>
                <button
                  onClick={handleMarcarRadarPessoal}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    if (radaresPessoais.length > 0) handleDesfazerUltimoRadarPessoal();
                  }}
                  className="bg-purple-950/80 hover:bg-purple-900 border border-purple-500/70 text-purple-200 font-extrabold text-[11px] py-2 rounded-xl flex items-center justify-center gap-1 min-h-[48px]"
                >
                  <Camera className="w-3.5 h-3.5 shrink-0" />
                  <span>+Radar</span>
                </button>
                <button
                  type="button"
                  onClick={alternarSilenciarAlertas}
                  title={vozAtiva ? 'Silenciar alertas sonoros' : 'Ativar alertas sonoros'}
                  className={`border font-black text-[11px] py-2 rounded-xl flex items-center justify-center gap-1 min-h-[48px] transition-colors ${
                    !vozAtiva
                      ? 'bg-rose-600 border-rose-300 text-white shadow-md'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-emerald-300'
                  }`}
                >
                  {vozAtiva ? (
                    <>
                      <Volume2 className="w-4 h-4 shrink-0" />
                      <span>Voz</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-4 h-4 shrink-0" />
                      <span>Mudo</span>
                    </>
                  )}
                </button>
              </div>

              {paragemIntermedia && (
                <div className="bg-cyan-950/80 border border-cyan-500/60 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-cyan-200 font-bold truncate">
                    ⛽ Paragem: {paragemIntermedia.nome}
                  </span>
                  <button
                    onClick={() => setParagemIntermedia(null)}
                    className="text-rose-300 font-extrabold text-[11px] shrink-0"
                  >
                    Remover
                  </button>
                </div>
              )}

              <div className="bg-slate-800/90 border border-amber-500/50 rounded-2xl p-2 flex items-center justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-white">
                    <span className="flex items-center gap-1 text-amber-300">
                      <CloudRain className="w-3.5 h-3.5" />
                      {climaAtual ? `${climaAtual.temperaturaC}°C` : '--°C'}
                    </span>
                    <span className="flex items-center gap-1 text-sky-300">
                      <Wind className="w-3.5 h-3.5" />
                      {climaAtual ? `${climaAtual.ventoKmh} km/h` : '--'}
                    </span>
                    <span className="flex items-center gap-1 text-amber-300">
                      <Camera className="w-3.5 h-3.5" />
                      {rotaSelecionada.radaresRota.length}
                    </span>
                    <span className="flex items-center gap-1 text-rose-300">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      {rotaSelecionada.pontosNegrosRota.length}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-200 truncate">
                    {decisaoIA?.justificacao || 'Piso regular • Atenção à condução'}
                  </div>
                </div>

                <button
                  onClick={lerAlertasVoz}
                  className="bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-xs px-3 py-2 rounded-xl flex items-center gap-1 shrink-0 min-h-[40px]"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Ouvir</span>
                </button>
              </div>

              <div className="bg-slate-950/95 border border-slate-800 rounded-2xl p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase text-amber-400 flex items-center gap-1">
                      <Flag className="w-3 h-3" />
                      <span>
                        Passo {indicePassoAtivo + 1}/{passosLista.length} ({percentagemConcluida}%)
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white truncate">{destino?.nome}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs sm:text-sm font-extrabold text-sky-400">
                      {rotaSelecionada.distanciaKm} km • {rotaSelecionada.tempoEstimadoMin} min
                    </div>
                    <div className="text-[10px] font-semibold text-emerald-400">
                      Chegada {horaChegadaPrevista}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={avancarProximoPasso}
                    className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-600 font-extrabold text-xs py-2.5 rounded-xl min-h-[46px] flex items-center justify-center gap-1"
                  >
                    <span>Próx. Curva</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => {
                      window.speechSynthesis?.cancel();
                      finalizarEGuardarTelemetria();
                      setEmNavegacao(false);
                    }}
                    className="bg-rose-600/90 hover:bg-rose-500 text-white font-extrabold text-xs py-2.5 rounded-xl min-h-[46px]"
                  >
                    Terminar & Guardar GPX
                  </button>
                </div>
              </div>
            </div>
          ) : rotas.length > 0 ? (
            <div className="flex-1 overflow-hidden">
              <AiRouteSelector
                modoAtivo={modoAtivo}
                onChangeModo={(m) => {
                  setRotaManualId(null);
                  setModoAtivo(m);
                  setRecenterTrigger((c) => c + 1);
                }}
                perfilCondutor={perfilCondutor}
                onChangePerfilCondutor={(novoPerfil) => {
                  setPerfilCondutor(novoPerfil);
                  localStorage.setItem('motoatlas_perfil_condutor', novoPerfil);
                }}
                decisaoIA={decisaoIA}
                carregandoIA={carregandoIA}
                rotaSelecionada={rotaSelecionada}
                autonomiaRestanteKm={autonomiaRestanteKm}
                onIniciarNavegacao={() => {
                  pontosGravacaoRef.current = [];
                  inicioGravacaoTsRef.current = Date.now();
                  passosAnunciadosRef.current.clear();
                  if (passosLista.length > 0) {
                    passosAnunciadosRef.current.add('0_pre');
                  }
                  setIndicePassoAtivo(0);
                  setModoMinimalistaPreto(false);
                  setSoMapaExpandido(false);
                  setSeguirMotoNoMapa(true);
                  setEmNavegacao(true);
                  lerAlertasVoz();
                }}
                onOuvirResumoIA={lerAlertasVoz}
              />
            </div>
          ) : (
            <div className="p-4 flex-1 flex flex-col items-center justify-center text-center space-y-2">
              <MapPin className="w-8 h-8 text-amber-400" />
              <div className="text-sm font-extrabold text-white">
                {carregandoRotas
                  ? 'A calcular curvas, radares PT/ES, pontos negros e clima...'
                  : 'Toca ou mantém 1s num ponto do mapa para marcar destino (inclusive fora de estrada)'}
              </div>
            </div>
          )}
        </aside>
      )}

      {modalParagensAberto && (
        <div className="fixed inset-0 z-[4000] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border-2 border-slate-700 rounded-3xl p-4 w-full max-w-md space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                {modalParagensAberto === 'combustivel' ? (
                  <>
                    <Fuel className="w-5 h-5 text-amber-400" />
                    <span>Postos de Combustível na Rota</span>
                  </>
                ) : (
                  <>
                    <Coffee className="w-5 h-5 text-sky-400" />
                    <span>Cafés & Restaurantes na Rota</span>
                  </>
                )}
              </h3>
              <button
                onClick={() => setModalParagensAberto(null)}
                className="p-2 rounded-xl bg-slate-800 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {aProcurarParagens ? (
              <div className="py-6 text-center text-sm font-bold text-amber-300 animate-pulse">
                A procurar paragens junto ao percurso...
              </div>
            ) : paragensEncontradas.length > 0 ? (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {paragensEncontradas.map((p, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleAdicionarParagemAoTrajeto(p)}
                    className="w-full text-left bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-2xl p-3 transition-all"
                  >
                    <div className="text-sm font-extrabold text-white">{p.nome}</div>
                    <div className="text-xs text-slate-300">{p.subtitulo}</div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-slate-400">
                Nenhuma paragem encontrada num raio de 1,5 km deste trajeto.
              </div>
            )}
          </div>
        </div>
      )}

      <main className="relative flex-1 h-full w-full z-10">
        <FreeRideView
          origem={origemRota}
          posicaoMoto={posicaoGpsAtual}
          headingGraus={headingGpsGraus}
          modoHeadingUp={modoHeadingUp}
          paragemIntermedia={paragemIntermedia}
          destino={destino}
          rotas={rotas}
          rotaAtivaId={rotaSelecionada?.id}
          listaRadares={todosRadaresAtivos}
          incidentesTransito={(() => {
            const lista = [
              ...(rotaSelecionada?.incidentesTransitoRota || []),
              ...incidentesArea,
            ];
            const unicos = Array.from(new Map(lista.map((i) => [i.id, i])).values());
            if (!modoConducaoLivre && rotaSelecionada && rotaSelecionada.coordenadas.length > 1) {
              return unicos.filter(
                (inc) =>
                  distanciaMinimaARotaMetros(inc.lat, inc.lng, rotaSelecionada.coordenadas) <= 65
              );
            }
            return unicos;
          })()}
          mostrarTransito={alertasTransitoAtivos && Boolean(tomtomKey.trim())}
          tomtomApiKey={tomtomKey}
          onSelectRota={(id) => setRotaManualId(id)}
          layoutTrigger={`${soMapaExpandido}-${emNavegacao}-${rotas.length}-${recenterTrigger}-${perspetivaMapa}`}
          modoClaro={mapaClaro}
          estiloMapa={estiloMapa}
          perspetivaMapa={perspetivaMapa}
          mostrarPontosNegros={alertasPontosNegrosAtivos}
          mostrarRadares={alertasRadaresAtivos}
          seguirMoto={seguirMotoNoMapa}
          onUserDragMap={() => setSeguirMotoNoMapa(false)}
          offlineMapVersion={offlineMapVersion}
          soMapaExpandido={soMapaExpandido}
          modo3D={mapaModo3D}
          corRotaFluorescente={corRotaFluorescente}
          rotaComCongestionamento={Boolean(
            rotaSelecionada &&
              (rotaSelecionada.nivelTransito === 'lento' ||
                rotaSelecionada.nivelTransito === 'parado' ||
                rotaSelecionada.atrasoTransitoMin >= 5 ||
                (incidenteProximo &&
                  (incidenteProximo.incidente.tipo === 'engarrafamento' ||
                    incidenteProximo.incidente.tipo === 'corte_estrada' ||
                    incidenteProximo.incidente.tipo === 'acidente')))
          )}
          onRemoverRadarPessoal={handleRemoverRadarPessoal}
          manobraFocada={manobraFocadaMapa}
          pontoLongPressPendente={pontoLongPress}
          onMapClick={(lat, lng) => {
            if (!modoConducaoLivre && !destino) {
              setPontoLongPress({ lat, lng });
              setNomePontoLongPress(`Ponto no Mapa (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
            }
          }}
          onMapLongPress={(lat, lng) => {
            setPontoLongPress({ lat, lng });
            setNomePontoLongPress(`Ponto Carta (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
          }}
        />

        {/* HUD GPS dedicado em modo "Só Mapa" (ampliado +40% para leitura imediata no guiador) */}
        {soMapaExpandido && (
          <>
            {/* Cartão Superior Esquerdo de Manobra */}
            <div className="absolute safe-top-hud left-2.5 right-16 landscape:right-auto landscape:w-[320px] sm:landscape:w-[360px] z-[1050] rounded-2xl overflow-hidden shadow-2xl border-2 border-slate-600/90 pointer-events-auto">
              <div className="bg-[#182c42]/95 backdrop-blur-md text-white px-4 py-3 flex items-center gap-3.5">
                <div className="flex flex-col items-center justify-center shrink-0 min-w-[68px]">
                  {emNavegacao && rotaSelecionada ? (
                    <>
                      <ManeuverArrow
                        tipoManobra={passoAtual?.tipoManobra}
                        modificador={passoAtual?.modificador}
                        saidaRotunda={passoAtual?.saidaRotunda}
                        anguloSaidaRotunda={passoAtual?.anguloSaidaRotunda}
                        className="w-12 h-12 text-white"
                      />
                      <span className="text-2xl sm:text-3xl font-black tracking-tight text-sky-300 leading-none mt-1">
                        {passoAtual ? distanciaExibidaTexto : 'Agora'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Navigation className="w-10 h-10 text-sky-300" />
                      <span className="text-xs font-black uppercase text-sky-200 mt-1">
                        Livre
                      </span>
                    </>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-lg sm:text-xl font-black text-white leading-tight line-clamp-2">
                    {emNavegacao && rotaSelecionada
                      ? passoAtual?.instrucao || 'Seguir o trajeto'
                      : infoViaLivre?.nomeVia || 'Condução Livre'}
                  </div>
                  {etiquetaSaidaRotunda && emNavegacao && (
                    <span className="inline-block mt-1.5 bg-amber-400 text-slate-950 text-xs sm:text-sm font-black px-2.5 py-0.5 rounded-lg">
                      {etiquetaSaidaRotunda}
                    </span>
                  )}
                </div>
              </div>

              {/* Sub-faixa "a seguir" */}
              <div className="bg-[#101e2e]/95 text-slate-200 px-3.5 py-1.5 flex items-center justify-between gap-2 text-xs sm:text-sm font-bold border-t border-slate-800">
                <div className="flex items-center gap-2 min-w-0 truncate">
                  {emNavegacao && proximoPasso ? (
                    <>
                      <span className="text-slate-400 shrink-0">a seguir</span>
                      <ManeuverArrow
                        tipoManobra={proximoPasso.tipoManobra}
                        modificador={proximoPasso.modificador}
                        saidaRotunda={proximoPasso.saidaRotunda}
                        anguloSaidaRotunda={proximoPasso.anguloSaidaRotunda}
                        className="w-5 h-5 text-sky-300 shrink-0"
                      />
                      <span className="truncate text-white">
                        {proximoPasso.rua || passoAtual?.rua || rotaSelecionada?.resumo}
                      </span>
                    </>
                  ) : (
                    <span className="truncate text-slate-300">
                      {emNavegacao
                        ? passoAtual?.rua || rotaSelecionada?.resumo
                        : `${mapaModo3D ? '3D' : '2D'} • Radares & Pontos Negros`}
                    </span>
                  )}
                </div>
                {emNavegacao && proximoPasso && (
                  <span className="text-amber-300 font-extrabold text-xs shrink-0">
                    +{formatarDistanciaNatural(proximoPasso.distanciaMetros)}
                  </span>
                )}
              </div>
            </div>

            {/* Barra Inferior Ampliada (Velocidade + Limite + Tempo/Chegada/Km + Voz/Sair) */}
            <div className="absolute bottom-0 inset-x-0 z-[1050] bg-slate-950/95 backdrop-blur-md border-t-2 border-slate-800 px-3.5 py-2 safe-bottom-hud flex items-center justify-between gap-2.5 shadow-[0_-6px_24px_rgba(0,0,0,0.55)]">
              {/* Esquerda: Velocímetro (+45%) + Sinal de Limite (+40%) */}
              <div className="flex items-center gap-2.5 shrink-0">
                <div
                  className={`px-3.5 py-1.5 rounded-2xl border-2 text-center min-w-[76px] ${
                    emExcesso
                      ? 'bg-rose-600 border-rose-400 text-white animate-pulse'
                      : 'bg-slate-900 border-slate-600 text-white'
                  }`}
                >
                  <div className="text-2xl sm:text-3xl font-black leading-none tabular-nums">
                    {velocidadeAtualKmh}
                  </div>
                  <div className="text-[10px] font-extrabold uppercase text-slate-400 mt-0.5">
                    km/h
                  </div>
                </div>

                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-white border-[4px] border-rose-600 flex items-center justify-center shadow-lg">
                  <span className="text-base sm:text-lg font-black text-slate-950 leading-none">
                    {limiteVia}
                  </span>
                </div>
              </div>

              {/* Centro: Tempo, Hora Chegada e Distância */}
              {rotaSelecionada ? (
                <div className="min-w-0 text-center">
                  <div className="flex items-baseline justify-center gap-2.5 leading-none">
                    <span className="text-base sm:text-lg font-extrabold text-slate-300">
                      {rotaSelecionada.tempoEstimadoMin} min
                    </span>
                    <span className="text-xl sm:text-2xl font-black text-white">
                      {horaChegadaPrevista}
                    </span>
                    <span className="text-base sm:text-lg font-extrabold text-slate-300">
                      {rotaSelecionada.distanciaKm} km
                    </span>
                  </div>
                </div>
              ) : (
                <div className="min-w-0 text-center truncate">
                  <div className="text-sm sm:text-base font-black text-white truncate">
                    {infoViaLivre?.nomeVia || 'Condução Livre'}
                  </div>
                </div>
              )}

              {/* Direita: Silenciar Alertas + Voltar ao Cockpit */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={alternarSilenciarAlertas}
                  title={vozAtiva ? 'Silenciar alertas por voz' : 'Ativar alertas por voz'}
                  className={`h-12 px-4 rounded-2xl border-2 font-black text-xs sm:text-sm uppercase flex items-center justify-center gap-1.5 active:scale-95 transition-colors ${
                    !vozAtiva
                      ? 'bg-rose-600 border-rose-300 text-white shadow-md'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-emerald-300'
                  }`}
                >
                  {vozAtiva ? (
                    <>
                      <Volume2 className="w-5 h-5 shrink-0" />
                      <span>Voz</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-5 h-5 shrink-0" />
                      <span>Silenciado</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setSoMapaExpandido(false)}
                  title="Voltar ao Modo Cockpit"
                  className="w-12 h-12 rounded-2xl bg-slate-800 hover:bg-amber-500 border-2 border-slate-600 text-slate-200 hover:text-slate-950 flex items-center justify-center transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          </>
        )}

        {/* Aba / Gaveta Retrátil de Ferramentas do Mapa (sempre cabe no ecrã e deixa o mapa limpo) */}
        <div className="absolute safe-top-hud right-2.5 z-[1100] flex flex-col items-end gap-1.5 pointer-events-none">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            {!seguirMotoNoMapa && (
              <button
                type="button"
                onClick={() => {
                  setSeguirMotoNoMapa(true);
                  setRecenterTrigger((c) => c + 1);
                  atualizarGPS(true);
                }}
                title="Recentrar GPS na Mota"
                className="h-10 px-3 rounded-xl bg-slate-900/95 border-2 border-emerald-400 text-emerald-300 font-extrabold text-xs flex items-center gap-1.5 shadow-xl animate-pulse"
              >
                <LocateFixed className="w-4 h-4" />
                <span>Seguir</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const proximo = !soMapaExpandido;
                setSoMapaExpandido(proximo);
                setMenuMapaAberto(false);
                if (proximo) {
                  setSeguirMotoNoMapa(true);
                  setRecenterTrigger((c) => c + 1);
                }
              }}
              title={soMapaExpandido ? 'Voltar ao Cockpit Dividido' : 'Expandir Mapa a Ecrã Inteiro'}
              className={`h-10 px-3 rounded-xl bg-slate-900/95 border-2 font-extrabold text-xs flex items-center gap-1.5 shadow-xl transition-colors ${
                soMapaExpandido
                  ? 'border-amber-400 text-amber-300'
                  : 'border-slate-600 hover:border-amber-400/70 text-white'
              }`}
            >
              {soMapaExpandido ? (
                <>
                  <Minimize2 className="w-4 h-4 text-amber-400" />
                  <span>Cockpit</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-4 h-4 text-amber-400" />
                  <span className="hidden xs:inline">Ecrã Cheio</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMenuMapaAberto((prev) => !prev)}
              title="Abrir/Fechar Opções do Mapa"
              className={`h-10 px-3 rounded-xl bg-slate-900/95 border-2 font-extrabold text-xs flex items-center gap-1.5 shadow-xl transition-colors ${
                menuMapaAberto
                  ? 'border-amber-400 text-amber-300'
                  : 'border-slate-600 text-white'
              }`}
            >
              {menuMapaAberto ? (
                <>
                  <X className="w-4 h-4 text-amber-400" />
                  <span>Fechar</span>
                </>
              ) : (
                <>
                  <Layers className="w-4 h-4 text-amber-400" />
                  <span className="hidden xs:inline">Mapa</span>
                </>
              )}
            </button>
          </div>

          {menuMapaAberto && (
            <div className="pointer-events-auto w-52 bg-slate-900/95 backdrop-blur-md border-2 border-slate-700 rounded-2xl p-2 shadow-2xl flex flex-col gap-1.5 max-h-[72vh] overflow-y-auto">
              {/* Alternar Vista: Só Mapa vs Cockpit Dividido */}
              <button
                type="button"
                onClick={() => {
                  const proximo = !soMapaExpandido;
                  setSoMapaExpandido(proximo);
                  setMenuMapaAberto(false);
                  if (proximo) {
                    setSeguirMotoNoMapa(true);
                    setRecenterTrigger((c) => c + 1);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400/70 text-amber-200 font-extrabold text-xs flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  {soMapaExpandido ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  <span>{soMapaExpandido ? 'Voltar ao Cockpit' : 'Expandir Só Mapa'}</span>
                </span>
              </button>

              {/* 4 Vistas do Mapa: 2D / 3D Simples / Bird View / Carta Militar */}
              <div className="w-full p-1.5 rounded-xl bg-slate-800 border border-slate-700 space-y-1.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-extrabold text-slate-300 flex items-center gap-1.5">
                    <MapIcon className="w-3.5 h-3.5 text-amber-400" />
                    <span>Vista do Mapa</span>
                  </span>
                  <span className="text-[10px] font-bold text-amber-300">
                    {perspetivaMapa === 'carta_militar'
                      ? 'Carta Militar'
                      : perspetivaMapa === 'bird_view'
                      ? 'Bird View'
                      : perspetivaMapa === '3d_simples'
                      ? '3D Simples'
                      : '2D'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      { id: '2d', label: '2D' },
                      { id: '3d_simples', label: '3D Simples' },
                      { id: 'bird_view', label: 'Bird View' },
                      { id: 'carta_militar', label: 'Carta Militar' },
                    ] as const
                  ).map((modo) => (
                    <button
                      key={modo.id}
                      type="button"
                      onClick={() => {
                        setPerspetivaMapa(modo.id);
                        localStorage.setItem('motoatlas_perspetiva_mapa', modo.id);
                        if (modo.id === 'carta_militar') {
                          setModoHeadingUp(false);
                        }
                      }}
                      className={`py-1.5 px-1.5 rounded-lg text-[11px] font-extrabold transition-colors ${
                        perspetivaMapa === modo.id
                          ? modo.id === 'carta_militar'
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-amber-500 text-slate-950'
                          : 'bg-slate-900 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {modo.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tema Noite / Dia (aplicável a 2D, 3D Simples e Bird View) */}
              {perspetivaMapa !== 'carta_militar' && (
                <button
                  type="button"
                  onClick={() => {
                    const proximo = estiloMapa === 'dia' ? 'noite' : 'dia';
                    setEstiloMapa(proximo);
                    localStorage.setItem('motoatlas_estilo_mapa', proximo);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-bold text-xs flex items-center justify-between"
                >
                  <span className="flex items-center gap-2">
                    {estiloMapa === 'dia' ? (
                      <Sun className="w-4 h-4 text-amber-300" />
                    ) : (
                      <Moon className="w-4 h-4 text-sky-300" />
                    )}
                    <span>Cores do Mapa</span>
                  </span>
                  <span className="text-[11px] font-extrabold text-amber-300">
                    {estiloMapa === 'dia' ? 'Dia' : 'Noite'}
                  </span>
                </button>
              )}

              {/* Orientação Bússola */}
              <button
                type="button"
                onClick={() => {
                  void ativarBussolaDispositivo();
                  setModoHeadingUp(!modoHeadingUp);
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-bold text-xs flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-sky-400" />
                  <span>Orientação</span>
                </span>
                <span className="text-[11px] font-extrabold text-sky-300">
                  {modoHeadingUp ? 'Marcha' : 'Norte'}
                </span>
              </button>

              {/* Radares PT/ES */}
              <button
                type="button"
                onClick={() => setAlertasRadaresAtivos(!alertasRadaresAtivos)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-bold text-xs flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-amber-400" />
                  <span>Radares PT/ES</span>
                </span>
                <span className={`text-[11px] font-extrabold ${alertasRadaresAtivos ? 'text-emerald-400' : 'text-slate-500'}`}>
                  {alertasRadaresAtivos ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Pontos Negros ANSR */}
              <button
                type="button"
                onClick={() => setAlertasPontosNegrosAtivos(!alertasPontosNegrosAtivos)}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-bold text-xs flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                  <span>Pontos Negros</span>
                </span>
                <span className={`text-[11px] font-extrabold ${alertasPontosNegrosAtivos ? 'text-emerald-400' : 'text-slate-500'}`}>
                  {alertasPontosNegrosAtivos ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Trânsito TomTom Live (se configurado) */}
              {tomtomKey.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    const novoEstado = !alertasTransitoAtivos;
                    setAlertasTransitoAtivos(novoEstado);
                    localStorage.setItem('motoatlas_transito_ativo', String(novoEstado));
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-bold text-xs flex items-center justify-between"
                >
                  <span className="flex items-center gap-2">
                    <AlertOctagon className="w-4 h-4 text-orange-400" />
                    <span>Trânsito nas Vias</span>
                  </span>
                  <span className={`text-[11px] font-extrabold ${alertasTransitoAtivos ? 'text-emerald-400' : 'text-slate-500'}`}>
                    {alertasTransitoAtivos ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              {/* Recentrar na Mota */}
              <button
                type="button"
                onClick={() => {
                  setSeguirMotoNoMapa(true);
                  setRecenterTrigger((c) => c + 1);
                  atualizarGPS(true);
                  setMenuMapaAberto(false);
                }}
                className="w-full px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/60 text-emerald-300 font-extrabold text-xs flex items-center gap-2"
              >
                <LocateFixed className="w-4 h-4" />
                <span>Recentrar na Mota</span>
              </button>

              {/* Terminar Viagem / Condução Livre */}
              {(emNavegacao || modoConducaoLivre) && (
                <button
                  type="button"
                  onClick={() => {
                    window.speechSynthesis?.cancel();
                    finalizarEGuardarTelemetria();
                    setEmNavegacao(false);
                    setModoConducaoLivre(false);
                    setSoMapaExpandido(false);
                    setMenuMapaAberto(false);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-rose-600/25 border border-rose-500/70 text-rose-200 font-extrabold text-xs flex items-center gap-2"
                >
                  <Power className="w-4 h-4" />
                  <span>Terminar & Guardar GPX</span>
                </button>
              )}
            </div>
          )}
        </div>
        {/* Cartão Tático de Ponto Marcado por Toque Longo (1s) — suporta pontos fora de estrada */}
        {pontoLongPress && (
          <div className="absolute bottom-3 left-2.5 right-2.5 sm:left-auto sm:right-3 sm:w-[390px] z-[1250] bg-slate-900/95 backdrop-blur-md border-2 border-orange-500 rounded-2xl p-3 shadow-2xl space-y-2.5 pointer-events-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-md bg-orange-500/20 border border-orange-400 text-[10px] font-black uppercase text-orange-300">
                    Ponto Exato / Off-Road
                  </span>
                  {posicaoGpsAtual && (
                    <span className="text-[11px] font-extrabold text-sky-300">
                      {formatarDistanciaNatural(
                        calcularDistanciaMetros(
                          posicaoGpsAtual.lat,
                          posicaoGpsAtual.lng,
                          pontoLongPress.lat,
                          pontoLongPress.lng
                        )
                      )}{' '}
                      •{' '}
                      {Math.round(
                        calcularBearingGraus(
                          posicaoGpsAtual.lat,
                          posicaoGpsAtual.lng,
                          pontoLongPress.lat,
                          pontoLongPress.lng
                        )
                      )}
                      °
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-slate-300 mt-1">
                  GPS: {pontoLongPress.lat.toFixed(6)}, {pontoLongPress.lng.toFixed(6)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPontoLongPress(null)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0"
                aria-label="Fechar ponto selecionado"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <input
                type="text"
                value={nomePontoLongPress}
                onChange={(e) => setNomePontoLongPress(e.target.value)}
                placeholder="Nome do ponto (ex: Miradouro, Trilho...)"
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs font-bold text-white focus:border-orange-400 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const nomeFinal =
                    nomePontoLongPress.trim() ||
                    `Ponto Carta (${pontoLongPress.lat.toFixed(4)}, ${pontoLongPress.lng.toFixed(4)})`;
                  const novoLocal: LocalPonto = {
                    nome: nomeFinal,
                    subtitulo: `Off-Road • ${pontoLongPress.lat.toFixed(5)}, ${pontoLongPress.lng.toFixed(5)}`,
                    lat: pontoLongPress.lat,
                    lng: pontoLongPress.lng,
                    categoria: 'Carta / Off-Road',
                    offRoad: true,
                  };
                  setLocaisSalvos((prev) => [
                    novoLocal,
                    ...prev.filter((l) => l.nome !== nomeFinal),
                  ]);
                  setPontoLongPress(null);
                }}
                className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-amber-300 font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <span>★ Guardar Local</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const nomeFinal =
                    nomePontoLongPress.trim() ||
                    `Ponto Carta (${pontoLongPress.lat.toFixed(4)}, ${pontoLongPress.lng.toFixed(4)})`;
                  setModoConducaoLivre(false);
                  iniciarTrajetoParaDestino({
                    nome: nomeFinal,
                    subtitulo: `Coordenadas exatas: ${pontoLongPress.lat.toFixed(5)}, ${pontoLongPress.lng.toFixed(5)}`,
                    lat: pontoLongPress.lat,
                    lng: pontoLongPress.lng,
                    offRoad: true,
                  });
                  setPontoLongPress(null);
                }}
                className="py-2.5 px-3 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-lg"
              >
                <Navigation className="w-4 h-4" />
                <span>Ir para Ponto</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
