import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import type { UpdateCheckResult, UpdateProgress } from '../shared/types.js';

export const DEFAULT_GITHUB_REPO = 'bitenvictor/skills-solar-hub';

export function normalizeVersion(version: string): string {
  return version.trim().replace(/^[vV]/, '').split('-')[0] ?? '0.0.0';
}

export function compareSemver(a: string, b: string): number {
  const partsA = normalizeVersion(a)
    .split('.')
    .map((p) => Number.parseInt(p, 10) || 0);
  const partsB = normalizeVersion(b)
    .split('.')
    .map((p) => Number.parseInt(p, 10) || 0);
  const len = Math.max(partsA.length, partsB.length, 3);
  for (let i = 0; i < len; i++) {
    const numA = partsA[i] ?? 0;
    const numB = partsB[i] ?? 0;
    if (numA > numB) return 1;
    if (numA < numB) return -1;
  }
  return 0;
}

export interface GithubReleaseAssetLike {
  name?: string;
  browser_download_url?: string;
}

export function selectInstallerAsset(
  assets: GithubReleaseAssetLike[]
): { name: string; downloadUrl: string } | null {
  const valid = assets.filter(
    (a): a is { name: string; browser_download_url: string } =>
      typeof a.name === 'string' &&
      typeof a.browser_download_url === 'string' &&
      a.name.toLowerCase().endsWith('.exe') &&
      !a.name.toLowerCase().includes('uninstaller')
  );
  if (valid.length === 0) return null;

  const setupMatch = valid.find((a) => a.name.toLowerCase().includes('setup'));
  const chosen = setupMatch ?? valid[0];
  return { name: chosen.name, downloadUrl: chosen.browser_download_url };
}

export async function checkLatestGithubRelease(
  currentVersion: string,
  repo = DEFAULT_GITHUB_REPO
): Promise<UpdateCheckResult> {
  const fallback: UpdateCheckResult = {
    currentVersion: normalizeVersion(currentVersion),
    latestVersion: normalizeVersion(currentVersion),
    hasUpdate: false,
    releaseUrl: `https://github.com/${repo}/releases`,
    downloadUrl: null,
    assetName: null,
    releaseNotes: '',
  };

  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Skills-Solar-Hub/${fallback.currentVersion}`,
      },
    });
    if (!res.ok) {
      return {
        ...fallback,
        error: `Não foi possível verificar atualizações (HTTP ${res.status}).`,
      };
    }

    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      assets?: GithubReleaseAssetLike[];
    };

    const latestVersion = normalizeVersion(data.tag_name ?? currentVersion);
    const hasUpdate = compareSemver(latestVersion, fallback.currentVersion) > 0;
    const asset = Array.isArray(data.assets) ? selectInstallerAsset(data.assets) : null;

    return {
      currentVersion: fallback.currentVersion,
      latestVersion,
      hasUpdate,
      releaseUrl: data.html_url ?? fallback.releaseUrl,
      downloadUrl: asset?.downloadUrl ?? null,
      assetName: asset?.name ?? null,
      releaseNotes: typeof data.body === 'string' ? data.body : '',
    };
  } catch (err) {
    return {
      ...fallback,
      error: err instanceof Error ? err.message : 'Falha de rede ao verificar atualizações.',
    };
  }
}

function escapePsSingleQuoted(value: string): string {
  return value.replace(/'/g, "''");
}

export async function downloadAndLaunchInstaller(
  downloadUrl: string,
  assetName: string,
  onProgress: (progress: UpdateProgress) => void,
  onBeforeQuit: () => void,
  execPath = process.execPath
): Promise<void> {
  const safeName = path.basename(assetName || 'Skills.Solar.Hub.Setup.exe').replace(/[^a-zA-Z0-9._-]/g, '_');
  const destPath = path.join(os.tmpdir(), safeName);

  onProgress({ status: 'downloading', percent: 0, message: 'Iniciando download...' });

  const response = await fetch(downloadUrl, {
    headers: { 'User-Agent': 'Skills-Solar-Hub-Updater' },
  });
  if (!response.ok || !response.body) {
    const msg = `Falha ao baixar o instalador (HTTP ${response.status}).`;
    onProgress({ status: 'error', percent: 0, message: msg });
    throw new Error(msg);
  }

  const totalBytes = Number(response.headers.get('content-length') ?? '0') || 0;
  let downloaded = 0;
  let lastPercent = -1;

  const fileStream = fs.createWriteStream(destPath);
  const nodeStream = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);

  await new Promise<void>((resolve, reject) => {
    nodeStream.on('data', (chunk: Buffer) => {
      downloaded += chunk.length;
      if (totalBytes > 0) {
        const pct = Math.min(99, Math.round((downloaded / totalBytes) * 100));
        if (pct !== lastPercent) {
          lastPercent = pct;
          onProgress({ status: 'downloading', percent: pct, message: `Baixando atualização (${pct}%)...` });
        }
      }
    });
    nodeStream.on('error', reject);
    fileStream.on('error', reject);
    fileStream.on('finish', resolve);
    nodeStream.pipe(fileStream);
  });

  onProgress({ status: 'installing', percent: 100, message: 'Instalando e reiniciando...' });

  const execDir = path.dirname(execPath);
  const psScript = [
    'Start-Sleep -Milliseconds 1200',
    `Start-Process -FilePath '${escapePsSingleQuoted(destPath)}' -ArgumentList '/S' -Wait`,
    'Start-Sleep -Milliseconds 900',
    `if (Test-Path '${escapePsSingleQuoted(execPath)}') { Start-Process -FilePath '${escapePsSingleQuoted(execPath)}' -WorkingDirectory '${escapePsSingleQuoted(execDir)}' }`,
  ].join('; ');

  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', psScript],
    {
      detached: true,
      stdio: 'ignore',
    }
  );
  child.unref();

  onBeforeQuit();
}
