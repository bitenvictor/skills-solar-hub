import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import type { AgentSource, Skill } from '../shared/types.js';
import {
  getSkillDirs,
  inferSourceFromPath,
  isSupportedSkillFile,
  normalizePath,
  parseSkillFile,
} from './skillScanner.js';

export interface WatcherCallbacks {
  onSkillAdded: (skill: Skill) => void;
  onSkillUpdated: (skill: Skill) => void;
  onSkillRemoved: (filePath: string) => void;
  onDirRemoved: (dirPath: string) => void;
  onExecutionStart: (skillId: string, source: 'transcript', durationMs?: number) => void;
  getKnownSkills: () => Skill[];
}

export interface WatchersHandle {
  watchedDirs: string[];
  stop: () => Promise<void>;
}

const DEBOUNCE_MS = 150;
const TRANSCRIPT_EXECUTION_MS = 6000;
const IGNORED_CWD_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-electron',
  'release',
  'src',
  'server',
  'shared',
]);

function isTranscriptFile(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, '/').toLowerCase();
  return norm.endsWith('/.system_generated/logs/transcript.jsonl');
}

function collectInitialTranscriptOffsets(brainDir: string, offsets: Map<string, number>): void {
  if (!fs.existsSync(brainDir)) return;
  let convEntries: fs.Dirent[];
  try {
    convEntries = fs.readdirSync(brainDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of convEntries) {
    if (!entry.isDirectory()) continue;
    const transcriptPath = path.join(brainDir, entry.name, '.system_generated', 'logs', 'transcript.jsonl');
    if (fs.existsSync(transcriptPath)) {
      try {
        const stat = fs.statSync(transcriptPath);
        offsets.set(normalizePath(transcriptPath), stat.size);
      } catch {
        // Ignore transient read errors
      }
    }
  }
}

export function startWatchers(
  callbacks: WatcherCallbacks,
  sources?: AgentSource[]
): WatchersHandle {
  const effectiveSources: AgentSource[] = (
    sources ??
    getSkillDirs().map((d, i) => ({
      id: `default-${d.source}-${i}`,
      label: d.source,
      path: d.path,
      kind: d.source,
      enabled: true,
      exists: d.exists,
    }))
  ).filter((s) => s.enabled);

  const watchedDirs: string[] = [];
  const watchers: FSWatcher[] = [];
  const debounceTimers = new Map<string, NodeJS.Timeout>();
  const knownFileSet = new Set<string>(callbacks.getKnownSkills().map((s) => normalizePath(s.filePath)));

  const existingRoots = effectiveSources
    .map((s) => path.resolve(s.path))
    .filter((p) => {
      try {
        return fs.existsSync(p);
      } catch {
        return false;
      }
    });
  const uniqueExistingRoots = Array.from(new Set(existingRoots));

  const scheduleFileEvent = (rawPath: string, eventType: 'add' | 'change' | 'unlink') => {
    const resolved = path.resolve(rawPath);
    const norm = normalizePath(resolved);
    const existingTimer = debounceTimers.get(norm);
    if (existingTimer) clearTimeout(existingTimer);

    const timer = setTimeout(() => {
      debounceTimers.delete(norm);

      if (eventType === 'unlink') {
        knownFileSet.delete(norm);
        callbacks.onSkillRemoved(resolved);
        return;
      }

      const inferred = inferSourceFromPath(resolved, effectiveSources);
      if (!inferred) return;
      const parsed = parseSkillFile(resolved, inferred.source, inferred.pluginName, {
        disabled: inferred.disabled,
        sourceId: inferred.sourceId,
        fileKind: inferred.fileKind,
      });
      if (!parsed) return;

      if (eventType === 'add' && !knownFileSet.has(norm)) {
        knownFileSet.add(norm);
        callbacks.onSkillAdded(parsed);
      } else if (knownFileSet.has(norm)) {
        callbacks.onSkillUpdated(parsed);
      } else {
        knownFileSet.add(norm);
        callbacks.onSkillAdded(parsed);
      }
    }, DEBOUNCE_MS);

    debounceTimers.set(norm, timer);
  };

  // 1. Watch existing enabled skill root directories (chokidar v4: directory paths, no globs)
  if (uniqueExistingRoots.length > 0) {
    watchedDirs.push(...uniqueExistingRoots);
    const skillWatcher = chokidar.watch(uniqueExistingRoots, {
      ignoreInitial: true,
      persistent: true,
      depth: 5,
      awaitWriteFinish: {
        stabilityThreshold: 100,
        pollInterval: 40,
      },
    });

    skillWatcher
      .on('add', (filePath) => {
        if (isSupportedSkillFile(filePath)) scheduleFileEvent(filePath, 'add');
      })
      .on('change', (filePath) => {
        if (isSupportedSkillFile(filePath)) scheduleFileEvent(filePath, 'change');
      })
      .on('unlink', (filePath) => {
        if (isSupportedSkillFile(filePath)) scheduleFileEvent(filePath, 'unlink');
      })
      .on('unlinkDir', (dirPath) => {
        const dirNorm = normalizePath(dirPath);
        for (const known of Array.from(knownFileSet)) {
          if (known.startsWith(`${dirNorm}/`)) {
            knownFileSet.delete(known);
          }
        }
        callbacks.onDirRemoved(path.resolve(dirPath));
      })
      .on('error', (err) => {
        console.error('[watchers] Erro no watcher de skills:', err);
      });

    watchers.push(skillWatcher);
  }

  // 2. If an enabled local ./skills source does not exist yet, watch process.cwd() narrowly
  const localSkillsDir = path.resolve(process.cwd(), 'skills');
  const localSkillsNorm = normalizePath(localSkillsDir);
  const watchesLocal = effectiveSources.some(
    (s) => s.kind === 'local' && normalizePath(s.path) === localSkillsNorm
  );

  if (watchesLocal && !fs.existsSync(localSkillsDir)) {
    const cwdPath = path.resolve(process.cwd());
    const localWatcher = chokidar.watch(cwdPath, {
      ignoreInitial: true,
      persistent: true,
      depth: 4,
      ignored: (targetPath: string) => {
        const resolved = path.resolve(targetPath);
        if (resolved === cwdPath) return false;
        const rel = path.relative(cwdPath, resolved).replace(/\\/g, '/');
        const topSegment = rel.split('/')[0];
        if (IGNORED_CWD_DIRS.has(topSegment)) return true;
        if (topSegment.toLowerCase() !== 'skills') return true;
        return false;
      },
    });

    localWatcher
      .on('add', (filePath) => {
        const norm = normalizePath(filePath);
        if (norm.startsWith(`${localSkillsNorm}/`) && isSupportedSkillFile(filePath)) {
          scheduleFileEvent(filePath, 'add');
        }
      })
      .on('change', (filePath) => {
        const norm = normalizePath(filePath);
        if (norm.startsWith(`${localSkillsNorm}/`) && isSupportedSkillFile(filePath)) {
          scheduleFileEvent(filePath, 'change');
        }
      })
      .on('unlink', (filePath) => {
        const norm = normalizePath(filePath);
        if (norm.startsWith(`${localSkillsNorm}/`) && isSupportedSkillFile(filePath)) {
          scheduleFileEvent(filePath, 'unlink');
        }
      })
      .on('unlinkDir', (dirPath) => {
        const norm = normalizePath(dirPath);
        if (norm === localSkillsNorm || norm.startsWith(`${localSkillsNorm}/`)) {
          for (const known of Array.from(knownFileSet)) {
            if (known.startsWith(`${norm}/`)) {
              knownFileSet.delete(known);
            }
          }
          callbacks.onDirRemoved(path.resolve(dirPath));
        }
      })
      .on('error', (err) => {
        console.error('[watchers] Erro no watcher local ./skills:', err);
      });

    watchers.push(localWatcher);
    watchedDirs.push(`${localSkillsDir} (aguardando criação)`);
  }

  // 3. Watch Antigravity transcript.jsonl files (live tail only — never replay history)
  const brainDir = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
  const fileOffsets = new Map<string, number>();
  const lineRemainders = new Map<string, string>();

  if (fs.existsSync(brainDir)) {
    collectInitialTranscriptOffsets(brainDir, fileOffsets);
    watchedDirs.push(brainDir);

    const processAppendedBytes = (transcriptPath: string) => {
      const normKey = normalizePath(transcriptPath);
      let stat: fs.Stats;
      try {
        stat = fs.statSync(transcriptPath);
      } catch {
        return;
      }

      const prevOffset = fileOffsets.get(normKey) ?? 0;
      if (stat.size < prevOffset) {
        fileOffsets.set(normKey, 0);
        lineRemainders.delete(normKey);
      }

      const startOffset = fileOffsets.get(normKey) ?? 0;
      const bytesToRead = stat.size - startOffset;
      if (bytesToRead <= 0) return;

      let chunk = '';
      let fd: number | null = null;
      try {
        fd = fs.openSync(transcriptPath, 'r');
        const buffer = Buffer.alloc(bytesToRead);
        const bytesRead = fs.readSync(fd, buffer, 0, bytesToRead, startOffset);
        fileOffsets.set(normKey, startOffset + bytesRead);
        chunk = buffer.toString('utf8', 0, bytesRead);
      } catch {
        return;
      } finally {
        if (fd !== null) {
          try {
            fs.closeSync(fd);
          } catch {
            // ignore
          }
        }
      }

      const combined = (lineRemainders.get(normKey) ?? '') + chunk;
      const lines = combined.split(/\r?\n/);
      lineRemainders.set(normKey, lines.pop() ?? '');

      if (lines.length === 0) return;

      const skills = callbacks.getKnownSkills();
      const skillByNormPath = skills.map((s) => ({
        id: s.id,
        normFile: normalizePath(s.filePath),
      }));

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (!/(skill\.md|claude\.md|agents\.md|\.mdc|commands\/)/i.test(trimmed)) continue;

        const normalizedLine = trimmed.replace(/\\\\/g, '/').replace(/\\/g, '/').toLowerCase();
        const triggered = new Set<string>();

        for (const item of skillByNormPath) {
          if (normalizedLine.includes(item.normFile)) {
            triggered.add(item.id);
          }
        }

        if (triggered.size === 0) {
          try {
            const parsed = JSON.parse(trimmed) as unknown;
            const serialized = JSON.stringify(parsed).replace(/\\\\/g, '/').replace(/\\/g, '/').toLowerCase();
            for (const item of skillByNormPath) {
              if (serialized.includes(item.normFile)) {
                triggered.add(item.id);
              }
            }
          } catch {
            // Partial or non-JSON line; ignore safely
          }
        }

        for (const skillId of triggered) {
          callbacks.onExecutionStart(skillId, 'transcript', TRANSCRIPT_EXECUTION_MS);
        }
      }
    };

    let transcriptPermWarned = false;
    const transcriptWatcher = chokidar.watch(brainDir, {
      ignoreInitial: true,
      persistent: true,
      followSymlinks: false,
      depth: 3,
      ignored: (targetPath: string) => {
        const norm = targetPath.replace(/\\/g, '/').toLowerCase();
        const brainNorm = brainDir.replace(/\\/g, '/').toLowerCase();
        if (norm === brainNorm) return false;
        const rel = norm.startsWith(`${brainNorm}/`) ? norm.slice(brainNorm.length + 1) : '';
        if (!rel) return false;
        const parts = rel.split('/');
        if (parts.length === 1) return false;
        if (parts.length === 2) return parts[1] !== '.system_generated';
        if (parts.length === 3) return parts[2] !== 'logs';
        if (parts.length === 4) return parts[3] !== 'transcript.jsonl';
        return true;
      },
    });

    transcriptWatcher
      .on('add', (filePath) => {
        if (!isTranscriptFile(filePath)) return;
        const normKey = normalizePath(filePath);
        if (!fileOffsets.has(normKey)) {
          fileOffsets.set(normKey, 0);
        }
        processAppendedBytes(filePath);
      })
      .on('change', (filePath) => {
        if (isTranscriptFile(filePath)) {
          processAppendedBytes(filePath);
        }
      })
      .on('error', (err) => {
        const code = (err as NodeJS.ErrnoException | null)?.code;
        if (code === 'EPERM' || code === 'EACCES') {
          if (!transcriptPermWarned) {
            transcriptPermWarned = true;
            console.warn(
              `[watchers] Acesso restrito ao monitorar alguns diretórios em ${brainDir} (${code}); ignorando pastas sem permissão.`
            );
          }
          return;
        }
        console.error('[watchers] Erro no watcher de transcripts:', err);
      });

    watchers.push(transcriptWatcher);
  }

  return {
    watchedDirs,
    stop: async () => {
      for (const timer of debounceTimers.values()) {
        clearTimeout(timer);
      }
      debounceTimers.clear();
      await Promise.allSettled(watchers.map((w) => w.close()));
    },
  };
}
