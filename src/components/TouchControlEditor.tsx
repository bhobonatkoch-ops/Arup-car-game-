import { Check, RotateCcw } from 'lucide-react';
import { useRef, useState } from 'react';
import { createDefaultControls } from '../game/settings';
import type { ControlButtonLayout } from '../game/types';

interface TouchControlEditorProps {
  controls: Record<ControlButtonLayout['id'], ControlButtonLayout>;
  onSave: (next: Record<ControlButtonLayout['id'], ControlButtonLayout>) => void;
  onCancel: () => void;
}

export function TouchControlEditor({
  controls,
  onSave,
  onCancel,
}: TouchControlEditorProps) {
  const [draft, setDraft] = useState(controls);
  const [selectedId, setSelectedId] = useState<ControlButtonLayout['id']>('accel');
  const dragRef = useRef<{
    id: ControlButtonLayout['id'];
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const selected = draft[selectedId];

  const handlePointerDown = (
    e: React.PointerEvent,
    id: ControlButtonLayout['id']
  ) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedId(id);
    const rect = document.body.getBoundingClientRect();
    const curX = (draft[id].x / 100) * rect.width;
    const curY = (draft[id].y / 100) * rect.height;
    dragRef.current = {
      id,
      offsetX: e.clientX - curX,
      offsetY: e.clientY - curY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const { id, offsetX, offsetY } = dragRef.current;
    const rect = document.body.getBoundingClientRect();
    const nx = Math.max(5, Math.min(95, ((e.clientX - offsetX) / rect.width) * 100));
    const ny = Math.max(18, Math.min(93, ((e.clientY - offsetY) / rect.height) * 100));
    setDraft((prev) => ({
      ...prev,
      [id]: { ...prev[id], x: nx, y: ny },
    }));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-[#0b0d10]/88 select-none"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Top toolbar for selected button properties */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 flex w-[94vw] max-w-3xl flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-[#121721] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-4">
          <div className="text-xs">
            <span className="text-slate-400">Selected: </span>
            <span className="font-display font-bold text-amber-400">
              {selected.label}
            </span>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-200">
            <span>Size</span>
            <input
              type="range"
              min={0.7}
              max={1.5}
              step={0.05}
              value={selected.size}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  [selectedId]: {
                    ...prev[selectedId],
                    size: parseFloat(e.target.value),
                  },
                }))
              }
              className="ehr-slider w-24"
            />
            <span className="font-mono-num w-9 text-amber-300">
              {Math.round(selected.size * 100)}%
            </span>
          </label>

          <label className="flex items-center gap-2 text-xs text-slate-200">
            <span>Opacity</span>
            <input
              type="range"
              min={0.25}
              max={1.0}
              step={0.05}
              value={selected.opacity}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  [selectedId]: {
                    ...prev[selectedId],
                    opacity: parseFloat(e.target.value),
                  },
                }))
              }
              className="ehr-slider w-24"
            />
            <span className="font-mono-num w-9 text-amber-300">
              {Math.round(selected.opacity * 100)}%
            </span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDraft(createDefaultControls())}
            className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0d1117] px-3 text-xs font-semibold text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Defaults
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[36px] rounded-lg border border-white/15 bg-[#0d1117] px-3 text-xs font-semibold text-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(draft)}
            className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-[#0b0d10]"
          >
            <Check className="h-3.5 w-3.5" />
            Save
          </button>
        </div>
      </div>

      {/* Subtle grid guide */}
      <div className="pointer-events-none flex h-full w-full items-center justify-center">
        <p className="text-xs text-slate-400">
          Drag any driving button to reposition it · Tap to adjust size & transparency
        </p>
      </div>

      {/* Draggable buttons */}
      {(Object.values(draft) as ControlButtonLayout[]).map((btn) => {
        const isSel = btn.id === selectedId;
        const basePx = 56 * btn.size;
        return (
          <button
            key={btn.id}
            type="button"
            onPointerDown={(e) => handlePointerDown(e, btn.id)}
            style={{
              left: `${btn.x}%`,
              top: `${btn.y}%`,
              width: `${basePx}px`,
              height: `${basePx}px`,
              opacity: btn.opacity,
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute flex touch-none items-center justify-center rounded-full border-2 font-display text-xs font-bold uppercase cursor-move ${
              isSel
                ? 'border-amber-400 bg-amber-500/30 text-white'
                : 'border-white/35 bg-[#121721]/85 text-slate-100'
            }`}
          >
            {btn.label}
          </button>
        );
      })}
    </div>
  );
}
