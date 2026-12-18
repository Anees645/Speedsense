import { state, byId, money, num, monthText, shiftMonth } from './ui.js';
const instances = [];
export function removeCharts() {
  while (instances.length) instances.pop().destroy();
}
// Canvas colors are fixed when drawn. Repaint only the charts, leaving page inputs intact.
window.addEventListener('themechange', () => {
  if (instances.length) drawCharts();
});
const font = { family: 'DM Sans', size: 11, weight: 500 };
const tooltip = {
  padding: 12, cornerRadius: 9, backgroundColor: '#24243a', usePointStyle: true, boxPadding: 4,
  callbacks: { label: item => ` ${item.dataset.label}  ${money(item.raw)}` }
};
function make(id, config) {
  const canvas = document.getElementById(id);
  if (canvas) instances.push(new Chart(canvas, config));
}
export function drawCharts() {
  removeCharts();
  const css = getComputedStyle(document.documentElement);
  const color = name => css.getPropertyValue(name).trim();
  const grid = color('--chart-grid'), ink = color('--chart-label');
  const violet = color('--chart-current'), previous = color('--chart-previous');
  const surface = color('--surface');
  const { stats, days } = state.data;
  const running = state.chart === 'cumulative';
  const n = Math.max(days, stats.lastDaily.length);
  const shared = { pointRadius: 0, pointHitRadius: 15, pointHoverRadius: 4,
    pointHoverBorderWidth: 2, pointHoverBorderColor: surface, tension: 0.32, cubicInterpolationMode: 'monotone' };
  make('trend', {
    type: 'line',
    data: {
      labels: Array.from({ length: n }, (_, i) => i + 1),
      datasets: [
        { ...shared, label: monthText(state.month, true), data: running ? stats.running : stats.daily, borderColor: violet,
          borderWidth: 2.7, pointBackgroundColor: violet, fill: true, pointRadius: stats.daily.length === 1 ? 4 : 0,
          backgroundColor: context => {
            const { ctx, chartArea } = context.chart;
            if (!chartArea) return 'transparent';
            const g = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
            g.addColorStop(0, violet + '3d'); g.addColorStop(1, violet + '03');
            return g;
          } },
        { ...shared, label: monthText(shiftMonth(-1), true), data: running ? stats.lastRunning : stats.lastDaily,
          borderColor: previous, backgroundColor: previous, borderWidth: 2, borderDash: [5, 5] }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { intersect: false, mode: 'index' },
      plugins: { legend: { display: false }, tooltip: { ...tooltip, callbacks: { ...tooltip.callbacks,
        title: items => 'Day ' + items[0].label } } },
      scales: {
        x: { grid: { display: false }, border: { display: false },
          ticks: { color: ink, font, maxRotation: 0, autoSkip: false, padding: 6,
            callback: i => (i === 0 || (i + 1) % 5 === 0) ? i + 1 : '' } },
        y: { beginAtZero: true, suggestedMax: stats.spent || stats.prior ? undefined : 1000,
          grid: { color: grid, drawTicks: false }, border: { display: false, dash: [4, 4] },
          ticks: { color: ink, font, padding: 9, maxTicksLimit: 6, precision: 0,
            callback: v => v >= 1000000 ? v/1000000 + 'm' : v >= 1000 ? v/1000 + 'k' : num(v) } }
      }
    }
  });
  make('donut', {
    type: 'doughnut',
    data: { labels: stats.breakdown.map(c => c.name),
      datasets: [{ data: stats.breakdown.map(c => c.total),
        backgroundColor: stats.breakdown.map(c => byId(c._id).color), borderColor: surface,
        borderWidth: 2.5, borderRadius: 3, hoverOffset: 3 }] },
    options: { cutout: '74%', maintainAspectRatio: false, responsive: true, animation: false,
      plugins: { legend: { display: false }, tooltip: { ...tooltip,
        callbacks: { label: item => ' ' + money(item.raw) } } } }
  });
}
