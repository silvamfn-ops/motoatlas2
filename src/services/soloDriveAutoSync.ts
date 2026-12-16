import {
  autenticarGoogleDrive,
  arquivarGpxNoDrive,
  descarregarConteudoGpxDrive,
  obterOuCriarPastaDrive,
} from './googleDriveGpxService';
import {
  carregarPerfilHabitos,
  guardarPerfilHabitos,
  PerfilHabitosConducao,
} from './habitLearningService';
import { gerarConteudoGPX, ViagemGravada } from './telemetryService';

const STORAGE_KEYS = {
  CLIENT_ID: 'motoatlas_gdrive_client_id',
  FOLDER_NAME: 'motoatlas_gdrive_folder',
  TOKEN: 'motoatlas_gdrive_token',
  TOKEN_EXPIRY: 'motoatlas_gdrive_token_expiry',
  PENDING_QUEUE: 'motoatlas_gdrive_pending_gpx',
  AUTO_SYNC_ENABLED: 'motoatlas_gdrive_auto_sync',
};

const HABITOS_DRIVE_FILENAME = 'motoatlas_habitos_eta.json';

export interface PendingGpxUpload {
  tripId?: string;
  fileName: string;
  xmlContent: string;
  createdAt: number;
}

export interface DriveSyncConfig {
  clientId: string;
  folderName: string;
  autoSyncEnabled: boolean;
  isConnected: boolean;
  pendingCount: number;
}

export type EstadoSyncDriveViagem = 'enviado' | 'pendente' | 'desativado';

export function gerarNomeFicheiroGpxDrive(viagem: ViagemGravada): string {
  const baseDate = viagem.inicioIso ? new Date(viagem.inicioIso) : new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const dataPrefix = `${baseDate.getFullYear()}-${pad(baseDate.getMonth() + 1)}-${pad(
    baseDate.getDate()
  )}_${pad(baseDate.getHours())}h${pad(baseDate.getMinutes())}`;

  const tituloLimpo = viagem.nome
    .replace(/\[.*?\]/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 36);

  return `${dataPrefix}_${tituloLimpo || 'Solo'}.gpx`;
}

export function obterConfiguracaoDriveSolo(): DriveSyncConfig {
  const clientId = localStorage.getItem(STORAGE_KEYS.CLIENT_ID) || '';
  const folderName = localStorage.getItem(STORAGE_KEYS.FOLDER_NAME) || 'MotoAtlas_Logs';
  const autoSyncEnabled = localStorage.getItem(STORAGE_KEYS.AUTO_SYNC_ENABLED) !== 'false';
  const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
  let fila: PendingGpxUpload[] = [];
  try {
    fila = JSON.parse(localStorage.getItem(STORAGE_KEYS.PENDING_QUEUE) || '[]');
  } catch {
    fila = [];
  }

  return {
    clientId,
    folderName,
    autoSyncEnabled,
    isConnected: Boolean(clientId && token),
    pendingCount: Array.isArray(fila) ? fila.length : 0,
  };
}

export function guardarConfiguracaoDriveSolo(
  clientId: string,
  nomePasta = 'MotoAtlas_Logs',
  autoSyncEnabled = true
): void {
  localStorage.setItem(STORAGE_KEYS.CLIENT_ID, clientId.trim());
  localStorage.setItem(STORAGE_KEYS.FOLDER_NAME, nomePasta.trim() || 'MotoAtlas_Logs');
  localStorage.setItem(STORAGE_KEYS.AUTO_SYNC_ENABLED, String(autoSyncEnabled));
}

export async function ligarContaGoogleDriveSolo(clientId: string): Promise<void> {
  const cleanId = clientId.trim();
  if (!cleanId) {
    throw new Error('Introduz o Google OAuth Client ID antes de ligar.');
  }
  localStorage.setItem(STORAGE_KEYS.CLIENT_ID, cleanId);
  const token = await autenticarGoogleDrive(cleanId, true);
  localStorage.setItem(STORAGE_KEYS.TOKEN, token);
  localStorage.setItem(STORAGE_KEYS.TOKEN_EXPIRY, String(Date.now() + 3600 * 1000));
  await sincronizarHabitosComDrive(token);
  await sincronizarPendentesDrive();
}

export function desligarContaGoogleDriveSolo(): void {
  localStorage.removeItem(STORAGE_KEYS.TOKEN);
  localStorage.removeItem(STORAGE_KEYS.TOKEN_EXPIRY);
}

async function obterTokenValido(): Promise<string> {
  const clientId = localStorage.getItem(STORAGE_KEYS.CLIENT_ID);
  if (!clientId) {
    throw new Error('Client ID do Google Drive não configurado.');
  }

  const cachedToken = localStorage.getItem(STORAGE_KEYS.TOKEN);
  const expiry = Number(localStorage.getItem(STORAGE_KEYS.TOKEN_EXPIRY) || 0);

  if (cachedToken && Date.now() < expiry - 120_000) {
    return cachedToken;
  }

  const novoToken = await autenticarGoogleDrive(clientId, false);
  localStorage.setItem(STORAGE_KEYS.TOKEN, novoToken);
  localStorage.setItem(STORAGE_KEYS.TOKEN_EXPIRY, String(Date.now() + 3600 * 1000));
  return novoToken;
}

/**
 * Sincroniza o ficheiro JSON de aprendizagem local de ETA/Hábitos com a pasta do Google Drive
 * (faz backup se o local for mais recente, ou restaura se o Drive tiver mais viagens).
 */
export async function sincronizarHabitosComDrive(tokenOverride?: string): Promise<void> {
  try {
    if (!navigator.onLine) return;
    const config = obterConfiguracaoDriveSolo();
    if (!config.clientId) return;

    const token = tokenOverride || (await obterTokenValido());
    const folderId = await obterOuCriarPastaDrive(token, config.folderName);

    const q = encodeURIComponent(
      `name='${HABITOS_DRIVE_FILENAME}' and '${folderId}' in parents and trashed=false`
    );
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&pageSize=2`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!searchRes.ok) return;

    const searchData = await searchRes.json();
    const existingFile = Array.isArray(searchData.files) ? searchData.files[0] : null;
    const perfilLocal = carregarPerfilHabitos();

    if (existingFile?.id) {
      try {
        const conteudoRemoto = await descarregarConteudoGpxDrive(token, existingFile.id);
        const perfilRemoto = JSON.parse(conteudoRemoto) as PerfilHabitosConducao;
        if (
          perfilRemoto &&
          typeof perfilRemoto.totalViagensAnalisadas === 'number' &&
          perfilRemoto.totalViagensAnalisadas > perfilLocal.totalViagensAnalisadas
        ) {
          guardarPerfilHabitos(perfilRemoto);
          return;
        }
      } catch {}
    }

    if (perfilLocal.totalViagensAnalisadas === 0 && !existingFile) return;

    const jsonBody = JSON.stringify(perfilLocal, null, 2);
    if (existingFile?.id) {
      await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
          existingFile.id
        )}?uploadType=media`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: jsonBody,
        }
      );
    } else {
      const boundary = '-------motoatlas_habitos_boundary_4412';
      const metadata = {
        name: HABITOS_DRIVE_FILENAME,
        parents: [folderId],
        mimeType: 'application/json',
      };
      const multipart =
        `--${boundary}\r\n` +
        `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\n` +
        `Content-Type: application/json\r\n\r\n` +
        `${jsonBody}\r\n` +
        `--${boundary}--`;

      await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipart,
      });
    }
  } catch {
    // Nunca bloqueia o fluxo offline local
  }
}

export async function exportarViagemAutomaticoParaDrive(
  viagem: ViagemGravada
): Promise<{ status: EstadoSyncDriveViagem; fileName?: string; erro?: string }> {
  const config = obterConfiguracaoDriveSolo();
  if (!config.autoSyncEnabled || !config.clientId) {
    return { status: 'desativado' };
  }

  const fileName = gerarNomeFicheiroGpxDrive(viagem);
  const gpxXmlContent = gerarConteudoGPX(viagem);

  try {
    if (!navigator.onLine) {
      throw new Error('Sem ligação à internet');
    }

    const token = await obterTokenValido();
    await arquivarGpxNoDrive(token, config.folderName, fileName, gpxXmlContent);
    void sincronizarHabitosComDrive(token);

    return { status: 'enviado', fileName };
  } catch (err: any) {
    guardarNaFilaPendente(viagem.id, fileName, gpxXmlContent);
    return {
      status: 'pendente',
      fileName,
      erro: err?.message || 'Falha na sincronização imediata',
    };
  }
}

function guardarNaFilaPendente(tripId: string, fileName: string, xmlContent: string): void {
  let fila: PendingGpxUpload[] = [];
  try {
    fila = JSON.parse(localStorage.getItem(STORAGE_KEYS.PENDING_QUEUE) || '[]');
  } catch {
    fila = [];
  }
  if (!fila.some((item) => item.fileName === fileName || (tripId && item.tripId === tripId))) {
    fila.push({ tripId, fileName, xmlContent, createdAt: Date.now() });
    localStorage.setItem(STORAGE_KEYS.PENDING_QUEUE, JSON.stringify(fila));
  }
}

export async function sincronizarPendentesDrive(): Promise<number> {
  let fila: PendingGpxUpload[] = [];
  try {
    fila = JSON.parse(localStorage.getItem(STORAGE_KEYS.PENDING_QUEUE) || '[]');
  } catch {
    fila = [];
  }
  if (!Array.isArray(fila) || fila.length === 0 || !navigator.onLine) return 0;

  const nomePasta = localStorage.getItem(STORAGE_KEYS.FOLDER_NAME) || 'MotoAtlas_Logs';
  let enviados = 0;
  const restantes: PendingGpxUpload[] = [];

  try {
    const token = await obterTokenValido();
    for (const item of fila) {
      try {
        await arquivarGpxNoDrive(token, nomePasta, item.fileName, item.xmlContent);
        enviados++;
      } catch {
        restantes.push(item);
      }
    }
    if (enviados > 0) {
      void sincronizarHabitosComDrive(token);
    }
  } catch {
    return 0;
  }

  localStorage.setItem(STORAGE_KEYS.PENDING_QUEUE, JSON.stringify(restantes));
  return enviados;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    sincronizarPendentesDrive();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      sincronizarPendentesDrive();
    }
  });
}