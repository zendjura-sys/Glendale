/** Позначки редактора скріншотів (сайт): стрілки, текст і розмиття — у координатах картинки. */
export type Rect = { x: number; y: number; w: number; h: number };
export type Mark =
    | {
          type: 'arrow';
          x1: number;
          y1: number;
          x2: number;
          y2: number;
          color: string;
          width: number;
      }
    | {
          type: 'text';
          x: number;
          y: number;
          text: string;
          color: string;
          size: number;
      }
    | ({ type: 'blur' } & Rect)
    /** Суцільна заливка: на відміну від розмиття, під нею нічого не лишається. */
    | ({ type: 'fill'; color: string } & Rect);

/** Рамка з від’ємною шириною (тягнули вліво/вгору) → звичайна. */
export function normalizeRect(r: Rect): Rect {
    return {
        x: Math.min(r.x, r.x + r.w),
        y: Math.min(r.y, r.y + r.h),
        w: Math.abs(r.w),
        h: Math.abs(r.h),
    };
}

/** Розмір «пікселя» розмиття: ніки не прочитати, але видно, що там щось було. */
export function blurCell(rect: Rect): number {
    return Math.max(6, Math.round(Math.min(rect.w, rect.h) / 6));
}

/** Малює картинку й усі позначки на 2D-полотні (розмиття — мозаїкою, щоб текст не відновити). */
export function renderMarks(
    ctx: CanvasRenderingContext2D,
    image: CanvasImageSource,
    marks: Mark[],
): void {
    const { width, height } = ctx.canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    for (const mark of marks) {
        if (mark.type === 'fill') {
            const r = normalizeRect(mark);
            ctx.fillStyle = mark.color;
            ctx.fillRect(r.x, r.y, r.w, r.h);
        } else if (mark.type === 'blur') {
            const r = normalizeRect(mark);
            if (r.w < 2 || r.h < 2) continue;
            const cell = blurCell(r);
            const small = document.createElement('canvas');
            small.width = Math.max(1, Math.round(r.w / cell));
            small.height = Math.max(1, Math.round(r.h / cell));
            const s = small.getContext('2d');
            if (!s) continue;
            s.drawImage(
                ctx.canvas,
                r.x,
                r.y,
                r.w,
                r.h,
                0,
                0,
                small.width,
                small.height,
            );
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(
                small,
                0,
                0,
                small.width,
                small.height,
                r.x,
                r.y,
                r.w,
                r.h,
            );
            ctx.restore();
        } else if (mark.type === 'arrow') {
            const angle = Math.atan2(mark.y2 - mark.y1, mark.x2 - mark.x1);
            const head = mark.width * 4.5;
            ctx.save();
            ctx.strokeStyle = mark.color;
            ctx.fillStyle = mark.color;
            ctx.lineWidth = mark.width;
            ctx.lineCap = 'round';
            ctx.shadowColor = 'rgba(0,0,0,0.5)';
            ctx.shadowBlur = mark.width;
            ctx.beginPath();
            ctx.moveTo(mark.x1, mark.y1);
            ctx.lineTo(
                mark.x2 - Math.cos(angle) * head * 0.6,
                mark.y2 - Math.sin(angle) * head * 0.6,
            );
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(mark.x2, mark.y2);
            ctx.lineTo(
                mark.x2 - head * Math.cos(angle - 0.45),
                mark.y2 - head * Math.sin(angle - 0.45),
            );
            ctx.lineTo(
                mark.x2 - head * Math.cos(angle + 0.45),
                mark.y2 - head * Math.sin(angle + 0.45),
            );
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        } else {
            ctx.save();
            ctx.font = `700 ${Math.round(mark.size)}px Onest, system-ui, sans-serif`;
            ctx.textBaseline = 'middle';
            ctx.lineWidth = mark.size / 6;
            ctx.strokeStyle = mark.color === '#111111' ? '#ffffff' : '#000000';
            ctx.lineJoin = 'round';
            ctx.strokeText(mark.text, mark.x, mark.y);
            ctx.fillStyle = mark.color;
            ctx.fillText(mark.text, mark.x, mark.y);
            ctx.restore();
        }
    }
}
