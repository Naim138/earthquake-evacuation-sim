// Light-Theme Canvas Charts for the Dashboard UI

function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  return { ctx, width: rect.width, height: rect.height };
}

// 1. Seismology Waveform
export class SeismographChart {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.buffer = Array(120).fill(0.0);
    this.maxVal = 4.0;
  }

  push(val) {
    this.buffer.shift();
    this.buffer.push(val);
  }

  reset() {
    this.buffer.fill(0.0);
  }

  draw() {
    if (!this.canvas) return;
    const { ctx, width, height } = setupCanvas(this.canvas);
    if (width === 0 || height === 0) return;

    ctx.clearRect(0, 0, width, height);

    // Grid lines (light gray slate)
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.04)';
    ctx.lineWidth = 1;
    for (let y = 10; y < height; y += 25) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Baseline (Zero Gs)
    const centerY = height - 15;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.12)';
    ctx.beginPath();
    ctx.moveTo(0, centerY);
    ctx.lineTo(width, centerY);
    ctx.stroke();

    // Waveform
    ctx.strokeStyle = '#ea580c'; // avoider orange/amber
    ctx.lineWidth = 1.8;
    ctx.shadowBlur = 3;
    ctx.shadowColor = 'rgba(234, 88, 12, 0.3)';
    
    ctx.beginPath();
    const len = this.buffer.length;
    const step = width / (len - 1);
    const scaleY = (height - 30) / this.maxVal;

    for (let i = 0; i < len; i++) {
      const x = i * step;
      const amp = this.buffer[i] * scaleY;
      const y = centerY - amp;
      
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();

    ctx.shadowBlur = 0; // reset

    // Numeric text indicator
    const currentVal = this.buffer[len - 1];
    ctx.fillStyle = '#ea580c';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(`${currentVal.toFixed(2)} g`, width - 55, 20);
  }
}

// 2. Cumulative Evacuation curve
export class EvacuationChart {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.dataPoints = [];
    this.maxAgents = 80;
    this.maxTime = 60.0;
  }

  setMaxAgents(max) {
    this.maxAgents = max;
  }

  setMaxTime(time) {
    this.maxTime = time;
  }

  push(time, count) {
    this.dataPoints.push({ time, count });
  }

  reset() {
    this.dataPoints = [];
  }

  draw() {
    if (!this.canvas) return;
    const { ctx, width, height } = setupCanvas(this.canvas);
    if (width === 0 || height === 0) return;

    ctx.clearRect(0, 0, width, height);

    const paddingLeft = 32;
    const paddingRight = 15;
    const paddingTop = 15;
    const paddingBottom = 20;

    const graphWidth = width - paddingLeft - paddingRight;
    const graphHeight = height - paddingTop - paddingBottom;

    // Grid details
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.04)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#475569'; // slate-600
    ctx.font = '10px Outfit';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    // Y Axis ticks
    const yTicks = 4;
    for (let i = 0; i <= yTicks; i++) {
      const val = Math.round((this.maxAgents / yTicks) * i);
      const y = paddingTop + graphHeight - (i / yTicks) * graphHeight;
      
      ctx.beginPath();
      ctx.moveTo(paddingLeft, y);
      ctx.lineTo(width - paddingRight, y);
      ctx.stroke();

      ctx.fillText(val, paddingLeft - 6, y);
    }

    // X Axis ticks
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const xTicks = 5;
    for (let i = 0; i <= xTicks; i++) {
      const timeVal = ((this.maxTime / xTicks) * i).toFixed(0);
      const x = paddingLeft + (i / xTicks) * graphWidth;

      ctx.fillText(`${timeVal}s`, x, paddingTop + graphHeight + 6);
    }

    // Border line
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.beginPath();
    ctx.moveTo(paddingLeft, paddingTop);
    ctx.lineTo(paddingLeft, paddingTop + graphHeight);
    ctx.lineTo(width - paddingRight, paddingTop + graphHeight);
    ctx.stroke();

    if (this.dataPoints.length === 0) return;

    // Plot step line
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#16a34a'; // green-600
    ctx.shadowBlur = 4;
    ctx.shadowColor = 'rgba(22, 163, 74, 0.25)';

    const points = this.dataPoints;
    const getX = (t) => paddingLeft + Math.min(1, t / this.maxTime) * graphWidth;
    const getY = (c) => paddingTop + graphHeight - (c / this.maxAgents) * graphHeight;

    ctx.beginPath();
    ctx.moveTo(getX(0), getY(0));

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const prevC = i > 0 ? points[i - 1].count : 0;
      ctx.lineTo(getX(p.time), getY(prevC));
      ctx.lineTo(getX(p.time), getY(p.count));
    }
    ctx.stroke();

    // Fill under the curve
    ctx.shadowBlur = 0;
    
    const grad = ctx.createLinearGradient(0, paddingTop, 0, paddingTop + graphHeight);
    grad.addColorStop(0, 'rgba(22, 163, 74, 0.12)');
    grad.addColorStop(1, 'rgba(22, 163, 74, 0.0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(paddingLeft, paddingTop + graphHeight);
    ctx.lineTo(getX(0), getY(0));

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const prevC = i > 0 ? points[i - 1].count : 0;
      ctx.lineTo(getX(p.time), getY(prevC));
      ctx.lineTo(getX(p.time), getY(p.count));
    }
    
    ctx.lineTo(getX(points[points.length - 1].time), paddingTop + graphHeight);
    ctx.closePath();
    ctx.fill();
  }
}
