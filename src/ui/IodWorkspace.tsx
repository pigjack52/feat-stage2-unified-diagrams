/**
 * Interactive hand-drawing workspace for UML 2.5.1 Interaction Overview Diagrams (IOD).
 * Opens with a clean blank canvas where users can place, drag, resize, and connect
 * IOD elements (Initial, Activity Final, Flow Final, Decision/Merge, Fork/Join,
 * ref Interaction Use, sd Inline Interaction, Note, and Control Flows).
 */
import { useEffect, useRef, useState } from 'react';
import {
  IOD_NODE_DEFAULTS,
  addIodEdge,
  computeEdgeEndpoints,
  createBlankIodDocument,
  createIodNode,
  deleteIodEdge,
  deleteIodNode,
  isValidIodDocument,
  loadIodFromStorage,
  moveIodNode,
  resizeIodNode,
  saveIodToStorage,
  updateIodEdge,
  updateIodNode,
  type IodDocument,
  type IodNode,
  type IodNodeKind,
} from '../iod/iodModel';
import { exportIodSvg } from '../iod/iodSvg';
import { downloadFile } from '../shared/download';
import { FileButton } from './FileButton';

export interface IodWorkspaceProps {
  isActive?: boolean;
}

type IodTool = 'select' | 'connect' | IodNodeKind;
type Selection = { type: 'node'; id: string } | { type: 'edge'; id: string } | null;

type DragState =
  | { kind: 'move-node'; id: string; startX: number; startY: number; origX: number; origY: number; before: IodDocument }
  | { kind: 'resize-node'; id: string; startX: number; startY: number; origW: number; origH: number; before: IodDocument };

const PALETTE: Array<{ kind: IodNodeKind; short: string }> = [
  { kind: 'initial', short: '● Initial' },
  { kind: 'activity-final', short: '◉ Final' },
  { kind: 'flow-final', short: '⊗ Flow Final' },
  { kind: 'decision', short: '◇ Decision' },
  { kind: 'fork', short: '▬ Fork/Join' },
  { kind: 'ref', short: 'ref Use' },
  { kind: 'interaction', short: 'sd Inline' },
  { kind: 'note', short: 'Note' },
];

function pentagonTabPath(x: number, y: number, w: number, h = 22, notch = 9): string {
  return `M ${x} ${y} H ${x + w} V ${y + h - notch} L ${x + w - notch} ${y + h} H ${x} Z`;
}

export function IodWorkspace({ isActive = true }: IodWorkspaceProps = {}) {
  // Always start with a clean blank canvas for hand-drawing
  const [doc, setDoc] = useState<IodDocument>(() => createBlankIodDocument());
  const [undoStack, setUndoStack] = useState<IodDocument[]>([]);
  const [redoStack, setRedoStack] = useState<IodDocument[]>([]);
  const [tool, setTool] = useState<IodTool>('select');
  const [connectSource, setConnectSource] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [status, setStatus] = useState({ text: '空白 IOD 畫布已就緒，選擇工具或在畫布按右鍵開始手繪。', isError: false });
  const [contextMenu, setContextMenu] = useState<{ clientX: number; clientY: number; svgX: number; svgY: number } | null>(null);

  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragState | null>(null);

  const commitDoc = (next: IodDocument, message?: string) => {
    setUndoStack((prev) => [...prev.slice(-49), doc]);
    setRedoStack([]);
    setDoc(next);
    if (message) setStatus({ text: message, isError: false });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, doc]);
    setDoc(previous);
    setSelection(null);
    setStatus({ text: '已復原上一步。', isError: false });
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, doc]);
    setDoc(next);
    setSelection(null);
    setStatus({ text: '已重做。', isError: false });
  };

  const handleDeleteSelection = () => {
    if (!selection) return;
    if (selection.type === 'node') {
      commitDoc(deleteIodNode(doc, selection.id), '已刪除節點與相連控制流。');
    } else {
      commitDoc(deleteIodEdge(doc, selection.id), '已刪除控制流連線。');
    }
    setSelection(null);
  };

  const handleSaveBrowser = () => {
    const saved = saveIodToStorage(doc);
    setDoc(saved);
    setStatus({ text: `已儲存 IOD「${saved.title}」至瀏覽器。`, isError: false });
  };

  const handleLoadBrowser = () => {
    const loaded = loadIodFromStorage();
    if (!loaded) {
      setStatus({ text: '瀏覽器中尚無已儲存的 IOD 圖表。', isError: true });
      return;
    }
    commitDoc(loaded, `已載入瀏覽器存檔「${loaded.title}」。`);
    setSelection(null);
  };

  const handleClearCanvas = () => {
    commitDoc(createBlankIodDocument(doc.title), '已清空畫布。');
    setSelection(null);
    setConnectSource(null);
    setTool('select');
  };

  const handleExportJson = () => {
    const name = `${doc.title || 'iod-diagram'}.json`;
    downloadFile(name, JSON.stringify(doc, null, 2), 'application/json');
    setStatus({ text: `已匯出 ${name}`, isError: false });
  };

  const handleExportSvg = () => {
    const name = `${doc.title || 'iod-diagram'}.svg`;
    downloadFile(name, exportIodSvg(doc), 'image/svg+xml;charset=utf-8');
    setStatus({ text: `已匯出 ${name}`, isError: false });
  };

  const handleImportJson = (file: File) => {
    file
      .text()
      .then((text) => {
        const parsed: unknown = JSON.parse(text);
        if (!isValidIodDocument(parsed)) {
          throw new Error('JSON 格式不符合 iod-diagram 規範。');
        }
        commitDoc(parsed, `已匯入 IOD「${parsed.title}」。`);
        setSelection(null);
      })
      .catch((err: unknown) => {
        setStatus({
          text: `匯入失敗：${err instanceof Error ? err.message : String(err)}`,
          isError: true,
        });
      });
  };

  const getSvgCoords = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 100, y: 100 };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const placeNodeAt = (kind: IodNodeKind, x: number, y: number) => {
    const { doc: next, node } = createIodNode(doc, kind, x, y);
    commitDoc(next, `已新增 ${IOD_NODE_DEFAULTS[kind].menuLabel}。`);
    setSelection({ type: 'node', id: node.id });
    setTool('select');
  };

  // Global pointer tracking for smooth drag / resize
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const pt = getSvgCoords(e.clientX, e.clientY);
      if (drag.kind === 'move-node') {
        const nextX = drag.origX + (pt.x - drag.startX);
        const nextY = drag.origY + (pt.y - drag.startY);
        setDoc((cur) => moveIodNode(cur, drag.id, nextX, nextY));
      } else if (drag.kind === 'resize-node') {
        const nextW = drag.origW + (pt.x - drag.startX);
        const nextH = drag.origH + (pt.y - drag.startY);
        setDoc((cur) => resizeIodNode(cur, drag.id, nextW, nextH));
      }
    };

    const onMouseUp = () => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      setUndoStack((prev) => [...prev.slice(-49), drag.before]);
      setRedoStack([]);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  // Active-tab keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isActive) return;
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveBrowser();
      } else if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Escape') {
        setTool('select');
        setConnectSource(null);
        setContextMenu(null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selection) {
          e.preventDefault();
          handleDeleteSelection();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Dismiss floating context menu on click outside
  useEffect(() => {
    if (!contextMenu) return;
    const hide = () => setContextMenu(null);
    document.addEventListener('click', hide);
    return () => document.removeEventListener('click', hide);
  }, [contextMenu]);

  const maxX = Math.max(960, ...doc.nodes.map((n) => n.x + n.width + 80));
  const maxY = Math.max(580, ...doc.nodes.map((n) => n.y + n.height + 80));
  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
  const selectedNode = selection?.type === 'node' ? nodeById.get(selection.id) ?? null : null;
  const selectedEdge = selection?.type === 'edge' ? doc.edges.find((e) => e.id === selection.id) ?? null : null;

  const handleCanvasClick = (e: React.MouseEvent<SVGSVGElement>) => {
    setContextMenu(null);
    if (tool === 'select') {
      setSelection(null);
      return;
    }
    if (tool === 'connect') {
      setConnectSource(null);
      return;
    }
    const pt = getSvgCoords(e.clientX, e.clientY);
    placeNodeAt(tool, pt.x, pt.y);
  };

  const handleNodeMouseDown = (e: React.MouseEvent, node: IodNode) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setContextMenu(null);

    if (tool === 'connect') {
      if (!connectSource) {
        setConnectSource(node.id);
        setStatus({ text: `已選取起點「${node.label || node.kind}」，請點擊目標節點建立控制流（Esc 取消）。`, isError: false });
      } else if (connectSource === node.id) {
        setConnectSource(null);
      } else {
        const { doc: next, edge } = addIodEdge(doc, connectSource, node.id);
        if (edge) {
          commitDoc(next, '已建立控制流連線。');
          setSelection({ type: 'edge', id: edge.id });
        }
        setConnectSource(null);
      }
      return;
    }

    if (tool !== 'select') return;
    setSelection({ type: 'node', id: node.id });
    const pt = getSvgCoords(e.clientX, e.clientY);
    dragRef.current = {
      kind: 'move-node',
      id: node.id,
      startX: pt.x,
      startY: pt.y,
      origX: node.x,
      origY: node.y,
      before: doc,
    };
  };

  const handleResizeMouseDown = (e: React.MouseEvent, node: IodNode) => {
    if (e.button !== 0 || tool !== 'select') return;
    e.stopPropagation();
    const pt = getSvgCoords(e.clientX, e.clientY);
    dragRef.current = {
      kind: 'resize-node',
      id: node.id,
      startX: pt.x,
      startY: pt.y,
      origW: node.width,
      origH: node.height,
      before: doc,
    };
  };

  const renderNodeVisual = (node: IodNode) => {
    const { x, y, width, height, label, body } = node;
    const cx = x + width / 2;
    const cy = y + height / 2;
    const isSelected = selection?.type === 'node' && selection.id === node.id;
    const isConnectSrc = connectSource === node.id;
    const strokeColor = isConnectSrc ? '#2563eb' : isSelected ? '#2563eb' : '#000000';
    const strokeW = isSelected || isConnectSrc ? 2.2 : 1.5;

    switch (node.kind) {
      case 'initial':
        return (
          <circle
            cx={cx}
            cy={cy}
            r={Math.min(width, height) / 2}
            fill="#000000"
            stroke={isSelected || isConnectSrc ? '#2563eb' : 'none'}
            strokeWidth={2.5}
          />
        );
      case 'activity-final': {
        const r = Math.min(width, height) / 2;
        return (
          <>
            <circle cx={cx} cy={cy} r={r} fill="#ffffff" stroke={strokeColor} strokeWidth={strokeW} />
            <circle cx={cx} cy={cy} r={Math.max(4, r - 5)} fill="#000000" />
          </>
        );
      }
      case 'flow-final': {
        const r = Math.min(width, height) / 2;
        const d = r * 0.7;
        return (
          <>
            <circle cx={cx} cy={cy} r={r} fill="#ffffff" stroke={strokeColor} strokeWidth={strokeW} />
            <line x1={cx - d} y1={cy - d} x2={cx + d} y2={cy + d} stroke={strokeColor} strokeWidth={1.5} />
            <line x1={cx - d} y1={cy + d} x2={cx + d} y2={cy - d} stroke={strokeColor} strokeWidth={1.5} />
          </>
        );
      }
      case 'decision':
        return (
          <>
            <polygon
              points={`${cx},${y} ${x + width},${cy} ${cx},${y + height} ${x},${cy}`}
              fill="#ffffff"
              stroke={strokeColor}
              strokeWidth={strokeW}
            />
            {label && (
              <text x={cx} y={y + height + 14} textAnchor="middle" fontSize={12} fill="#000000">
                {label}
              </text>
            )}
          </>
        );
      case 'fork':
        return (
          <rect
            x={x}
            y={y}
            width={width}
            height={height}
            rx={2}
            fill="#000000"
            stroke={isSelected || isConnectSrc ? '#2563eb' : 'none'}
            strokeWidth={2}
          />
        );
      case 'ref': {
        const tabW = Math.min(46, Math.max(36, width - 8));
        return (
          <>
            <rect x={x} y={y} width={width} height={height} fill="#ffffff" stroke={strokeColor} strokeWidth={strokeW} />
            <path d={pentagonTabPath(x, y, tabW, 21, 8)} fill="#ffffff" stroke={strokeColor} strokeWidth={1.3} />
            <text x={x + 9} y={y + 15} fontSize={12} fontWeight="bold" fill="#000000">
              ref
            </text>
            <text x={cx} y={cy + 7} textAnchor="middle" fontSize={13} fontWeight="bold" fill="#000000">
              {label}
            </text>
          </>
        );
      }
      case 'interaction': {
        const tabText = `sd ${label || 'Interaction'}`;
        const tabW = Math.min(width - 8, Math.max(64, tabText.length * 7.5 + 22));
        return (
          <>
            <rect x={x} y={y} width={width} height={height} fill="#ffffff" stroke={strokeColor} strokeWidth={strokeW} />
            <path d={pentagonTabPath(x, y, tabW, 22, 9)} fill="#ffffff" stroke={strokeColor} strokeWidth={1.3} />
            <text x={x + 9} y={y + 15} fontSize={12} fontWeight="bold" fill="#000000">
              {tabText}
            </text>
            {body && (
              <text x={cx} y={cy + 10} textAnchor="middle" fontSize={12} fill="#111827">
                {body}
              </text>
            )}
          </>
        );
      }
      case 'note': {
        const fold = 10;
        return (
          <>
            <path
              d={`M ${x} ${y} H ${x + width - fold} L ${x + width} ${y + fold} V ${y + height} H ${x} Z`}
              fill="#ffffff"
              stroke={strokeColor}
              strokeWidth={strokeW}
            />
            <path
              d={`M ${x + width - fold} ${y} V ${y + fold} H ${x + width}`}
              fill="none"
              stroke={strokeColor}
              strokeWidth={1.2}
            />
            <text x={x + 10} y={y + 22} fontSize={12} fill="#000000">
              {label}
            </text>
          </>
        );
      }
    }
  };

  return (
    <div className="workspace iod-workspace">
      <nav className="toolbar" aria-label="IOD 工具列">
        <div className="toolbar-group">
          <button type="button" onClick={handleClearCanvas}>
            Clear Canvas
          </button>
          <FileButton label="Import JSON" onFile={handleImportJson} />
          <button type="button" className="btn-accent" onClick={handleSaveBrowser}>
            Save Layout
          </button>
          <button type="button" onClick={handleLoadBrowser}>
            Load Saved
          </button>
          <button type="button" onClick={handleExportJson}>
            Save JSON
          </button>
          <button type="button" onClick={handleExportSvg}>
            Export SVG
          </button>
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            aria-pressed={tool === 'select'}
            onClick={() => {
              setTool('select');
              setConnectSource(null);
            }}
          >
            選取 / 移動
          </button>
          <button
            type="button"
            aria-pressed={tool === 'connect'}
            onClick={() => {
              setTool(tool === 'connect' ? 'select' : 'connect');
              setConnectSource(null);
            }}
          >
            + Control Flow
          </button>
        </div>

        <div className="toolbar-group">
          {PALETTE.map((item) => (
            <button
              key={item.kind}
              type="button"
              aria-pressed={tool === item.kind}
              onClick={() => {
                setTool(tool === item.kind ? 'select' : item.kind);
                setConnectSource(null);
              }}
            >
              {item.short}
            </button>
          ))}
        </div>

        <div className="toolbar-group">
          <button type="button" onClick={handleUndo} disabled={undoStack.length === 0}>
            復原
          </button>
          <button type="button" onClick={handleRedo} disabled={redoStack.length === 0}>
            重做
          </button>
          <button type="button" onClick={handleDeleteSelection} disabled={!selection}>
            刪除
          </button>
        </div>
      </nav>

      <main className="app-main">
        <section className="canvas-area iod-canvas-area">
          <svg
            ref={svgRef}
            className={`iod-svg-canvas ${tool !== 'select' ? 'is-placing' : ''}`}
            viewBox={`0 0 ${maxX} ${maxY}`}
            width={maxX}
            height={maxY}
            onClick={handleCanvasClick}
            onContextMenu={(e) => {
              e.preventDefault();
              const pt = getSvgCoords(e.clientX, e.clientY);
              setContextMenu({
                clientX: Math.min(e.clientX, window.innerWidth - 220),
                clientY: Math.min(e.clientY, window.innerHeight - 280),
                svgX: pt.x,
                svgY: pt.y,
              });
            }}
          >
            <defs>
              <marker
                id="iod-live-arrow"
                viewBox="0 0 12 10"
                refX="11"
                refY="5"
                markerWidth="10"
                markerHeight="10"
                orient="auto"
              >
                <polyline
                  points="1,1 11,5 1,9"
                  fill="none"
                  stroke="#000000"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
            </defs>

            <rect x={0} y={0} width={maxX} height={maxY} fill="#ffffff" />

            {doc.showFrame && (
              <g className="iod-frame" pointerEvents="none">
                <rect x={10} y={8} width={maxX - 20} height={maxY - 18} fill="none" stroke="#000000" strokeWidth={1.4} />
                <path
                  d={pentagonTabPath(10, 8, Math.max(90, (`sd ${doc.title || 'InteractionOverview'}`).length * 8 + 26), 24, 10)}
                  fill="#ffffff"
                  stroke="#000000"
                  strokeWidth={1.3}
                />
                <text x={20} y={24} fontSize={13} fontWeight="bold" fill="#000000">
                  {`sd ${doc.title || 'InteractionOverview'}`}
                </text>
              </g>
            )}

            {/* Control Flow Edges */}
            {doc.edges.map((edge) => {
              const fromNode = nodeById.get(edge.from);
              const toNode = nodeById.get(edge.to);
              if (!fromNode || !toNode) return null;
              const { x1, y1, x2, y2 } = computeEdgeEndpoints(fromNode, toNode);
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;
              const isSelected = selection?.type === 'edge' && selection.id === edge.id;
              return (
                <g
                  key={edge.id}
                  className="iod-edge-group"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelection({ type: 'edge', id: edge.id });
                  }}
                >
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={isSelected ? '#2563eb' : '#000000'}
                    strokeWidth={isSelected ? 2.2 : 1.5}
                    markerEnd="url(#iod-live-arrow)"
                  />
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={14} />
                  {edge.guard && (
                    <text
                      x={mx}
                      y={my - 7}
                      textAnchor="middle"
                      fontSize={12}
                      fill={isSelected ? '#2563eb' : '#000000'}
                      stroke="#ffffff"
                      strokeWidth={4}
                      paintOrder="stroke"
                    >
                      {`[${edge.guard}]`}
                    </text>
                  )}
                </g>
              );
            })}

            {/* IOD Nodes */}
            {doc.nodes.map((node) => (
              <g
                key={node.id}
                className="iod-node-group"
                onMouseDown={(e) => handleNodeMouseDown(e, node)}
                onClick={(e) => e.stopPropagation()}
              >
                {renderNodeVisual(node)}
                {IOD_NODE_DEFAULTS[node.kind].resizable && (
                  <rect
                    x={node.x + node.width - 9}
                    y={node.y + node.height - 9}
                    width={9}
                    height={9}
                    className="dsd-resize-handle"
                    onMouseDown={(e) => handleResizeMouseDown(e, node)}
                  />
                )}
              </g>
            ))}
          </svg>

          {doc.nodes.length === 0 && (
            <p className="canvas-hint">
              空白 IOD 畫布 — 點選上方 UML 元件後點擊畫布放置，或直接在畫布按右鍵新增
            </p>
          )}
        </section>

        <div className="side-panel">
          <section className="panel">
            <h2>圖表設定</h2>
            <label className="field">
              <span>標題 (sd)</span>
              <input
                type="text"
                value={doc.title}
                onChange={(e) => setDoc({ ...doc, title: e.target.value })}
              />
            </label>
            <label className="field-check">
              <input
                type="checkbox"
                checked={doc.showFrame}
                onChange={(e) => setDoc({ ...doc, showFrame: e.target.checked })}
              />
              <span>顯示外層 sd 圖表框</span>
            </label>
          </section>

          <section className="panel">
            <h2>屬性編輯器</h2>
            {selectedNode ? (
              <div>
                <p className="muted" style={{ margin: '0 0 0.4rem' }}>
                  {IOD_NODE_DEFAULTS[selectedNode.kind].menuLabel} ({selectedNode.id})
                </p>
                <label className="field">
                  <span>標籤 / 名稱</span>
                  <input
                    type="text"
                    value={selectedNode.label}
                    onChange={(e) => setDoc(updateIodNode(doc, selectedNode.id, { label: e.target.value }))}
                  />
                </label>
                {selectedNode.kind === 'interaction' && (
                  <label className="field">
                    <span>內文摘要（選填）</span>
                    <input
                      type="text"
                      value={selectedNode.body ?? ''}
                      onChange={(e) => setDoc(updateIodNode(doc, selectedNode.id, { body: e.target.value }))}
                    />
                  </label>
                )}
              </div>
            ) : selectedEdge ? (
              <div>
                <p className="muted" style={{ margin: '0 0 0.4rem' }}>
                  Control Flow ({selectedEdge.id})
                </p>
                <label className="field">
                  <span>守衛條件 Guard（選填）</span>
                  <input
                    type="text"
                    placeholder="例如：valid / else"
                    value={selectedEdge.guard ?? ''}
                    onChange={(e) => setDoc(updateIodEdge(doc, selectedEdge.id, { guard: e.target.value }))}
                  />
                </label>
              </div>
            ) : (
              <p className="muted">點選畫布上的節點或控制流連線即可編輯屬性。</p>
            )}
          </section>

          <section className="panel">
            <h2>手繪操作提示</h2>
            <ul className="seq-help-list">
              <li>點工具列元件（或畫布按右鍵）即可在空白畫布手繪放置</li>
              <li>選取模式可直接拖曳節點，拖曳右下角小方塊調整大小</li>
              <li>點「+ Control Flow」後依序點擊起點與終點建立控制流</li>
              <li>按 Delete 刪除選取項目、Ctrl+Z 復原、Ctrl+S 存檔</li>
            </ul>
          </section>
        </div>
      </main>

      <footer className="status-bar">
        <span role="status" className={status.isError ? 'error' : undefined}>
          {status.text}
        </span>
        <span className="mode-hint">
          {tool === 'select'
            ? '選取 / 移動模式 · 畫布按右鍵快速新增 IOD 元件'
            : tool === 'connect'
              ? connectSource
                ? '請點擊目標節點完成 Control Flow（Esc 取消）'
                : '請點擊起點節點（Esc 取消）'
              : `放置模式：點擊畫布放置 ${IOD_NODE_DEFAULTS[tool].menuLabel}（Esc 取消）`}
        </span>
      </footer>

      {contextMenu && (
        <div
          className="dsd-context-menu"
          style={{ left: Math.max(8, contextMenu.clientX), top: Math.max(8, contextMenu.clientY) }}
          onClick={(e) => e.stopPropagation()}
        >
          {PALETTE.map((item) => (
            <button
              key={item.kind}
              type="button"
              className="dsd-context-menu-item"
              onClick={() => {
                placeNodeAt(item.kind, contextMenu.svgX, contextMenu.svgY);
                setContextMenu(null);
              }}
            >
              {IOD_NODE_DEFAULTS[item.kind].menuLabel}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
