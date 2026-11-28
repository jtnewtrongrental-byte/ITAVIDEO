import { useEffect, useRef, useState } from 'react';
import { Download, Eraser, PenLine, Trash2, X } from 'lucide-react';

export interface WhiteboardPoint { x: number; y: number }
export interface WhiteboardStroke {
  id: string;
  tool: 'pen' | 'eraser';
  color: string;
  width: number;
  points: WhiteboardPoint[];
  participant_id?: number;
}

interface WhiteboardProps {
  strokes: WhiteboardStroke[];
  canClear: boolean;
  onStroke: (stroke: WhiteboardStroke) => void;
  onClear: () => void;
  onClose: () => void;
}

const colors = ['#f8fafc', '#5eead4', '#fda4af', '#fde68a', '#93c5fd', '#c4b5fd'];

export function Whiteboard({ strokes, canClear, onStroke, onClear, onClose }: WhiteboardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const drawingRef = useRef<WhiteboardStroke | null>(null);
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen');
  const [color, setColor] = useState(colors[1]);
  const [width, setWidth] = useState(4);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const redraw = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      const context = canvas.getContext('2d');
      if (!context) return;
      context.scale(dpr, dpr);
      context.fillStyle = '#0b1a2a';
      context.fillRect(0, 0, rect.width, rect.height);
      context.lineCap = 'round';
      context.lineJoin = 'round';
      for (const stroke of strokes) {
        if (!stroke.points.length) continue;
        context.beginPath();
        context.strokeStyle = stroke.tool === 'eraser' ? '#0b1a2a' : stroke.color;
        context.lineWidth = stroke.tool === 'eraser' ? stroke.width * 2.4 : stroke.width;
        stroke.points.forEach((point, index) => {
          const x = point.x * rect.width;
          const y = point.y * rect.height;
          if (index === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        });
        context.stroke();
      }
      const active = drawingRef.current;
      if (active && active.points.length) {
        context.beginPath();
        context.strokeStyle = active.tool === 'eraser' ? '#0b1a2a' : active.color;
        context.lineWidth = active.tool === 'eraser' ? active.width * 2.4 : active.width;
        active.points.forEach((point, index) => {
          const x = point.x * rect.width;
          const y = point.y * rect.height;
          if (index === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        });
        context.stroke();
      }
    };
    redraw();
    const observer = new ResizeObserver(redraw);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [strokes]);

  function pointFromEvent(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    };
  }

  function pointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      tool,
      color,
      width,
      points: [pointFromEvent(event)],
    };
  }

  function pointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const point = pointFromEvent(event);
    const points = drawingRef.current.points;
    const last = points[points.length - 1];
    if (Math.hypot(point.x - last.x, point.y - last.y) < 0.002) return;
    points.push(point);
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    const wrap = wrapRef.current;
    if (!canvas || !context || !wrap) return;
    const rect = wrap.getBoundingClientRect();
    context.beginPath();
    context.strokeStyle = tool === 'eraser' ? '#0b1a2a' : color;
    context.lineWidth = tool === 'eraser' ? width * 2.4 : width;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    const prev = points[points.length - 2];
    context.moveTo(prev.x * rect.width, prev.y * rect.height);
    context.lineTo(point.x * rect.width, point.y * rect.height);
    context.stroke();
  }

  function pointerUp() {
    const stroke = drawingRef.current;
    drawingRef.current = null;
    if (stroke && stroke.points.length > 1) onStroke(stroke);
    else if (stroke) onStroke({ ...stroke, points: [...stroke.points, { x: stroke.points[0].x + 0.001, y: stroke.points[0].y }] });
  }

  function download() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `itameet-whiteboard-${new Date().toISOString().slice(0, 10)}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  return (
    <div className="whiteboard-overlay">
      <div className="wb-toolbar">
        <span className="wb-title">Shared whiteboard</span>
        <button type="button" className={`wb-tool${tool === 'pen' ? ' active' : ''}`} onClick={() => setTool('pen')} title="Pen"><PenLine size={16} /></button>
        <button type="button" className={`wb-tool${tool === 'eraser' ? ' active' : ''}`} onClick={() => setTool('eraser')} title="Eraser"><Eraser size={16} /></button>
        <span style={{ width: 1, height: 22, background: 'var(--line)', margin: '0 4px' }} />
        {colors.map((swatch) => (
          <button key={swatch} type="button" className={`wb-color${color === swatch && tool === 'pen' ? ' active' : ''}`} style={{ background: swatch }} onClick={() => { setColor(swatch); setTool('pen'); }} aria-label={`Color ${swatch}`} />
        ))}
        <span style={{ width: 1, height: 22, background: 'var(--line)', margin: '0 4px' }} />
        <input type="range" min={2} max={20} value={width} onChange={(event) => setWidth(Number(event.target.value))} style={{ width: 80 }} aria-label="Brush size" />
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={download}><Download size={14} /> PNG</button>
          {canClear && <button type="button" className="btn btn-danger btn-sm" onClick={() => { if (window.confirm('Clear the shared whiteboard for everyone?')) onClear(); }}><Trash2 size={14} /> Clear</button>}
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}><X size={14} /> Close</button>
        </div>
      </div>
      <div className="wb-canvas-wrap" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className="wb-canvas"
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={pointerUp}
        />
      </div>
    </div>
  );
}
