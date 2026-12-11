/**
 * Pure data model, defaults, geometry, and persistence helpers for the
 * UML 2.5.1 Interaction Overview Diagram (IOD) hand-drawing editor.
 */

export type IodNodeKind =
  | 'initial'
  | 'activity-final'
  | 'flow-final'
  | 'decision'
  | 'fork'
  | 'ref'
  | 'interaction'
  | 'note';

export interface IodNode {
  id: string;
  kind: IodNodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  body?: string;
}

export interface IodEdge {
  id: string;
  from: string;
  to: string;
  guard?: string;
}

export interface IodDocument {
  format: 'iod-diagram';
  version: 1;
  title: string;
  showFrame: boolean;
  nodes: IodNode[];
  edges: IodEdge[];
  savedAt?: string;
}

export const IOD_STORAGE_KEY = 'uml-studio:iod:current';

export const IOD_NODE_DEFAULTS: Record<
  IodNodeKind,
  { width: number; height: number; label: string; resizable: boolean; menuLabel: string }
> = {
  initial: { width: 26, height: 26, label: '', resizable: false, menuLabel: '● Initial Node' },
  'activity-final': { width: 30, height: 30, label: '', resizable: false, menuLabel: '◉ Activity Final' },
  'flow-final': { width: 28, height: 28, label: '', resizable: false, menuLabel: '⊗ Flow Final' },
  decision: { width: 44, height: 44, label: '', resizable: false, menuLabel: '◇ Decision / Merge' },
  fork: { width: 120, height: 10, label: '', resizable: true, menuLabel: '▬ Fork / Join Bar' },
  ref: { width: 160, height: 70, label: 'InteractionUse', resizable: true, menuLabel: 'ref Interaction Use' },
  interaction: { width: 190, height: 96, label: 'Interaction', resizable: true, menuLabel: 'sd Inline Interaction' },
  note: { width: 160, height: 64, label: 'Note', resizable: true, menuLabel: 'Note' },
};

export function createBlankIodDocument(title = 'InteractionOverview'): IodDocument {
  return {
    format: 'iod-diagram',
    version: 1,
    title,
    showFrame: true,
    nodes: [],
    edges: [],
  };
}

export function cloneIodDocument(doc: IodDocument): IodDocument {
  return JSON.parse(JSON.stringify(doc)) as IodDocument;
}

export function createIodNode(doc: IodDocument, kind: IodNodeKind, centerX: number, centerY: number): {
  doc: IodDocument;
  node: IodNode;
} {
  const next = cloneIodDocument(doc);
  const spec = IOD_NODE_DEFAULTS[kind];
  const existingIds = new Set(next.nodes.map((n) => n.id));
  let idx = next.nodes.length + 1;
  while (existingIds.has(`iod_n_${idx}`)) idx += 1;

  const node: IodNode = {
    id: `iod_n_${idx}`,
    kind,
    x: Math.max(16, Math.round(centerX - spec.width / 2)),
    y: Math.max(40, Math.round(centerY - spec.height / 2)),
    width: spec.width,
    height: spec.height,
    label: spec.label,
    ...(kind === 'interaction' ? { body: '' } : {}),
  };
  next.nodes.push(node);
  return { doc: next, node };
}

export function moveIodNode(doc: IodDocument, nodeId: string, x: number, y: number): IodDocument {
  const next = cloneIodDocument(doc);
  const target = next.nodes.find((n) => n.id === nodeId);
  if (!target) return next;
  target.x = Math.max(16, Math.round(x));
  target.y = Math.max(36, Math.round(y));
  return next;
}

export function resizeIodNode(
  doc: IodDocument,
  nodeId: string,
  width: number,
  height: number,
): IodDocument {
  const next = cloneIodDocument(doc);
  const target = next.nodes.find((n) => n.id === nodeId);
  if (!target || !IOD_NODE_DEFAULTS[target.kind].resizable) return next;
  if (target.kind === 'fork') {
    target.width = Math.max(50, Math.round(width));
    target.height = Math.max(8, Math.min(20, Math.round(height)));
  } else {
    target.width = Math.max(90, Math.round(width));
    target.height = Math.max(44, Math.round(height));
  }
  return next;
}

export function updateIodNode(
  doc: IodDocument,
  nodeId: string,
  patch: Partial<Pick<IodNode, 'label' | 'body'>>,
): IodDocument {
  const next = cloneIodDocument(doc);
  const target = next.nodes.find((n) => n.id === nodeId);
  if (!target) return next;
  if (patch.label !== undefined) target.label = patch.label;
  if (patch.body !== undefined) target.body = patch.body;
  return next;
}

export function deleteIodNode(doc: IodDocument, nodeId: string): IodDocument {
  const next = cloneIodDocument(doc);
  next.nodes = next.nodes.filter((n) => n.id !== nodeId);
  next.edges = next.edges.filter((e) => e.from !== nodeId && e.to !== nodeId);
  return next;
}

export function addIodEdge(
  doc: IodDocument,
  from: string,
  to: string,
  guard = '',
): { doc: IodDocument; edge: IodEdge | null } {
  if (!from || !to || from === to) return { doc, edge: null };
  const next = cloneIodDocument(doc);
  const existingIds = new Set(next.edges.map((e) => e.id));
  let idx = next.edges.length + 1;
  while (existingIds.has(`iod_e_${idx}`)) idx += 1;

  const edge: IodEdge = {
    id: `iod_e_${idx}`,
    from,
    to,
    ...(guard.trim() ? { guard: guard.trim() } : {}),
  };
  next.edges.push(edge);
  return { doc: next, edge };
}

export function updateIodEdge(
  doc: IodDocument,
  edgeId: string,
  patch: Partial<Pick<IodEdge, 'guard'>>,
): IodDocument {
  const next = cloneIodDocument(doc);
  const target = next.edges.find((e) => e.id === edgeId);
  if (!target) return next;
  if (patch.guard !== undefined) {
    const trimmed = patch.guard.trim();
    if (trimmed) target.guard = trimmed;
    else delete target.guard;
  }
  return next;
}

export function deleteIodEdge(doc: IodDocument, edgeId: string): IodDocument {
  const next = cloneIodDocument(doc);
  next.edges = next.edges.filter((e) => e.id !== edgeId);
  return next;
}

/**
 * Computes the boundary intersection point on `node` along the ray from its center toward `(tx, ty)`.
 */
export function computeBoundaryPoint(node: IodNode, tx: number, ty: number): { x: number; y: number } {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x: cx, y: cy };
  }

  if (node.kind === 'initial' || node.kind === 'activity-final' || node.kind === 'flow-final') {
    const r = Math.min(node.width, node.height) / 2;
    const len = Math.hypot(dx, dy);
    return { x: cx + (dx / len) * r, y: cy + (dy / len) * r };
  }

  if (node.kind === 'decision') {
    const rx = node.width / 2;
    const ry = node.height / 2;
    const scale = 1 / (Math.abs(dx) / rx + Math.abs(dy) / ry);
    return { x: cx + dx * scale, y: cy + dy * scale };
  }

  const hw = node.width / 2;
  const hh = node.height / 2;
  const sx = Math.abs(dx) > 0.001 ? hw / Math.abs(dx) : Infinity;
  const sy = Math.abs(dy) > 0.001 ? hh / Math.abs(dy) : Infinity;
  const t = Math.min(sx, sy);
  return { x: cx + dx * t, y: cy + dy * t };
}

export function computeEdgeEndpoints(
  fromNode: IodNode,
  toNode: IodNode,
): { x1: number; y1: number; x2: number; y2: number } {
  const fromCenter = { x: fromNode.x + fromNode.width / 2, y: fromNode.y + fromNode.height / 2 };
  const toCenter = { x: toNode.x + toNode.width / 2, y: toNode.y + toNode.height / 2 };
  const p1 = computeBoundaryPoint(fromNode, toCenter.x, toCenter.y);
  const p2 = computeBoundaryPoint(toNode, fromCenter.x, fromCenter.y);
  return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
}

export function isValidIodDocument(data: unknown): data is IodDocument {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  return (
    d.format === 'iod-diagram' &&
    typeof d.title === 'string' &&
    Array.isArray(d.nodes) &&
    Array.isArray(d.edges)
  );
}

export function saveIodToStorage(doc: IodDocument, storage?: Storage): IodDocument {
  const store = storage ?? (typeof globalThis !== 'undefined' ? globalThis.localStorage : undefined);
  const saved: IodDocument = { ...cloneIodDocument(doc), savedAt: new Date().toISOString() };
  if (store) {
    store.setItem(IOD_STORAGE_KEY, JSON.stringify(saved));
  }
  return saved;
}

export function loadIodFromStorage(storage?: Storage): IodDocument | null {
  const store = storage ?? (typeof globalThis !== 'undefined' ? globalThis.localStorage : undefined);
  if (!store) return null;
  const raw = store.getItem(IOD_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isValidIodDocument(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
