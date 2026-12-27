import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AgentProfile, Category, Skill } from '../../shared/types';
import { AgentIcon } from './AgentManagerModal';

export interface HoveredPlanetInfo {
  skill: Skill;
  x: number;
  y: number;
}

export interface ZoomCommand {
  type: 'in' | 'out' | 'reset';
  nonce: number;
}

export interface FocusCommand {
  skillId: string;
  nonce: number;
}

interface SolarSystemCanvasProps {
  activeAgent: AgentProfile | null;
  skills: Skill[];
  exitingSkills: Skill[];
  categories: Category[];
  activeSkillIds: string[];
  newlyAddedSkillIds: Set<string>;
  recentlyCompletedSkillIds: Set<string>;
  selectedCategoryId: string | null;
  selectedSkillId: string | null;
  matchingSkillIds: Set<string>;
  hasActiveFilter: boolean;
  isPaused: boolean;
  zoomCommand: ZoomCommand | null;
  focusCommand: FocusCommand | null;
  onSelectSkill: (skillId: string) => void;
  onSelectCategory: (categoryId: string | null) => void;
  onHoverSkill: (info: HoveredPlanetInfo | null) => void;
}

interface Star {
  x: number;
  y: number;
  r: number;
  opacity: number;
  color: string;
  twinkle: boolean;
  delay: string;
}

// Deterministic PRNG (Mulberry32) so stardust never flickers or jumps
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Warm editorial stardust palette
const DUST_COLORS = ['#F6FFEA', '#FFDE96', '#D8C7A6', '#62C4DA', '#F6FFEA'];
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 3.2;
const SIDEBAR_WIDTH_PX = 240; // matches Tailwind w-60 on md+
const TOP_HUD_RESERVE_PX = 76;
const ROW_START_X = 96;

function computeRowSpacing(count: number): number {
  if (count <= 7) return 76;
  if (count <= 13) return 56;
  if (count <= 19) return 46;
  return 42;
}

function getUsableOffsets(w: number, h: number) {
  const isDesktop = w >= 768;
  const leftInset = isDesktop ? SIDEBAR_WIDTH_PX : 0;
  const topInset = TOP_HUD_RESERVE_PX;
  const offsetPxX = leftInset / 2;
  const offsetPxY = topInset / 2;
  const usableW = Math.max(280, w - leftInset - 72);
  const usableH = Math.max(260, h - topInset - 72);
  return { leftInset, topInset, offsetPxX, offsetPxY, usableW, usableH };
}

export function SolarSystemCanvas({
  activeAgent,
  skills,
  exitingSkills,
  categories,
  activeSkillIds,
  newlyAddedSkillIds,
  recentlyCompletedSkillIds,
  selectedCategoryId,
  selectedSkillId,
  matchingSkillIds,
  hasActiveFilter,
  isPaused,
  zoomCommand,
  focusCommand,
  onSelectSkill,
  onSelectCategory,
  onHoverSkill,
}: SolarSystemCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const [hoveredSkillId, setHoveredSkillId] = useState<string | null>(null);
  const [hoveredCategoryId, setHoveredCategoryId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isZoomedIn, setIsZoomedIn] = useState(false);

  // Camera state held in refs for 60fps silky pan/zoom
  const viewportRef = useRef({ w: 1280, h: 720 });
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1 });
  const cameraTargetRef = useRef<{ x: number; y: number; zoom: number } | null>(null);
  const userHasZoomedRef = useRef(false);
  const zoomThresholdRef = useRef(false);

  // Planet orbital angles & smoothly interpolated current coordinates
  const anglesRef = useRef<Map<string, number>>(new Map());
  const positionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const planetGroupRefs = useRef<Map<string, SVGGElement>>(new Map());
  const beamOuterRefs = useRef<Map<string, SVGPathElement>>(new Map());
  const beamMidRefs = useRef<Map<string, SVGPathElement>>(new Map());
  const beamCoreRefs = useRef<Map<string, SVGPathElement>>(new Map());
  const beamPulseARefs = useRef<Map<string, SVGCircleElement>>(new Map());
  const beamPulseBRefs = useRef<Map<string, SVGCircleElement>>(new Map());

  // Pointer drag state
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startCamX: number;
    startCamY: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startClientX: 0,
    startClientY: 0,
    startCamX: 0,
    startCamY: 0,
    moved: false,
  });

  // Live props mirrors for rAF loop
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;

  const selectedCategoryIdRef = useRef(selectedCategoryId);
  selectedCategoryIdRef.current = selectedCategoryId;

  const [rowLabelsVisible, setRowLabelsVisible] = useState(false);
  const rowLabelsVisibleRef = useRef(false);
  rowLabelsVisibleRef.current = rowLabelsVisible;

  const activeSet = useMemo(() => new Set(activeSkillIds), [activeSkillIds]);
  const activeSkillIdsRef = useRef(activeSkillIds);
  activeSkillIdsRef.current = activeSkillIds;

  const categoryMap = useMemo(() => {
    const map = new Map<string, Category>();
    for (const cat of categories) {
      map.set(cat.id, cat);
    }
    return map;
  }, [categories]);

  const maxOrbitRadius = useMemo(() => {
    if (categories.length === 0) return 380;
    return Math.max(...categories.map((c) => c.orbitRadius), 200);
  }, [categories]);

  // Combined list includes exiting skills so fade-out plays smoothly
  const renderSkills = useMemo(() => {
    if (exitingSkills.length === 0) return skills;
    const activeIds = new Set(skills.map((s) => s.id));
    return [...skills, ...exitingSkills.filter((s) => !activeIds.has(s.id))];
  }, [skills, exitingSkills]);

  const renderSkillsRef = useRef(renderSkills);
  renderSkillsRef.current = renderSkills;

  const exitingIdSet = useMemo(
    () => new Set(exitingSkills.map((s) => s.id)),
    [exitingSkills]
  );

  const categoryMapRef = useRef(categoryMap);
  categoryMapRef.current = categoryMap;

  // Deterministic horizontal row layout for selected category
  const rowLayout = useMemo(() => {
    if (!selectedCategoryId) {
      return {
        items: [] as Skill[],
        indexById: new Map<string, number>(),
        targets: new Map<string, { x: number; y: number }>(),
        spacing: 56,
        endX: ROW_START_X,
      };
    }

    const items = skills
      .filter((s) => s.categoryId === selectedCategoryId)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

    const spacing = computeRowSpacing(items.length);
    const indexById = new Map<string, number>();
    const targets = new Map<string, { x: number; y: number }>();

    items.forEach((skill, idx) => {
      indexById.set(skill.id, idx);
      targets.set(skill.id, { x: ROW_START_X + idx * spacing, y: 0 });
    });

    const endX =
      items.length > 0 ? ROW_START_X + (items.length - 1) * spacing : ROW_START_X;

    return { items, indexById, targets, spacing, endX };
  }, [selectedCategoryId, skills]);

  const rowTargetsRef = useRef(rowLayout.targets);
  rowTargetsRef.current = rowLayout.targets;

  const selectedCategory = useMemo(
    () => (selectedCategoryId ? categoryMap.get(selectedCategoryId) ?? null : null),
    [selectedCategoryId, categoryMap]
  );

  // Subtle warm stardust generated once
  const stars = useMemo<Star[]>(() => {
    const rng = createRng(20261226);
    const list: Star[] = [];
    for (let i = 0; i < 210; i++) {
      const spread = 2400;
      const x = (rng() - 0.5) * spread;
      const y = (rng() - 0.5) * spread;
      const layer = rng();
      const r =
        layer > 0.92
          ? 1.45 + rng() * 0.65
          : layer > 0.6
          ? 0.9 + rng() * 0.45
          : 0.55 + rng() * 0.3;
      const opacity = layer > 0.9 ? 0.45 + rng() * 0.2 : 0.14 + rng() * 0.24;
      const color = DUST_COLORS[Math.floor(rng() * DUST_COLORS.length)] ?? '#F6FFEA';
      const twinkle = rng() > 0.88;
      const delay = `${(rng() * 6).toFixed(2)}s`;
      list.push({ x, y, r, opacity, color, twinkle, delay });
    }
    return list;
  }, []);

  // Initialize orbital angles for new skills without resetting existing ones
  useEffect(() => {
    const angles = anglesRef.current;
    const positions = positionsRef.current;
    for (const s of renderSkills) {
      if (!angles.has(s.id)) {
        angles.set(s.id, s.angleOffset);
      }
      if (!positions.has(s.id)) {
        const cat = categoryMap.get(s.categoryId);
        const radius = cat ? cat.orbitRadius : 160;
        const a = angles.get(s.id) ?? s.angleOffset;
        positions.set(s.id, {
          x: Math.cos(a) * radius,
          y: Math.sin(a) * radius,
        });
      }
    }
  }, [renderSkills, categoryMap]);

  // Compute camera target to frame either the full orbital chart or focused horizontal row
  const computeDefaultCamera = useCallback(
    (w: number, h: number, catId: string | null, rowEndX: number, rowCount: number) => {
      const { offsetPxX, offsetPxY, usableW, usableH } = getUsableOffsets(w, h);

      if (catId && rowCount > 0) {
        const xMin = -54; // Agente IA + subtle left breathing room
        const xMax = rowEndX + 86; // Last planet + angled label room
        const spanX = Math.max(260, xMax - xMin);
        const spanY = rowCount > 7 ? 260 : 190;
        const zoom = Math.min(
          1.32,
          Math.max(MIN_ZOOM, Math.min(usableW / spanX, usableH / spanY))
        );
        const worldCenterX = (xMin + xMax) / 2;
        const worldCenterY = 0;
        return {
          x: worldCenterX - offsetPxX / zoom,
          y: worldCenterY - offsetPxY / zoom,
          zoom,
        };
      }

      const diameter = (maxOrbitRadius + 46) * 2;
      const zoom = Math.min(
        1.15,
        Math.max(MIN_ZOOM, Math.min(usableW / diameter, usableH / diameter))
      );
      return {
        x: -offsetPxX / zoom,
        y: -offsetPxY / zoom,
        zoom,
      };
    },
    [maxOrbitRadius]
  );

  const applyViewBox = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const { w, h } = viewportRef.current;
    const { x, y, zoom } = cameraRef.current;
    const vw = w / zoom;
    const vh = h / zoom;
    svg.setAttribute('viewBox', `${x - vw / 2} ${y - vh / 2} ${vw} ${vh}`);

    const zoomedNow = zoom >= 1.24;
    if (zoomedNow !== zoomThresholdRef.current) {
      zoomThresholdRef.current = zoomedNow;
      setIsZoomedIn(zoomedNow);
    }
  }, []);

  // ResizeObserver keeps viewBox crisp and auto-frames before manual zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      viewportRef.current = {
        w: Math.max(1, rect.width),
        h: Math.max(1, rect.height),
      };
      if (!userHasZoomedRef.current && !cameraTargetRef.current) {
        cameraRef.current = computeDefaultCamera(
          viewportRef.current.w,
          viewportRef.current.h,
          selectedCategoryIdRef.current,
          rowLayout.endX,
          rowLayout.items.length
        );
      }
      applyViewBox();
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [applyViewBox, computeDefaultCamera, rowLayout.endX, rowLayout.items.length]);

  // Refit smoothly on first load when categories arrive
  const didAutoFitRef = useRef(false);
  useEffect(() => {
    if (categories.length > 0 && !didAutoFitRef.current && !userHasZoomedRef.current) {
      didAutoFitRef.current = true;
      cameraTargetRef.current = computeDefaultCamera(
        viewportRef.current.w,
        viewportRef.current.h,
        selectedCategoryId,
        rowLayout.endX,
        rowLayout.items.length
      );
    }
  }, [categories.length, computeDefaultCamera, selectedCategoryId, rowLayout.endX, rowLayout.items.length]);

  // Smoothly auto-frame whenever switching category focus / returning to "Todas"
  const prevSelectedCategoryRef = useRef<string | null>(selectedCategoryId);
  useEffect(() => {
    if (prevSelectedCategoryRef.current === selectedCategoryId) return;
    prevSelectedCategoryRef.current = selectedCategoryId;
    rowLabelsVisibleRef.current = false;
    setRowLabelsVisible(false);
    userHasZoomedRef.current = false;
    focusTargetSkillIdRef.current = null;
    cameraTargetRef.current = computeDefaultCamera(
      viewportRef.current.w,
      viewportRef.current.h,
      selectedCategoryId,
      rowLayout.endX,
      rowLayout.items.length
    );
  }, [selectedCategoryId, rowLayout.endX, rowLayout.items.length, computeDefaultCamera]);

  // Programmatic zoom / reset commands from TopHud
  useEffect(() => {
    if (!zoomCommand) return;
    if (zoomCommand.type === 'reset') {
      userHasZoomedRef.current = false;
      focusTargetSkillIdRef.current = null;
      cameraTargetRef.current = computeDefaultCamera(
        viewportRef.current.w,
        viewportRef.current.h,
        selectedCategoryIdRef.current,
        rowLayout.endX,
        rowLayout.items.length
      );
      return;
    }
    userHasZoomedRef.current = true;
    const baseZoom = cameraTargetRef.current?.zoom ?? cameraRef.current.zoom;
    const nextZoom =
      zoomCommand.type === 'in'
        ? Math.min(MAX_ZOOM, baseZoom * 1.28)
        : Math.max(MIN_ZOOM, baseZoom / 1.28);
    cameraTargetRef.current = {
      x: cameraRef.current.x,
      y: cameraRef.current.y,
      zoom: nextZoom,
    };
  }, [zoomCommand, computeDefaultCamera, rowLayout.endX, rowLayout.items.length]);

  // Programmatic focus on a planet (search Enter, active execution pill click)
  const focusTargetSkillIdRef = useRef<string | null>(null);
  const focusStopAtRef = useRef<number>(0);

  useEffect(() => {
    if (!focusCommand) return;
    userHasZoomedRef.current = true;
    focusTargetSkillIdRef.current = focusCommand.skillId;
    focusStopAtRef.current = performance.now() + 950;
  }, [focusCommand]);

  // Main 60fps orbital / horizontal-row interpolation & camera animation loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const angles = anglesRef.current;
      const positions = positionsRef.current;
      const list = renderSkillsRef.current;
      const catMap = categoryMapRef.current;
      const paused = isPausedRef.current;
      const activeCatId = selectedCategoryIdRef.current;
      const rowTargets = rowTargetsRef.current;
      const posLerp = 1 - Math.exp(-5.5 * dt);
      let maxRowDist = 0;
      let focusedRowCount = 0;

      // Update planet coordinates directly on SVG DOM nodes
      for (let i = 0; i < list.length; i++) {
        const skill = list[i];
        let angle = angles.get(skill.id);
        if (angle === undefined) {
          angle = skill.angleOffset;
          angles.set(skill.id, angle);
        }
        // Keep orbital phase ticking gently even when another category is focused
        if (!paused) {
          angle += skill.orbitSpeed * dt;
          angles.set(skill.id, angle);
        }

        const cat = catMap.get(skill.categoryId);
        const radius = cat ? cat.orbitRadius : 160;
        const rowTarget =
          activeCatId && skill.categoryId === activeCatId
            ? rowTargets.get(skill.id)
            : undefined;

        const targetX = rowTarget ? rowTarget.x : Math.cos(angle) * radius;
        const targetY = rowTarget ? rowTarget.y : Math.sin(angle) * radius;

        let cur = positions.get(skill.id);
        if (!cur) {
          cur = { x: targetX, y: targetY };
          positions.set(skill.id, cur);
        } else {
          cur.x += (targetX - cur.x) * posLerp;
          cur.y += (targetY - cur.y) * posLerp;
          if (Math.abs(targetX - cur.x) < 0.08 && Math.abs(targetY - cur.y) < 0.08) {
            cur.x = targetX;
            cur.y = targetY;
          }
        }

        if (rowTarget) {
          focusedRowCount++;
          const dist = Math.hypot(targetX - cur.x, targetY - cur.y);
          if (dist > maxRowDist) maxRowDist = dist;
        }

        const groupEl = planetGroupRefs.current.get(skill.id);
        if (groupEl) {
          groupEl.setAttribute(
            'transform',
            `translate(${cur.x.toFixed(2)}, ${cur.y.toFixed(2)})`
          );
        }
      }

      if (
        activeCatId &&
        !rowLabelsVisibleRef.current &&
        focusedRowCount > 0 &&
        maxRowDist < 2.2
      ) {
        rowLabelsVisibleRef.current = true;
        setRowLabelsVisible(true);
      }

      // Sync active execution filament & traveling pearl dots with live planet coords
      const runningIds = activeSkillIdsRef.current;
      const pulsePhaseA = (now * 0.00072) % 1;
      const pulsePhaseB = (pulsePhaseA + 0.5) % 1;
      const dashOffset = -((now * 0.036) % 18);
      const moteScale = 1 / Math.sqrt(Math.max(0.5, cameraRef.current.zoom));
      const rAStr = (3.4 * moteScale).toFixed(2);
      const rBStr = (2.6 * moteScale).toFixed(2);
      for (let i = 0; i < runningIds.length; i++) {
        const id = runningIds[i];
        const pos = positions.get(id);
        if (!pos) continue;
        const pathD = `M 0 0 L ${pos.x.toFixed(2)} ${pos.y.toFixed(2)}`;

        const outer = beamOuterRefs.current.get(id);
        if (outer) {
          outer.setAttribute('d', pathD);
        }
        const mid = beamMidRefs.current.get(id);
        if (mid) {
          mid.setAttribute('d', pathD);
        }
        const core = beamCoreRefs.current.get(id);
        if (core) {
          core.setAttribute('d', pathD);
          core.setAttribute('stroke-dashoffset', dashOffset.toFixed(2));
        }
        const pA = beamPulseARefs.current.get(id);
        if (pA) {
          pA.setAttribute('cx', (pos.x * pulsePhaseA).toFixed(2));
          pA.setAttribute('cy', (pos.y * pulsePhaseA).toFixed(2));
          pA.setAttribute('r', rAStr);
        }
        const pB = beamPulseBRefs.current.get(id);
        if (pB) {
          pB.setAttribute('cx', (pos.x * pulsePhaseB).toFixed(2));
          pB.setAttribute('cy', (pos.y * pulsePhaseB).toFixed(2));
          pB.setAttribute('r', rBStr);
        }
      }

      // Follow focused planet briefly for smooth centering in usable viewport
      if (focusTargetSkillIdRef.current) {
        const pos = positions.get(focusTargetSkillIdRef.current);
        if (pos && now < focusStopAtRef.current) {
          const { w, h } = viewportRef.current;
          const { offsetPxX, offsetPxY } = getUsableOffsets(w, h);
          const zoom = Math.max(cameraRef.current.zoom, 1.42);
          cameraTargetRef.current = {
            x: pos.x - offsetPxX / zoom,
            y: pos.y - offsetPxY / zoom,
            zoom,
          };
        } else {
          focusTargetSkillIdRef.current = null;
        }
      }

      // Smoothly lerp camera toward target
      const target = cameraTargetRef.current;
      if (target) {
        const lerp = 1 - Math.exp(-5.0 * dt);
        const cam = cameraRef.current;
        cam.x += (target.x - cam.x) * lerp;
        cam.y += (target.y - cam.y) * lerp;
        cam.zoom += (target.zoom - cam.zoom) * lerp;
        applyViewBox();

        const settled =
          Math.abs(target.x - cam.x) < 0.25 &&
          Math.abs(target.y - cam.y) < 0.25 &&
          Math.abs(target.zoom - cam.zoom) < 0.004;
        if (settled && !focusTargetSkillIdRef.current) {
          cam.x = target.x;
          cam.y = target.y;
          cam.zoom = target.zoom;
          cameraTargetRef.current = null;
          applyViewBox();
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [applyViewBox]);

  // Wheel zoom centered toward exact cursor world position
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      userHasZoomedRef.current = true;
      cameraTargetRef.current = null;
      focusTargetSkillIdRef.current = null;

      const rect = svg.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const { w, h } = viewportRef.current;
      const cam = cameraRef.current;

      const worldX = cam.x + (sx - w / 2) / cam.zoom;
      const worldY = cam.y + (sy - h / 2) / cam.zoom;

      const zoomFactor = Math.exp(-e.deltaY * 0.0014);
      const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cam.zoom * zoomFactor));

      cam.zoom = nextZoom;
      cam.x = worldX - (sx - w / 2) / nextZoom;
      cam.y = worldY - (sy - h / 2) / nextZoom;
      applyViewBox();
    };

    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [applyViewBox]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const target = e.target as Element;
    if (target.closest('[data-no-drag="true"]')) return;

    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCamX: cameraRef.current.x,
      startCamY: cameraRef.current.y,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    cameraTargetRef.current = null;
    focusTargetSkillIdRef.current = null;
    onHoverSkill(null);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (Math.hypot(dx, dy) > 3) {
      drag.moved = true;
      userHasZoomedRef.current = true;
    }
    const cam = cameraRef.current;
    cam.x = drag.startCamX - dx / cam.zoom;
    cam.y = drag.startCamY - dy / cam.zoom;
    applyViewBox();
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    drag.active = false;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors
    }
  };

  const anyRunning = activeSkillIds.length > 0;
  const sunAccent = activeAgent?.accentColor ?? '#FFDE96';
  const sunLabel = (activeAgent?.name ?? 'Agente IA').toUpperCase();
  const activeSkills = useMemo(() => {
    const set = new Set(activeSkillIds);
    return skills.filter(
      (s) =>
        set.has(s.id) &&
        (selectedCategoryId === null || s.categoryId === selectedCategoryId)
    );
  }, [skills, activeSkillIds, selectedCategoryId]);

  const isRowMode = selectedCategoryId !== null;
  const useAngledRowLabels = rowLayout.items.length > 7;
  const effectiveHighlightCategory = selectedCategoryId ?? hoveredCategoryId;

  return (
    <div
      ref={containerRef}
      className="editorial-backdrop relative h-screen w-screen overflow-hidden select-none"
    >
      <svg
        ref={svgRef}
        className={`block h-full w-full ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          setHoveredSkillId(null);
          onHoverSkill(null);
        }}
        role="img"
        aria-label="Mapa editorial de skills da inteligência artificial"
      >
        <defs>
          {/* Sun core & halo driven faithfully by activeAgent.sunStyle (no forced orange!) */}
          {(() => {
            const originMap: Record<string, { cx: string; cy: string }> = {
              'top-left': { cx: '26%', cy: '26%' },
              top: { cx: '50%', cy: '18%' },
              'top-right': { cx: '74%', cy: '26%' },
              center: { cx: '50%', cy: '50%' },
              'bottom-left': { cx: '26%', cy: '74%' },
              'bottom-right': { cx: '74%', cy: '74%' },
            };
            const style = activeAgent?.sunStyle ?? {
              mode: 'solid' as const,
              primaryColor: sunAccent,
              secondaryColor: sunAccent,
              gradientOrigin: 'top-left' as const,
            };
            const pos = originMap[style.gradientOrigin] ?? originMap['top-left'];
            const isGradient = style.mode === 'gradient';
            const stopA = style.primaryColor || sunAccent;
            const stopB = isGradient ? style.secondaryColor || stopA : stopA;

            return (
              <>
                <radialGradient id="sun-matte-core" cx={pos.cx} cy={pos.cy} r="85%">
                  <stop offset="0%" stopColor={stopA} />
                  <stop offset="100%" stopColor={stopB} />
                </radialGradient>

                <radialGradient id="sun-soft-halo" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor={stopA} stopOpacity="0.28" />
                  <stop offset="48%" stopColor={stopB} stopOpacity="0.08" />
                  <stop offset="100%" stopColor="#141318" stopOpacity="0" />
                </radialGradient>

                <radialGradient id="sun-soft-halo-active" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor={stopA} stopOpacity="0.42" />
                  <stop offset="50%" stopColor={stopB} stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#141318" stopOpacity="0" />
                </radialGradient>
              </>
            );
          })()}

          {/* Curved top-arc paths centered halfway between orbits for max clearance */}
          {categories.map((cat) => {
            const labelR = Math.max(46, cat.orbitRadius - 24);
            return (
              <path
                key={`orbit-path-${cat.id}`}
                id={`orbit-label-${cat.id}`}
                d={`M ${-labelR} 0 A ${labelR} ${labelR} 0 0 1 ${labelR} 0`}
                fill="none"
              />
            );
          })}

          {/* Matte ceramic / mineral spherical shading — zero glossy plastic or neon */}
          {renderSkills.map((skill) => (
            <radialGradient
              key={`grad-${skill.id}`}
              id={`planet-ceramic-${skill.id}`}
              cx="36%"
              cy="32%"
              r="72%"
            >
              <stop offset="0%" stopColor={skill.color} stopOpacity="1" />
              <stop offset="68%" stopColor={skill.color} stopOpacity="0.92" />
              <stop offset="100%" stopColor="#26222D" stopOpacity="0.96" />
            </radialGradient>
          ))}
        </defs>

        {/* Subtle warm editorial stardust */}
        <g pointerEvents="none">
          {stars.map((star, idx) => (
            <circle
              key={idx}
              cx={star.x}
              cy={star.y}
              r={star.r}
              fill={star.color}
              opacity={star.opacity}
              className={star.twinkle ? 'animate-dust-drift' : undefined}
              style={star.twinkle ? { animationDelay: star.delay } : undefined}
            />
          ))}
        </g>

        {/* Concentric category orbits (fade cleanly in horizontal row focus mode) */}
        <g
          opacity={isRowMode ? 0 : 1}
          style={{
            transition: 'opacity 480ms cubic-bezier(0.22, 1, 0.36, 1)',
            pointerEvents: isRowMode ? 'none' : 'auto',
          }}
        >
          {categories.map((cat) => {
            const isHighlighted = effectiveHighlightCategory === cat.id;
            const isDimmed =
              effectiveHighlightCategory !== null && !isHighlighted;
            const strokeOpacity = isHighlighted ? 0.58 : isDimmed ? 0.06 : 0.22;
            const labelOpacity = isHighlighted ? 0.96 : isDimmed ? 0.14 : 0.72;

            return (
              <g key={cat.id}>
                <circle
                  cx={0}
                  cy={0}
                  r={cat.orbitRadius}
                  fill="none"
                  stroke={cat.color}
                  strokeWidth={isHighlighted ? 1.25 : 0.8}
                  strokeOpacity={strokeOpacity}
                  strokeDasharray={isHighlighted ? 'none' : '2 6'}
                  style={{ transition: 'stroke-opacity 240ms ease, stroke-width 240ms ease' }}
                  pointerEvents="none"
                />

                {/* Curved astronomical-chart category title */}
                <text
                  data-no-drag="true"
                  fontSize="8.2"
                  fontWeight="600"
                  letterSpacing="0.2em"
                  fill={isHighlighted ? '#F6FFEA' : cat.color}
                  fillOpacity={labelOpacity}
                  className="cursor-pointer select-none svg-label-halo"
                  style={{ transition: 'fill-opacity 240ms ease, fill 240ms ease' }}
                  onMouseEnter={() => setHoveredCategoryId(cat.id)}
                  onMouseLeave={() => setHoveredCategoryId(null)}
                  onClick={() =>
                    onSelectCategory(selectedCategoryId === cat.id ? null : cat.id)
                  }
                >
                  <textPath
                    href={`#orbit-label-${cat.id}`}
                    startOffset="50%"
                    textAnchor="middle"
                  >
                    {cat.name.toUpperCase()}
                  </textPath>
                </text>
              </g>
            );
          })}
        </g>

        {/* Horizontal row guide line & category title when a category is focused */}
        <g
          opacity={isRowMode ? 1 : 0}
          pointerEvents="none"
          style={{ transition: 'opacity 480ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        >
          {selectedCategory && (
            <>
              <line
                x1={32}
                y1={0}
                x2={rowLayout.endX + 26}
                y2={0}
                stroke={selectedCategory.color}
                strokeOpacity={0.34}
                strokeWidth={1}
                strokeDasharray="3 5"
              />
              {/* Subtle vertical tick marks at each slot */}
              {rowLayout.items.map((item, idx) => {
                const slotX = ROW_START_X + idx * rowLayout.spacing;
                return (
                  <line
                    key={`tick-${item.id}`}
                    x1={slotX}
                    y1={-11}
                    x2={slotX}
                    y2={11}
                    stroke="#F6FFEA"
                    strokeOpacity={0.14}
                    strokeWidth={0.8}
                  />
                );
              })}
              {/* Editorial category header anchored cleanly above angled row labels */}
              <g transform={`translate(${ROW_START_X}, -118)`}>
                <circle cx={0} cy={-3.5} r={3.2} fill={selectedCategory.color} />
                <text
                  x={10}
                  y={0}
                  fontSize="11"
                  fontWeight="600"
                  letterSpacing="0.06em"
                  fill="#F6FFEA"
                  className="svg-label-halo"
                >
                  {selectedCategory.name.toUpperCase()}
                </text>
                <text
                  x={10}
                  y={14}
                  fontSize="9"
                  fill="#F6FFEA"
                  fillOpacity={0.56}
                  className="svg-label-halo"
                >
                  {rowLayout.items.length}{' '}
                  {rowLayout.items.length === 1 ? 'skill alinhada' : 'skills alinhadas'}
                </text>
              </g>
            </>
          )}
        </g>

        {/* Active execution filaments (clean Coral Glow / Soft Peach, zero neon laser) */}
        <g pointerEvents="none">
          {activeSkills.map((skill) => {
            const initialPos = positionsRef.current.get(skill.id) ?? {
              x:
                Math.cos(anglesRef.current.get(skill.id) ?? skill.angleOffset) *
                (categoryMap.get(skill.categoryId)?.orbitRadius ?? 160),
              y:
                Math.sin(anglesRef.current.get(skill.id) ?? skill.angleOffset) *
                (categoryMap.get(skill.categoryId)?.orbitRadius ?? 160),
            };
            const initialD = `M 0 0 L ${initialPos.x.toFixed(2)} ${initialPos.y.toFixed(2)}`;
            return (
              <g key={`beam-${skill.id}`}>
                <path
                  ref={(el) => {
                    if (el) beamOuterRefs.current.set(skill.id, el);
                    else beamOuterRefs.current.delete(skill.id);
                  }}
                  d={initialD}
                  fill="none"
                  stroke="#FA855A"
                  strokeWidth={5}
                  strokeOpacity={0.32}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  ref={(el) => {
                    if (el) beamMidRefs.current.set(skill.id, el);
                    else beamMidRefs.current.delete(skill.id);
                  }}
                  d={initialD}
                  fill="none"
                  stroke="#FA855A"
                  strokeWidth={2}
                  strokeOpacity={0.78}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  ref={(el) => {
                    if (el) beamCoreRefs.current.set(skill.id, el);
                    else beamCoreRefs.current.delete(skill.id);
                  }}
                  d={initialD}
                  fill="none"
                  stroke="#FFDE96"
                  strokeWidth={1.6}
                  strokeDasharray="10 8"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
                <circle
                  ref={(el) => {
                    if (el) beamPulseARefs.current.set(skill.id, el);
                    else beamPulseARefs.current.delete(skill.id);
                  }}
                  cx={0}
                  cy={0}
                  r={3.4}
                  fill="#F6FFEA"
                />
                <circle
                  ref={(el) => {
                    if (el) beamPulseBRefs.current.set(skill.id, el);
                    else beamPulseBRefs.current.delete(skill.id);
                  }}
                  cx={0}
                  cy={0}
                  r={2.6}
                  fill="#FA855A"
                />
              </g>
            );
          })}
        </g>

        {/* Central Sun (active agent profile) */}
        <g pointerEvents="none">
          <circle
            cx={0}
            cy={0}
            r={anyRunning ? 68 : 56}
            fill={anyRunning ? 'url(#sun-soft-halo-active)' : 'url(#sun-soft-halo)'}
            className={anyRunning ? 'animate-sun-breath-active' : 'animate-sun-breath'}
          />
          <circle
            cx={0}
            cy={0}
            r={anyRunning ? 34 : 31}
            fill="none"
            stroke={sunAccent}
            strokeWidth={anyRunning ? 1.15 : 0.75}
            strokeOpacity={anyRunning ? 0.55 : 0.32}
            strokeDasharray="2.5 5 10 5"
            className="animate-sun-ring-drift"
          />
          <circle
            cx={0}
            cy={0}
            r={anyRunning ? 22 : 20}
            fill={
              activeAgent?.sunStyle?.mode === 'gradient'
                ? 'url(#sun-matte-core)'
                : activeAgent?.sunStyle?.primaryColor ?? sunAccent
            }
            stroke="#F6FFEA"
            strokeOpacity={0.22}
            strokeWidth={0.8}
          />
          {/* Subtle mineral inner ring */}
          <circle
            cx={0}
            cy={0}
            r={anyRunning ? 15.5 : 14}
            fill="none"
            stroke="#F6FFEA"
            strokeOpacity={0.2}
            strokeWidth={0.6}
          />
          {/* Discreet active agent icon centered on the Sun (auto-contrasted) */}
          <foreignObject x={-8} y={-8} width={16} height={16}>
            <div
              className="flex h-full w-full items-center justify-center"
              style={{
                color: (() => {
                  const hex = (activeAgent?.sunStyle?.primaryColor ?? sunAccent).replace('#', '');
                  if (hex.length !== 6 && hex.length !== 3) return '#141318';
                  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
                  const r = parseInt(full.slice(0, 2), 16) / 255;
                  const g = parseInt(full.slice(2, 4), 16) / 255;
                  const b = parseInt(full.slice(4, 6), 16) / 255;
                  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                  return lum > 0.5 ? '#141318' : '#F6FFEA';
                })(),
              }}
            >
              <AgentIcon name={activeAgent?.icon} className="h-3.5 w-3.5" />
            </div>
          </foreignObject>
          <text
            x={0}
            y={42}
            textAnchor="middle"
            fontSize="9.2"
            fontWeight="600"
            fill="#F6FFEA"
            fillOpacity={anyRunning ? 0.96 : 0.85}
            letterSpacing="0.08em"
            className="svg-label-halo-strong"
          >
            {sunLabel}
          </text>
        </g>

        {/* Orbiting / Row-Aligned Planets (Skills) */}
        <g>
          {renderSkills.map((skill) => {
            const cat = categoryMap.get(skill.categoryId);
            const radius = cat ? cat.orbitRadius : 160;
            const initialPos = positionsRef.current.get(skill.id) ?? {
              x: Math.cos(anglesRef.current.get(skill.id) ?? skill.angleOffset) * radius,
              y: Math.sin(anglesRef.current.get(skill.id) ?? skill.angleOffset) * radius,
            };

            const isRunning = activeSet.has(skill.id);
            const isExiting = exitingIdSet.has(skill.id);
            const isNewlyAdded = newlyAddedSkillIds.has(skill.id);
            const isRecentlyCompleted = recentlyCompletedSkillIds.has(skill.id);
            const isSelected = selectedSkillId === skill.id;
            const isHovered = hoveredSkillId === skill.id;
            const isMatch = matchingSkillIds.has(skill.id);

            const isInFocusedCategory =
              selectedCategoryId === null || skill.categoryId === selectedCategoryId;

            const isHiddenByCategory = isRowMode && !isInFocusedCategory;
            const isDimmedBySearch =
              !isHiddenByCategory &&
              hasActiveFilter &&
              !isMatch &&
              !isRunning &&
              !isSelected &&
              !isHovered;

            const isDisabled = Boolean(skill.disabled);
            const hasIssues = Boolean(skill.issues && skill.issues.length > 0);
            const groupOpacity = isHiddenByCategory
              ? 0
              : isDimmedBySearch
              ? 0.16
              : isDisabled
              ? 0.38
              : 1;

            const rowIndex = rowLayout.indexById.get(skill.id);
            const showRowLabel = isRowMode && isInFocusedCategory && rowIndex !== undefined;

            const showLabel =
              showRowLabel ||
              (!isHiddenByCategory &&
                (isHovered ||
                  isSelected ||
                  isRunning ||
                  isRecentlyCompleted ||
                  isNewlyAdded ||
                  (hasActiveFilter && isMatch) ||
                  (!hasActiveFilter && isZoomedIn)));

            const planetRadius = isRowMode && isInFocusedCategory
              ? Math.max(7, Math.min(9.5, skill.size + 1.4))
              : Math.max(5.2, Math.min(8.5, skill.size));

            const isAbove = rowIndex !== undefined && rowIndex % 2 === 0;

            return (
              <g
                key={skill.id}
                ref={(el) => {
                  if (el) planetGroupRefs.current.set(skill.id, el);
                  else planetGroupRefs.current.delete(skill.id);
                }}
                transform={`translate(${initialPos.x.toFixed(2)}, ${initialPos.y.toFixed(2)})`}
                data-no-drag="true"
                className={isHiddenByCategory ? 'pointer-events-none' : 'cursor-pointer'}
                opacity={groupOpacity}
                style={{
                  transition: 'opacity 480ms cubic-bezier(0.22, 1, 0.36, 1)',
                  pointerEvents: isHiddenByCategory ? 'none' : 'auto',
                }}
                onPointerEnter={(e) => {
                  if (isHiddenByCategory) return;
                  setHoveredSkillId(skill.id);
                  onHoverSkill({ skill, x: e.clientX, y: e.clientY });
                }}
                onPointerMove={(e) => {
                  if (hoveredSkillId === skill.id && !isHiddenByCategory) {
                    onHoverSkill({ skill, x: e.clientX, y: e.clientY });
                  }
                }}
                onPointerLeave={() => {
                  setHoveredSkillId((prev) => (prev === skill.id ? null : prev));
                  onHoverSkill(null);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!isExiting && !isHiddenByCategory) {
                    onSelectSkill(skill.id);
                  }
                }}
              >
                <g
                  className={
                    isExiting
                      ? 'animate-planet-exit'
                      : isNewlyAdded
                      ? 'animate-planet-birth'
                      : undefined
                  }
                >
                  {/* Generous invisible hit area */}
                  <circle cx={0} cy={0} r={Math.max(16, planetRadius + 8)} fill="transparent" />

                  {/* Active execution expanding rings */}
                  {isRunning && (
                    <>
                      <circle
                        cx={0}
                        cy={0}
                        r={planetRadius + 4}
                        fill="none"
                        stroke="#FA855A"
                        className="animate-pulse-ring"
                      />
                      <circle
                        cx={0}
                        cy={0}
                        r={planetRadius + 4}
                        fill="none"
                        stroke="#FFDE96"
                        className="animate-pulse-ring-delayed"
                      />
                    </>
                  )}

                  {/* Completion ripple */}
                  {!isRunning && isRecentlyCompleted && (
                    <circle
                      cx={0}
                      cy={0}
                      r={planetRadius + 3}
                      fill="none"
                      stroke="#9CC4A8"
                      className="animate-completion-ripple"
                    />
                  )}

                  {/* Subtle hairline ring for skills with recorded lastUsedAt */}
                  {skill.lastUsedAt && !isRunning && (
                    <circle
                      cx={0}
                      cy={0}
                      r={planetRadius + 3.2}
                      fill="none"
                      stroke={skill.color}
                      strokeWidth={0.85}
                      strokeOpacity={0.45}
                      pointerEvents="none"
                    />
                  )}

                  {/* Selection / hover crisp hairline ring */}
                  {(isSelected || isHovered || isRunning) && (
                    <circle
                      cx={0}
                      cy={0}
                      r={planetRadius + 4.5}
                      fill="none"
                      stroke={isRunning ? '#FFDE96' : '#F6FFEA'}
                      strokeWidth={isSelected || isRunning ? 1.35 : 0.95}
                      strokeOpacity={isSelected || isRunning ? 0.92 : 0.68}
                      pointerEvents="none"
                    />
                  )}

                  {/* Matte ceramic sphere body */}
                  <circle
                    cx={0}
                    cy={0}
                    r={planetRadius}
                    fill={`url(#planet-ceramic-${skill.id})`}
                    stroke={
                      isRunning
                        ? '#FFDE96'
                        : isDisabled
                        ? 'rgba(246, 255, 234, 0.35)'
                        : 'rgba(246, 255, 234, 0.2)'
                    }
                    strokeWidth={isRunning ? 1.25 : 0.65}
                    strokeDasharray={isDisabled ? '2.2 2' : undefined}
                  />

                  {/* Subtle dotted Tomato Jam alert ring for skills with issues */}
                  {hasIssues && (
                    <circle
                      cx={0}
                      cy={0}
                      r={planetRadius + 3.4}
                      fill="none"
                      stroke="#C93638"
                      strokeWidth={1.15}
                      strokeDasharray="1.8 2.2"
                      pointerEvents="none"
                    />
                  )}

                  {/* Soft mineral inner highlight (diffuse, never plastic white dot) */}
                  <circle
                    cx={-planetRadius * 0.22}
                    cy={-planetRadius * 0.24}
                    r={planetRadius * 0.44}
                    fill="#F6FFEA"
                    opacity={0.14}
                    pointerEvents="none"
                  />

                  {/* Discreet `!` issue badge on upper-right rim */}
                  {hasIssues ? (
                    <g
                      transform={`translate(${(planetRadius * 0.88).toFixed(2)}, ${(-planetRadius * 0.88).toFixed(2)})`}
                      pointerEvents="none"
                    >
                      <circle
                        cx={0}
                        cy={0}
                        r={4.2}
                        fill="#C93638"
                        stroke="#141318"
                        strokeWidth={1}
                      />
                      <text
                        x={0}
                        y={2.7}
                        textAnchor="middle"
                        fontSize="7"
                        fontWeight="700"
                        fill="#F6FFEA"
                      >
                        !
                      </text>
                    </g>
                  ) : (
                    skill.lastUsedAt && (
                      <circle
                        cx={planetRadius * 0.85}
                        cy={-planetRadius * 0.85}
                        r={2.1}
                        fill={isRunning ? '#FA855A' : '#9CC4A8'}
                        stroke="#141318"
                        strokeWidth={0.9}
                        pointerEvents="none"
                      />
                    )
                  )}

                  {/* Row-mode non-overlapping label (appears smoothly after planets align) */}
                  {showRowLabel && (() => {
                    const revealLabel =
                      rowLabelsVisible || isHovered || isSelected || isRunning;
                    const immediate = isHovered || isSelected || isRunning;
                    const labelStyle: React.CSSProperties = {
                      opacity: revealLabel ? 1 : 0,
                      transition: 'opacity 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                      transitionDelay:
                        revealLabel && !immediate
                          ? `${Math.min((rowIndex ?? 0) * 20, 340)}ms`
                          : '0ms',
                    };

                    return useAngledRowLabels ? (
                      <g
                        transform={`translate(3, ${
                          isAbove ? -(planetRadius + 9) : planetRadius + 11
                        }) rotate(${isAbove ? -36 : 36})`}
                        pointerEvents="none"
                        style={labelStyle}
                      >
                        <text
                          x={0}
                          y={0}
                          textAnchor="start"
                          fontSize={isHovered || isSelected || isRunning ? '10.5' : '9.2'}
                          fontWeight={isHovered || isSelected || isRunning ? '600' : '500'}
                          fill={
                            isRunning
                              ? '#FFDE96'
                              : isHovered || isSelected
                              ? '#F6FFEA'
                              : 'rgba(246, 255, 234, 0.82)'
                          }
                          className="svg-label-halo"
                        >
                          {skill.name}
                        </text>
                      </g>
                    ) : (
                      <text
                        x={0}
                        y={isAbove ? -(planetRadius + 13) : planetRadius + 17}
                        textAnchor="middle"
                        fontSize={isHovered || isSelected || isRunning ? '10.5' : '9.5'}
                        fontWeight={isHovered || isSelected || isRunning ? '600' : '500'}
                        fill={
                          isRunning
                            ? '#FFDE96'
                            : isHovered || isSelected
                            ? '#F6FFEA'
                            : 'rgba(246, 255, 234, 0.86)'
                        }
                        className="svg-label-halo"
                        style={labelStyle}
                        pointerEvents="none"
                      >
                        {skill.name}
                      </text>
                    );
                  })()}

                  {/* Orbital-mode skill name label */}
                  {!showRowLabel && showLabel && (
                    <text
                      x={0}
                      y={planetRadius + 13}
                      textAnchor="middle"
                      fontSize={isRunning || isHovered || isSelected ? '10.5' : '9.2'}
                      fontWeight={isRunning || isHovered || isSelected ? '600' : '500'}
                      fill={
                        isRunning
                          ? '#FFDE96'
                          : isHovered || isSelected
                          ? '#F6FFEA'
                          : 'rgba(246, 255, 234, 0.86)'
                      }
                      className="svg-label-halo"
                      pointerEvents="none"
                    >
                      {skill.name}
                    </text>
                  )}

                  {/* Active floating execution badge (clean pill, no emoji) */}
                  {isRunning && (
                    <g
                      transform={`translate(0, ${
                        showRowLabel && isAbove ? planetRadius + 24 : -(planetRadius + 22)
                      })`}
                      pointerEvents="none"
                    >
                      <rect
                        x={-38}
                        y={-8.5}
                        width={76}
                        height={16.5}
                        rx={8.25}
                        fill="#19171F"
                        fillOpacity={0.94}
                        stroke="#FA855A"
                        strokeWidth={0.9}
                      />
                      <circle cx={-26} cy={-0.25} r={2.3} fill="#FA855A" />
                      <text
                        x={4}
                        y={2.8}
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight="600"
                        letterSpacing="0.02em"
                        fill="#FFDE96"
                      >
                        Executando
                      </text>
                    </g>
                  )}
                </g>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Subtle bottom-left legend / hints shifted past desktop sidebar */}
      <div className="pointer-events-none fixed bottom-3 left-3 z-20 hidden items-center gap-3 rounded-xl border border-[#F6FFEA]/10 bg-[#19171F]/80 px-3 py-1.5 text-[10px] text-[#F6FFEA]/55 backdrop-blur-md sm:flex md:left-[256px]">
        <span>Arraste para mover</span>
        <span className="text-[#F6FFEA]/22">•</span>
        <span>Scroll para zoom</span>
        <span className="text-[#F6FFEA]/22">•</span>
        <span>Espaço pausa</span>
        <span className="text-[#F6FFEA]/22">•</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#9CC4A8]" />
          Usada recentemente
        </span>
      </div>
    </div>
  );
}
