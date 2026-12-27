import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Skill } from '../shared/types.js';

export interface TrashEntry {
  trashId: string;
  isFile: boolean;
  originalPath: string;
  trashPath: string;
  trashContainerDir: string;
  skillName: string;
  deletedAt: string;
}

const DEFAULT_TRASH_ROOT = path.join(os.homedir(), '.skills-solar-hub', 'trash');
const trashRegistry = new Map<string, TrashEntry>();

function formatFsError(err: unknown, action: string): Error {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  if (code === 'EACCES' || code === 'EPERM') {
    return new Error(
      `Permissão negada ao ${action}. Pastas protegidas ou do sistema (builtin) não podem ser alteradas.`
    );
  }
  if (code === 'ENOENT') {
    return new Error(`Diretório ou arquivo não encontrado ao ${action}.`);
  }
  if (code === 'EBUSY') {
    return new Error(`O arquivo está em uso por outro processo ao ${action}.`);
  }
  const msg = err instanceof Error ? err.message : String(err);
  return new Error(`Erro ao ${action}: ${msg}`);
}

function moveEntrySafe(src: string, dest: string, isFile: boolean): void {
  const resolvedSrc = path.resolve(src);
  const resolvedDest = path.resolve(dest);
  fs.mkdirSync(path.dirname(resolvedDest), { recursive: true });

  try {
    fs.renameSync(resolvedSrc, resolvedDest);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === 'EXDEV') {
      if (isFile) {
        fs.copyFileSync(resolvedSrc, resolvedDest);
        fs.unlinkSync(resolvedSrc);
      } else {
        fs.cpSync(resolvedSrc, resolvedDest, { recursive: true, force: true });
        fs.rmSync(resolvedSrc, { recursive: true, force: true });
      }
      return;
    }
    throw err;
  }
}

export function softDeleteSkill(
  skill: Skill,
  trashRoot = DEFAULT_TRASH_ROOT
): { trashId: string; skillName: string } {
  const isFile = skill.fileKind === 'file';
  const srcPath = path.resolve(isFile ? skill.filePath : skill.dirPath);
  if (!fs.existsSync(srcPath)) {
    throw new Error(
      `${isFile ? 'Arquivo' : 'Pasta'} da skill "${skill.name}" não encontrado em ${srcPath}.`
    );
  }

  const trashId = crypto.randomUUID();
  const baseName = path.basename(srcPath);
  const trashContainerDir = path.join(trashRoot, trashId);
  const trashPath = path.join(trashContainerDir, baseName);

  try {
    moveEntrySafe(srcPath, trashPath, isFile);
  } catch (err) {
    throw formatFsError(err, `mover "${skill.name}" para a lixeira`);
  }

  trashRegistry.set(trashId, {
    trashId,
    isFile,
    originalPath: srcPath,
    trashPath,
    trashContainerDir,
    skillName: skill.name,
    deletedAt: new Date().toISOString(),
  });

  return { trashId, skillName: skill.name };
}

export function restoreSkill(trashId: string): {
  originalPath: string;
  originalDirPath: string;
  skillName: string;
  isFile: boolean;
} {
  const entry = trashRegistry.get(trashId);
  if (!entry) {
    throw new Error('Item da lixeira não encontrado ou já restaurado.');
  }
  if (!fs.existsSync(entry.trashPath)) {
    trashRegistry.delete(trashId);
    throw new Error(`Os arquivos de "${entry.skillName}" não existem mais na lixeira.`);
  }
  if (fs.existsSync(entry.originalPath)) {
    throw new Error(`Já existe um item em "${entry.originalPath}".`);
  }

  try {
    moveEntrySafe(entry.trashPath, entry.originalPath, entry.isFile);
    try {
      fs.rmSync(entry.trashContainerDir, { recursive: true, force: true });
    } catch {
      // ignore empty container cleanup error
    }
  } catch (err) {
    throw formatFsError(err, `restaurar "${entry.skillName}"`);
  }

  trashRegistry.delete(trashId);
  return {
    originalPath: entry.originalPath,
    originalDirPath: entry.isFile ? path.dirname(entry.originalPath) : entry.originalPath,
    skillName: entry.skillName,
    isFile: entry.isFile,
  };
}

export function toggleSkillDisabled(skill: Skill): {
  disabled: boolean;
  newDirPath: string;
  newFilePath: string;
} {
  const isFile = skill.fileKind === 'file';
  const srcPath = path.resolve(isFile ? skill.filePath : skill.dirPath);
  if (!fs.existsSync(srcPath)) {
    throw new Error(
      `${isFile ? 'Arquivo' : 'Pasta'} da skill "${skill.name}" não encontrado em ${srcPath}.`
    );
  }

  const baseName = path.basename(srcPath);
  const parentDir = path.dirname(srcPath);
  const isCurrentlyDisabled =
    Boolean(skill.disabled) || path.basename(parentDir).toLowerCase() === '_disabled';

  if (!isCurrentlyDisabled) {
    const disabledParent = path.join(parentDir, '_disabled');
    const destPath = path.join(disabledParent, baseName);
    if (fs.existsSync(destPath)) {
      throw new Error(`Já existe uma skill desativada com o nome "${baseName}".`);
    }
    try {
      moveEntrySafe(srcPath, destPath, isFile);
      return {
        disabled: true,
        newDirPath: isFile ? path.dirname(destPath) : destPath,
        newFilePath: isFile ? destPath : path.join(destPath, path.basename(skill.filePath)),
      };
    } catch (err) {
      throw formatFsError(err, `desativar "${skill.name}"`);
    }
  }

  const grandparentDir = path.dirname(parentDir);
  const destPath = path.join(grandparentDir, baseName);
  if (fs.existsSync(destPath)) {
    throw new Error(`Já existe uma skill ativa com o nome "${baseName}".`);
  }

  try {
    moveEntrySafe(srcPath, destPath, isFile);
    try {
      const remaining = fs.readdirSync(parentDir);
      if (remaining.length === 0) {
        fs.rmdirSync(parentDir);
      }
    } catch {
      // ignore cleanup error
    }
    return {
      disabled: false,
      newDirPath: isFile ? path.dirname(destPath) : destPath,
      newFilePath: isFile ? destPath : path.join(destPath, path.basename(skill.filePath)),
    };
  } catch (err) {
    throw formatFsError(err, `ativar "${skill.name}"`);
  }
}

function getUniqueCopyFolderPath(targetDir: string, folderName: string): string {
  const initial = path.join(targetDir, folderName);
  if (!fs.existsSync(initial)) return initial;

  let candidate = path.join(targetDir, `${folderName}-copy`);
  if (!fs.existsSync(candidate)) return candidate;

  let suffix = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(targetDir, `${folderName}-copy-${suffix}`);
    suffix += 1;
  }
  return candidate;
}

function getUniqueCopyFilePath(targetDir: string, fileName: string): string {
  const initial = path.join(targetDir, fileName);
  if (!fs.existsSync(initial)) return initial;

  const parsed = path.parse(fileName);
  let candidate = path.join(targetDir, `${parsed.name}-copy${parsed.ext}`);
  if (!fs.existsSync(candidate)) return candidate;

  let suffix = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(targetDir, `${parsed.name}-copy-${suffix}${parsed.ext}`);
    suffix += 1;
  }
  return candidate;
}

export function transferSkill(
  skill: Skill,
  targetDir: string,
  mode: 'copy' | 'move'
): { newDirPath: string; newFilePath: string; mode: 'copy' | 'move' } {
  const isFile = skill.fileKind === 'file';
  const srcPath = path.resolve(isFile ? skill.filePath : skill.dirPath);
  if (!fs.existsSync(srcPath)) {
    throw new Error(
      `${isFile ? 'Arquivo' : 'Pasta'} da skill "${skill.name}" não encontrado em ${srcPath}.`
    );
  }

  const resolvedTarget = path.resolve(targetDir);
  const baseName = path.basename(srcPath);

  try {
    fs.mkdirSync(resolvedTarget, { recursive: true });
  } catch (err) {
    throw formatFsError(err, `acessar pasta de destino "${resolvedTarget}"`);
  }

  if (mode === 'copy') {
    const destPath = isFile
      ? getUniqueCopyFilePath(resolvedTarget, baseName)
      : getUniqueCopyFolderPath(resolvedTarget, baseName);
    try {
      if (isFile) {
        fs.copyFileSync(srcPath, destPath);
        return { newDirPath: path.dirname(destPath), newFilePath: destPath, mode };
      }
      fs.cpSync(srcPath, destPath, { recursive: true });
      return {
        newDirPath: destPath,
        newFilePath: path.join(destPath, path.basename(skill.filePath)),
        mode,
      };
    } catch (err) {
      throw formatFsError(err, `clonar "${skill.name}"`);
    }
  }

  const destPath = path.join(resolvedTarget, baseName);
  if (path.resolve(destPath).toLowerCase() === srcPath.toLowerCase()) {
    return { newDirPath: skill.dirPath, newFilePath: skill.filePath, mode };
  }
  if (fs.existsSync(destPath)) {
    throw new Error(
      `Já existe uma skill chamada "${baseName}" na pasta de destino "${resolvedTarget}".`
    );
  }

  try {
    moveEntrySafe(srcPath, destPath, isFile);
    return {
      newDirPath: isFile ? path.dirname(destPath) : destPath,
      newFilePath: isFile ? destPath : path.join(destPath, path.basename(skill.filePath)),
      mode,
    };
  } catch (err) {
    throw formatFsError(err, `mover "${skill.name}"`);
  }
}

export function revealInExplorer(filePath: string): void {
  const normalized = path.normalize(path.resolve(filePath));
  if (process.platform === 'win32') {
    const child = spawn('explorer.exe', ['/select,', normalized], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return;
  }
  if (process.platform === 'darwin') {
    const child = spawn('open', ['-R', normalized], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return;
  }
  const child = spawn('xdg-open', [path.dirname(normalized)], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
}
