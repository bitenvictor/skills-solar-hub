import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Skill } from '../shared/types.js';

export interface TrashEntry {
  trashId: string;
  originalDirPath: string;
  trashDirPath: string;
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

function moveDirSafe(src: string, dest: string): void {
  const resolvedSrc = path.resolve(src);
  const resolvedDest = path.resolve(dest);
  fs.mkdirSync(path.dirname(resolvedDest), { recursive: true });

  try {
    fs.renameSync(resolvedSrc, resolvedDest);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === 'EXDEV') {
      fs.cpSync(resolvedSrc, resolvedDest, { recursive: true, force: true });
      fs.rmSync(resolvedSrc, { recursive: true, force: true });
      return;
    }
    throw err;
  }
}

export function softDeleteSkill(
  skill: Skill,
  trashRoot = DEFAULT_TRASH_ROOT
): { trashId: string; skillName: string } {
  const srcDir = path.resolve(skill.dirPath);
  if (!fs.existsSync(srcDir)) {
    throw new Error(`Pasta da skill "${skill.name}" não encontrada em ${srcDir}.`);
  }

  const trashId = crypto.randomUUID();
  const folderName = path.basename(srcDir);
  const trashContainerDir = path.join(trashRoot, trashId);
  const trashDirPath = path.join(trashContainerDir, folderName);

  try {
    moveDirSafe(srcDir, trashDirPath);
  } catch (err) {
    throw formatFsError(err, `mover "${skill.name}" para a lixeira`);
  }

  trashRegistry.set(trashId, {
    trashId,
    originalDirPath: srcDir,
    trashDirPath,
    trashContainerDir,
    skillName: skill.name,
    deletedAt: new Date().toISOString(),
  });

  return { trashId, skillName: skill.name };
}

export function restoreSkill(trashId: string): { originalDirPath: string; skillName: string } {
  const entry = trashRegistry.get(trashId);
  if (!entry) {
    throw new Error('Item da lixeira não encontrado ou já restaurado.');
  }
  if (!fs.existsSync(entry.trashDirPath)) {
    trashRegistry.delete(trashId);
    throw new Error(`Os arquivos de "${entry.skillName}" não existem mais na lixeira.`);
  }
  if (fs.existsSync(entry.originalDirPath)) {
    throw new Error(`Já existe uma pasta em "${entry.originalDirPath}".`);
  }

  try {
    moveDirSafe(entry.trashDirPath, entry.originalDirPath);
    try {
      fs.rmSync(entry.trashContainerDir, { recursive: true, force: true });
    } catch {
      // ignore empty container cleanup error
    }
  } catch (err) {
    throw formatFsError(err, `restaurar "${entry.skillName}"`);
  }

  trashRegistry.delete(trashId);
  return { originalDirPath: entry.originalDirPath, skillName: entry.skillName };
}

export function toggleSkillDisabled(skill: Skill): { disabled: boolean; newDirPath: string } {
  const srcDir = path.resolve(skill.dirPath);
  if (!fs.existsSync(srcDir)) {
    throw new Error(`Pasta da skill "${skill.name}" não encontrada em ${srcDir}.`);
  }

  const folderName = path.basename(srcDir);
  const parentDir = path.dirname(srcDir);
  const isCurrentlyDisabled =
    Boolean(skill.disabled) || path.basename(parentDir).toLowerCase() === '_disabled';

  if (!isCurrentlyDisabled) {
    const disabledParent = path.join(parentDir, '_disabled');
    const destDir = path.join(disabledParent, folderName);
    if (fs.existsSync(destDir)) {
      throw new Error(`Já existe uma skill desativada com o nome "${folderName}".`);
    }
    try {
      moveDirSafe(srcDir, destDir);
      return { disabled: true, newDirPath: destDir };
    } catch (err) {
      throw formatFsError(err, `desativar "${skill.name}"`);
    }
  }

  // Re-enable: move out of _disabled back into grandparent
  const grandparentDir = path.dirname(parentDir);
  const destDir = path.join(grandparentDir, folderName);
  if (fs.existsSync(destDir)) {
    throw new Error(`Já existe uma skill ativa com o nome "${folderName}".`);
  }

  try {
    moveDirSafe(srcDir, destDir);
    // Remove _disabled directory if now empty
    try {
      const remaining = fs.readdirSync(parentDir);
      if (remaining.length === 0) {
        fs.rmdirSync(parentDir);
      }
    } catch {
      // ignore cleanup error
    }
    return { disabled: false, newDirPath: destDir };
  } catch (err) {
    throw formatFsError(err, `ativar "${skill.name}"`);
  }
}

function getUniqueCopyPath(targetDir: string, folderName: string): string {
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

export function transferSkill(
  skill: Skill,
  targetDir: string,
  mode: 'copy' | 'move'
): { newDirPath: string; mode: 'copy' | 'move' } {
  const srcDir = path.resolve(skill.dirPath);
  if (!fs.existsSync(srcDir)) {
    throw new Error(`Pasta da skill "${skill.name}" não encontrada em ${srcDir}.`);
  }

  const resolvedTarget = path.resolve(targetDir);
  const folderName = path.basename(srcDir);

  try {
    fs.mkdirSync(resolvedTarget, { recursive: true });
  } catch (err) {
    throw formatFsError(err, `acessar pasta de destino "${resolvedTarget}"`);
  }

  if (mode === 'copy') {
    const destDir = getUniqueCopyPath(resolvedTarget, folderName);
    try {
      fs.cpSync(srcDir, destDir, { recursive: true });
      return { newDirPath: destDir, mode };
    } catch (err) {
      throw formatFsError(err, `clonar "${skill.name}"`);
    }
  }

  const destDir = path.join(resolvedTarget, folderName);
  if (path.resolve(destDir).toLowerCase() === srcDir.toLowerCase()) {
    return { newDirPath: srcDir, mode };
  }
  if (fs.existsSync(destDir)) {
    throw new Error(
      `Já existe uma skill chamada "${folderName}" na pasta de destino "${resolvedTarget}".`
    );
  }

  try {
    moveDirSafe(srcDir, destDir);
    return { newDirPath: destDir, mode };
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
