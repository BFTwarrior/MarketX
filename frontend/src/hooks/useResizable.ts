'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { clamp } from '@/utils/math';

interface Options {
  /** 'col' drags horizontally (width), 'row' drags vertically (height). */
  axis: 'col' | 'row';
  /** Drag from this edge. For 'col' a 'right' panel grows when dragged left. */
  edge: 'left' | 'right' | 'top' | 'bottom';
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
  onResizeEnd?: (value: number | null) => void;
}

/**
 * Generic resizer. Attach `onPointerDown` to a handle element; the hook
 * tracks the pointer and reports the new size, clamped to [min, max].
 */
export function useResizable({ axis, edge, min, max, value, onChange, onResizeEnd }: Options) {
  const [active, setActive] = useState(false);
  const start = useRef({ pos: 0, size: 0 });
  const size = useRef(0);
  const pointer = useRef<number | null>(null);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0 || pointer.current !== null) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      pointer.current = e.pointerId;
      size.current = value;
      start.current = { pos: axis === 'col' ? e.clientX : e.clientY, size: value };
      setActive(true);
    },
    [axis, value],
  );

  useEffect(() => {
    if (!active) return;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer.current) return;
      const pos = axis === 'col' ? e.clientX : e.clientY;
      let delta = pos - start.current.pos;
      // For panels anchored to the right/bottom, dragging toward the centre grows them.
      if (edge === 'right' || edge === 'bottom') delta = -delta;
      size.current = clamp(start.current.size + delta, min, max);
      onChange(size.current);
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== pointer.current) return;
      pointer.current = null;
      setActive(false);
      onResizeEnd?.(event.type === 'pointercancel' ? null : size.current);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [active, axis, edge, min, max, onChange, onResizeEnd]);

  return { onPointerDown, active };
}
