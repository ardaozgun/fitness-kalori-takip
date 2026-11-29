/** Chart.js tema ve yaşam döngüsü yardımcıları (renkler CSS değişkenlerinden gelir). */
import { cssVar } from './ui.js';

const active = new Set();

export function destroyCharts() {
  for (const c of active) c.destroy();
  active.clear();
}

export function colors() {
  return {
    s1: cssVar('--series-1'),
    s2: cssVar('--series-2'),
    s3: cssVar('--series-3'),
    s4: cssVar('--series-4'),
    grid: cssVar('--grid'),
    axis: cssVar('--axis'),
    text: cssVar('--text-2'),
    ink: cssVar('--text'),
    surface: cssVar('--surface'),
    reference: cssVar('--reference'),
  };
}

export function chartsAvailable() {
  return typeof window.Chart === 'function';
}

export function makeChart(canvas, config) {
  if (!chartsAvailable()) return null;
  const c = colors();
  const { Chart } = window;
  Chart.defaults.locale = 'tr-TR';
  Chart.defaults.color = c.text;
  Chart.defaults.borderColor = c.grid;
  Chart.defaults.font.family = '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.plugins.legend.display = false; // açıklamalar HTML olarak çizilir
  Chart.defaults.plugins.tooltip.backgroundColor = c.ink;
  Chart.defaults.plugins.tooltip.titleColor = c.surface;
  Chart.defaults.plugins.tooltip.bodyColor = c.surface;
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
  Chart.defaults.plugins.tooltip.boxPadding = 4;
  Chart.defaults.maintainAspectRatio = false;
  const chart = new Chart(canvas, config);
  active.add(chart);
  return chart;
}

/** Ortak eksen ayarları: ince ızgara, sade eksen */
export function axes({ yTitle, yMin, ySuggestedMax, xTicks = 8, stacked = false } = {}) {
  const c = colors();
  return {
    x: {
      stacked,
      grid: { display: false },
      border: { color: c.axis },
      ticks: { maxTicksLimit: xTicks, maxRotation: 0, autoSkip: true },
    },
    y: {
      stacked,
      min: yMin,
      suggestedMax: ySuggestedMax,
      grid: { color: c.grid, drawTicks: false },
      border: { display: false },
      ticks: { padding: 8, maxTicksLimit: 6 },
      title: yTitle ? { display: true, text: yTitle } : undefined,
    },
  };
}

/** Yatay referans çizgisi (hedef) için veri seti */
export function referenceLine(label, value, length) {
  const c = colors();
  return {
    type: 'line',
    label,
    data: Array.from({ length }, () => value),
    borderColor: c.reference,
    borderWidth: 1.5,
    borderDash: [6, 5],
    pointRadius: 0,
    pointHoverRadius: 0,
    fill: false,
    order: 0,
  };
}
