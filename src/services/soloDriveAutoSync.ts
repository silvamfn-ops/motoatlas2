import { gerarConteudoGPX, ViagemGravada } from './telemetryService';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const CFG_KEY = 'motoatlas_solo_drive_cfg_v1';
const QUEUE_KEY = 'motoatlas_solo_drive_queue_v1';
const TOKEN_KEY = 'motoatlas_solo_drive_token_v1';

export interface ConfigDriveSolo {
  clientId: string;
  folderName: string;
  autoSyncEnabled: boolean;
  lastSyncedAt?: string;
}

interface TokenArmazenado {
  accessToken: string;
  expiresAt: number;
}

export interface ItemFilaDrive {
  id: string;
  fileName: string;
  gpxContent: string;
  createdAt: string;
}

export type EstadoSyncDriveViagem = 'enviado' | 'pendente' | 'desativado' | 'erro';

export function obterConfiguracaoDriveSolo(): ConfigDriveSolo & {
  isConnected: boolean;
  pendingCount: number;
} {
  let cfg: ConfigDriveSolo = {
    clientId: '',
    folderName: 'MotoAtlas_Logs',
    autoSyncEnabled: false,
  };
  try {
    const raw = localStorage.getItem(CFG_KEY);
    if (raw) {
      cfg = { ...cfg, ...JSON.parse(raw) };
    }
  } catch {}

  const token = obterTokenValido();
  const fila = obterFilaPendenteDrive();

  return {
    ...cfg,
    isConnected: Boolean(token),
    pendingCount: fila.length,
  };
}

export function guardarConfiguracaoDriveSolo(
  clientId: string,
  folderName: string,
  autoSyncEnabled: boolean
) {
  const atual = obterConfiguracaoDriveSolo();
  const novo: ConfigDriveSolo = {
    clientId: clientId.trim(),
    folderName: folderName.trim() || 'MotoAtlas_Logs',
    autoSyncEnabled,
    lastSyncedAt: atual.lastSyncedAt,
  };
  localStorage.setItem(CFG_KEY, JSON.stringify(novo));
}

function obterTokenValido(): string | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const parsed: TokenArmazenado = JSON.parse(raw);
    if (!parsed.accessToken || Date.now() >= parsed.expiresAt - 60_000) {
      return null;
    }
    return parsed.accessToken;
  } catch {
    return null;
  }
}

function guardarToken(accessToken: string, expiresInSec = 3500) {
  const obj: TokenArmazenado = {
    accessToken,
    expiresAt: Date.now() + expiresInSec * 1000,
  };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(obj));
}

export function desligarContaGoogleDriveSolo() {
  localStorage.removeItem(TOKEN_KEY);
  const cfg = obterConfiguracaoDriveSolo();
  guardarConfiguracaoDriveSolo(cfg.clientId, cfg.folderName, false);
}

function obterFilaPendenteDrive(): ItemFilaDrive[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function guardarFilaPendenteDrive(lista: ItemFilaDrive[]) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(lista.slice(0, 30)));
}

function carregarScriptGIS(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window !== 'undefined' && (window as any).google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const existente = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existente) {
      existente.addEventListener('load', () => resolve());
      existente.addEventListener('error', () => reject(new Error('Falha ao carregar Google Identity Services')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Sem acesso à rede para carregar autenticação Google'));
    document.head.appendChild(script);
  });
}

export async function ligarContaGoogleDriveSolo(clientId: string): Promise<string> {
  const cid = clientId.trim();
  if (!cid) {
    throw new Error('Insere primeiro o Google OAuth Client ID.');
  }
  await carregarScriptGIS();

  return new Promise((resolve, reject) => {
    const googleObj = (window as any).google;
    if (!googleObj?.accounts?.oauth2) {
      reject(new Error('API OAuth Google indisponível neste navegador.'));
      return;
    }

    const tokenClient = googleObj.accounts.oauth2.initTokenClient({
      client_id: cid,
      scope: DRIVE_SCOPE,
      callback: (resp: any) => {
        if (resp?.error) {
          reject(new Error(resp.error_description || resp.error || 'Autorização recusada'));
          return;
        }
        if (resp?.access_token) {
          guardarToken(resp.access_token, Number(resp.expires_in || 3500));
          resolve(resp.access_token);
        } else {
          reject(new Error('Token não devolvido pelo Google.'));
        }
      },
    });

    tokenClient.requestAccessToken({ prompt: 'consent' });
  });
}

async function obterOuCriarPastaDrive(accessToken: string, folderName: string): Promise<string> {
  const nomeSeguro = folderName.replace(/'/g, "\\'");
  const q = encodeURIComponent(
    `name = '${nomeSeguro}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const resBusca = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!resBusca.ok) {
    throw new Error(`Erro Drive API (${resBusca.status})`);
  }
  const dadosBusca = await resBusca.json();
  if (dadosBusca.files && dadosBusca.files.length > 0) {
    return dadosBusca.files[0].id;
  }

  const resCriar = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!resCriar.ok) {
    throw new Error(`Não foi possível criar pasta (${resCriar.status})`);
  }
  const pastaCriada = await resCriar.json();
  return pastaCriada.id;
}

async function enviarFicheiroGPXDrive(
  accessToken: string,
  folderName: string,
  fileName: string,
  gpxContent: string
): Promise<void> {
  const folderId = await obterOuCriarPastaDrive(accessToken, folderName);

  const boundary = '-------MotoAtlasBoundary' + Date.now();
  const metadata = JSON.stringify({
    name: fileName,
    mimeType: 'application/gpx+xml',
    parents: [folderId],
  });

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/gpx+xml; charset=UTF-8\r\n\r\n` +
    `${gpxContent}\r\n` +
    `--${boundary}--`;

  const resUpload = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!resUpload.ok) {
    throw new Error(`Falha upload GPX (${resUpload.status})`);
  }
}

export function gerarNomeFicheiroGPXDrive(viagem: ViagemGravada): string {
  const dt = new Date(viagem.inicioISO || Date.now());
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  const slug = viagem.nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);

  return `MotoAtlas_${y}-${m}-${d}_${hh}h${mm}_${slug || 'Passeio'}.gpx`;
}

/**
 * Exporta automaticamente o GPX da viagem terminada para o Google Drive.
 * Se não houver rede ou o token tiver expirado em viagem, guarda numa fila offline segura
 * e sincroniza automaticamente assim que a ligação voltar.
 */
export async function exportarViagemAutomaticoParaDrive(
  viagem: ViagemGravada
): Promise<{ status: EstadoSyncDriveViagem; fileName?: string }> {
  const cfg = obterConfiguracaoDriveSolo();
  if (!cfg.autoSyncEnabled || !cfg.clientId) {
    return { status: 'desativado' };
  }

  const fileName = gerarNomeFicheiroGPXDrive(viagem);
  const gpxContent = gerarConteudoGPX(viagem);

  // Primeiro tenta esvaziar eventual fila acumulada offline
  await sincronizarPendentesDrive();

  const token = obterTokenValido();
  if (!token || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    const fila = obterFilaPendenteDrive();
    fila.unshift({
      id: viagem.id,
      fileName,
      gpxContent,
      createdAt: new Date().toISOString(),
    });
    guardarFilaPendenteDrive(fila);
    return { status: 'pendente', fileName };
  }

  try {
    await enviarFicheiroGPXDrive(token, cfg.folderName, fileName, gpxContent);
    localStorage.setItem(
      CFG_KEY,
      JSON.stringify({
        clientId: cfg.clientId,
        folderName: cfg.folderName,
        autoSyncEnabled: cfg.autoSyncEnabled,
        lastSyncedAt: new Date().toISOString(),
      })
    );
    return { status: 'enviado', fileName };
  } catch {
    const fila = obterFilaPendenteDrive();
    fila.unshift({
      id: viagem.id,
      fileName,
      gpxContent,
      createdAt: new Date().toISOString(),
    });
    guardarFilaPendenteDrive(fila);
    return { status: 'pendente', fileName };
  }
}

export async function sincronizarPendentesDrive(): Promise<number> {
  const cfg = obterConfiguracaoDriveSolo();
  const token = obterTokenValido();
  const fila = obterFilaPendenteDrive();

  if (!token || fila.length === 0 || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return 0;
  }

  const restantes: ItemFilaDrive[] = [];
  let enviados = 0;

  for (const item of fila) {
    try {
      await enviarFicheiroGPXDrive(token, cfg.folderName, item.fileName, item.gpxContent);
      enviados++;
    } catch {
      restantes.push(item);
    }
  }

  guardarFilaPendenteDrive(restantes);
  if (enviados > 0) {
    localStorage.setItem(
      CFG_KEY,
      JSON.stringify({
        clientId: cfg.clientId,
        folderName: cfg.folderName,
        autoSyncEnabled: cfg.autoSyncEnabled,
        lastSyncedAt: new Date().toISOString(),
      })
    );
  }
  return enviados;
}
