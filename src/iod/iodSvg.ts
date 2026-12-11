/**
 * Publication-grade pure black-and-white UML 2.5.1 SVG exporter for
 * Interaction Overview Diagrams (IOD).
 */
import { computeEdgeEndpoints, type IodDocument, type IodNode } from './iodModel';

function esc(text: string): string {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function pentagonTabPath(x: number, y: number, w: number, h = 22, notch = 9): string {
  return `M ${x} ${y} H ${x + w} V ${y + h - notch} L ${x + w - notch} ${y + h} H ${x} Z`;
}

function renderNodeSvg(node: IodNode): string {
  const { x, y, width, height, label, body } = node;
  const cx = x + width / 2;
  const cy = y + height / 2;

  switch (node.kind) {
    case 'initial':
      return `<circle cx="${cx}" cy="${cy}" r="${Math.min(width, height) / 2}" fill="#000000"/>`;
    case 'activity-final': {
      const r = Math.min(width, height) / 2;
      return (
        `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffffff" stroke="#000000" stroke-width="1.6"/>` +
        `<circle cx="${cx}" cy="${cy}" r="${Math.max(4, r - 5)}" fill="#000000"/>`
      );
    }
    case 'flow-final': {
      const r = Math.min(width, height) / 2;
      const d = r * 0.7;
      return (
        `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffffff" stroke="#000000" stroke-width="1.6"/>` +
        `<line x1="${cx - d}" y1="${cy - d}" x2="${cx + d}" y2="${cy + d}" stroke="#000000" stroke-width="1.5"/>` +
        `<line x1="${cx - d}" y1="${cy + d}" x2="${cx + d}" y2="${cy - d}" stroke="#000000" stroke-width="1.5"/>`
      );
    }
    case 'decision':
      return (
        `<polygon points="${cx},${y} ${x + width},${cy} ${cx},${y + height} ${x},${cy}" fill="#ffffff" stroke="#000000" stroke-width="1.5"/>` +
        (label
          ? `<text x="${cx}" y="${y + height + 14}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="12" fill="#000000">${esc(label)}</text>`
          : '')
      );
    case 'fork':
      return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="2" fill="#000000"/>`;
    case 'ref': {
      const tabW = Math.min(46, Math.max(36, width - 8));
      return (
        `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#ffffff" stroke="#000000" stroke-width="1.4"/>` +
        `<path d="${pentagonTabPath(x, y, tabW, 21, 8)}" fill="#ffffff" stroke="#000000" stroke-width="1.3"/>` +
        `<text x="${x + 9}" y="${y + 15}" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="bold" fill="#000000">ref</text>` +
        `<text x="${cx}" y="${cy + 7}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="bold" fill="#000000">${esc(label)}</text>`
      );
    }
    case 'interaction': {
      const tabText = `sd ${label || 'Interaction'}`;
      const tabW = Math.min(width - 8, Math.max(64, tabText.length * 7.5 + 22));
      return (
        `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#ffffff" stroke="#000000" stroke-width="1.4"/>` +
        `<path d="${pentagonTabPath(x, y, tabW, 22, 9)}" fill="#ffffff" stroke="#000000" stroke-width="1.3"/>` +
        `<text x="${x + 9}" y="${y + 15}" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="bold" fill="#000000">${esc(tabText)}</text>` +
        (body
          ? `<text x="${cx}" y="${cy + 10}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="12" fill="#000000">${esc(body)}</text>`
          : '')
      );
    }
    case 'note': {
      const fold = 10;
      return (
        `<path d="M ${x} ${y} H ${x + width - fold} L ${x + width} ${y + fold} V ${y + height} H ${x} Z" fill="#ffffff" stroke="#000000" stroke-width="1.3"/>` +
        `<path d="M ${x + width - fold} ${y} V ${y + fold} H ${x + width}" fill="none" stroke="#000000" stroke-width="1.3"/>` +
        `<text x="${x + 10}" y="${y + 22}" font-family="Arial, Helvetica, sans-serif" font-size="12" fill="#000000">${esc(label)}</text>`
      );
    }
  }
}

export function exportIodSvg(doc: IodDocument): string {
  const maxX = Math.max(920, ...doc.nodes.map((n) => n.x + n.width + 60));
  const maxY = Math.max(560, ...doc.nodes.map((n) => n.y + n.height + 60));
  const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]));

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${maxX} ${maxY}" width="${maxX}" height="${maxY}" role="img" aria-label="${esc(doc.title)}">`,
    `<defs><marker id="iod-arrow" viewBox="0 0 12 10" refX="11" refY="5" markerWidth="10" markerHeight="10" orient="auto"><polyline points="1,1 11,5 1,9" fill="none" stroke="#000000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>`,
    `<rect x="0" y="0" width="${maxX}" height="${maxY}" fill="#ffffff"/>`,
  ];

  if (doc.showFrame) {
    const titleText = `sd ${doc.title || 'InteractionOverview'}`;
    const tabW = Math.max(90, titleText.length * 8 + 26);
    parts.push(
      `<g class="iod-frame">` +
        `<rect x="10" y="8" width="${maxX - 20}" height="${maxY - 18}" fill="#ffffff" stroke="#000000" stroke-width="1.4"/>` +
        `<path d="${pentagonTabPath(10, 8, tabW, 24, 10)}" fill="#ffffff" stroke="#000000" stroke-width="1.3"/>` +
        `<text x="20" y="24" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="bold" fill="#000000">${esc(titleText)}</text>` +
        `</g>`,
    );
  }

  for (const edge of doc.edges) {
    const fromNode = nodeMap.get(edge.from);
    const toNode = nodeMap.get(edge.to);
    if (!fromNode || !toNode) continue;
    const { x1, y1, x2, y2 } = computeEdgeEndpoints(fromNode, toNode);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    parts.push(
      `<g class="iod-edge" data-edge-id="${esc(edge.id)}">` +
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#000000" stroke-width="1.5" marker-end="url(#iod-arrow)"/>` +
        (edge.guard
          ? `<text x="${mx}" y="${my - 7}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="12" fill="#000000" stroke="#ffffff" stroke-width="4" paint-order="stroke">[${esc(edge.guard)}]</text>`
          : '') +
        `</g>`,
    );
  }

  for (const node of doc.nodes) {
    parts.push(`<g class="iod-node" data-node-id="${esc(node.id)}" data-kind="${node.kind}">${renderNodeSvg(node)}</g>`);
  }

  parts.push('</svg>');
  return parts.join('');
}
