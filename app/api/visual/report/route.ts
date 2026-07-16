import { NextRequest } from "next/server";
import { existsSync, readFileSync } from "fs";
import { loadRun, resolveImage } from "@/lib/visual/store";
import type { VisualRun, VisualSnapshot } from "@/types";

// ── Image helpers ─────────────────────────────────────────────────────────────

function b64(path: string | null): string {
  if (!path || !existsSync(path)) return "";
  try { return readFileSync(path).toString("base64"); } catch { return ""; }
}
function png(path: string | null): string {
  const d = b64(path);
  return d ? `data:image/png;base64,${d}` : "";
}

// ── Status helpers ────────────────────────────────────────────────────────────

const STATUS: Record<string, { color: string; bg: string; label: string; icon: string }> = {
  pass:     { color: "#10b981", bg: "rgba(16,185,129,.12)",  label: "Passed",   icon: "✓" },
  approved: { color: "#10b981", bg: "rgba(16,185,129,.12)",  label: "Approved", icon: "✓" },
  diff:     { color: "#f59e0b", bg: "rgba(245,158,11,.12)",  label: "Diff",     icon: "⚠" },
  new:      { color: "#6366f1", bg: "rgba(99,102,241,.12)",  label: "New",      icon: "★" },
  rejected: { color: "#ef4444", bg: "rgba(239,68,68,.12)",   label: "Rejected", icon: "✗" },
  baseline: { color: "#22d3ee", bg: "rgba(34,211,238,.12)",  label: "Baseline", icon: "○" },
};
function st(s: string) {
  return STATUS[s] ?? { color: "#64748b", bg: "rgba(100,116,139,.12)", label: s, icon: "?" };
}

// ── Snapshot card builder ─────────────────────────────────────────────────────

function snapshotCard(snap: VisualSnapshot, run: VisualRun): string {
  const { color, bg, label, icon } = st(snap.status);

  const actualUrl     = png(resolveImage({ runId: run.runId, kind: "actual",     key: snap.key }));
  const baselineUrl   = png(resolveImage({ project: run.project,                 key: snap.key }));
  const diffUrl       = png(resolveImage({ runId: run.runId, kind: "diff",       key: snap.key }));
  const annotatedUrl  = png(resolveImage({ runId: run.runId, kind: "annotated",  key: snap.key }));

  // Diff stats line
  const diffLine = snap.diffPixels != null
    ? `<div class="diff-stats">
        <span>Δ ${snap.diffPixels.toLocaleString()} px
          (${(snap.diffRatio! * 100).toFixed(2)}%)
        </span>
        ${snap.dimensionsChanged ? '<span class="pill amber">Dimensions changed</span>' : ""}
        ${snap.regions?.length ? `<span class="pill slate">${snap.regions.length} region${snap.regions.length !== 1 ? "s" : ""}</span>` : ""}
      </div>`
    : "";

  // Triage block
  const triageBlock = snap.triage
    ? `<div class="triage">
        <span class="triage-label">AI Triage:</span>
        <span class="pill ${snap.triage.severity}">${snap.triage.severity}</span>
        <span class="pill slate">${snap.triage.classification}</span>
        <span class="triage-desc">${snap.triage.description}</span>
        <span class="pill ${snap.triage.recommendation === "approve" ? "green" : snap.triage.recommendation === "reject" ? "red" : "indigo"}">
          Rec: ${snap.triage.recommendation}
        </span>
      </div>`
    : "";

  // Image panels
  let imageHtml = "";
  if (run.mode === "baseline") {
    imageHtml = actualUrl
      ? `<div class="img-grid">
          <div class="img-col"><div class="col-label">Captured</div>
            <img src="${actualUrl}" onclick="openModal(this.src)" /></div>
        </div>`
      : "";
  } else {
    const cols: string[] = [];
    if (baselineUrl) {
      cols.push(`<div class="img-col">
        <div class="col-label">Baseline</div>
        <img src="${baselineUrl}" onclick="openModal(this.src)" />
      </div>`);
    } else {
      cols.push(`<div class="img-col no-img-col">
        <div class="col-label">Baseline</div>
        <div class="no-img">No baseline stored</div>
      </div>`);
    }
    if (actualUrl) {
      cols.push(`<div class="img-col">
        <div class="col-label">Current</div>
        <img src="${actualUrl}" onclick="openModal(this.src)" />
      </div>`);
    }
    // Prefer annotated (has region boxes), fall back to raw diff
    const diffDisplay = annotatedUrl || diffUrl;
    if (diffDisplay) {
      cols.push(`<div class="img-col">
        <div class="col-label">${annotatedUrl ? "Annotated" : "Diff"}</div>
        <img src="${diffDisplay}" onclick="openModal(this.src)" />
      </div>`);
    }
    if (diffUrl && diffUrl !== diffDisplay) {
      cols.push(`<div class="img-col">
        <div class="col-label">Diff</div>
        <img src="${diffUrl}" onclick="openModal(this.src)" />
      </div>`);
    }

    imageHtml = `<div class="img-grid">${cols.join("")}</div>`;

    // Interactive comparison slider (baseline vs current)
    if (baselineUrl && actualUrl) {
      imageHtml += `
      <div class="compare-section">
        <div class="col-label" style="margin-bottom:8px">Interactive Comparison — drag to reveal</div>
        <div class="cmp-wrap" data-compare>
          <img class="cmp-after" src="${actualUrl}" draggable="false" />
          <div class="cmp-before-wrap">
            <img class="cmp-before" src="${baselineUrl}" draggable="false" />
          </div>
          <div class="cmp-handle">
            <div class="handle-line"></div>
            <div class="handle-knob">◀▶</div>
          </div>
        </div>
        <p class="compare-hint">← Baseline on the left · Current on the right →</p>
      </div>`;
    }
  }

  return `
<div class="snap-card" id="${snap.key}">
  <div class="snap-header" style="background:${bg};border-left:4px solid ${color}">
    <div class="snap-title">
      <span class="snap-name">${snap.name}</span>
      <span class="snap-browser">${snap.browser}</span>
    </div>
    <div class="snap-right">
      <span class="status-badge" style="color:${color};background:${bg};border:1px solid ${color}40">
        ${icon} ${label}
      </span>
    </div>
    ${diffLine}
    ${triageBlock}
  </div>
  ${imageHtml}
</div>`;
}

// ── Full HTML report ──────────────────────────────────────────────────────────

function buildReport(run: VisualRun): string {
  const date = new Date(run.createdAt).toLocaleString("en-US", {
    year: "numeric", month: "long", day: "numeric",
    hour: "2-digit", minute: "2-digit",
  });

  const counts = {
    total:    run.snapshots.length,
    baseline: run.snapshots.filter(s => s.status === "baseline").length,
    pass:     run.snapshots.filter(s => s.status === "pass").length,
    diff:     run.snapshots.filter(s => s.status === "diff").length,
    new:      run.snapshots.filter(s => s.status === "new").length,
    approved: run.snapshots.filter(s => s.status === "approved").length,
    rejected: run.snapshots.filter(s => s.status === "rejected").length,
  };

  const summaryCards = [
    { label: "Total",    n: counts.total,    color: "#e2e8f0" },
    { label: "Baseline", n: counts.baseline, color: "#22d3ee" },
    { label: "Passed",   n: counts.pass,     color: "#10b981" },
    { label: "Diff",     n: counts.diff,     color: "#f59e0b" },
    { label: "New",      n: counts.new,      color: "#6366f1" },
    { label: "Approved", n: counts.approved, color: "#10b981" },
    { label: "Rejected", n: counts.rejected, color: "#ef4444" },
  ]
    .filter(c => c.n > 0)
    .map(c => `<div class="sum-card">
      <div class="sum-n" style="color:${c.color}">${c.n}</div>
      <div class="sum-l" style="color:${c.color}">${c.label}</div>
    </div>`)
    .join("");

  const toc = run.snapshots.map(s => {
    const { color, icon } = st(s.status);
    return `<a href="#${s.key}" class="toc-item">
      <span style="color:${color};width:14px;display:inline-block">${icon}</span>
      <span class="toc-name">${s.name}</span>
    </a>`;
  }).join("");

  const cards = run.snapshots.map(s => snapshotCard(s, run)).join("\n");

  const passRate = counts.total > 0
    ? Math.round(((counts.pass + counts.approved + counts.baseline) / counts.total) * 100)
    : 0;

  return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>Visual Report — ${run.project} — ${date}</title>
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root[data-theme="dark"]{
  --bg:#06060e;--bg-card:#0f0f1a;--bg-2:#141424;--bg-3:#1e1e35;
  --border:rgba(255,255,255,.07);--text:#e2e8f0;--muted:#64748b;--dim:#334155;
  --shadow:0 4px 24px rgba(0,0,0,.5);
}
:root[data-theme="light"]{
  --bg:#f1f5f9;--bg-card:#fff;--bg-2:#f8fafc;--bg-3:#e2e8f0;
  --border:#e2e8f0;--text:#0f172a;--muted:#475569;--dim:#cbd5e1;
  --shadow:0 2px 12px rgba(0,0,0,.08);
}
body{background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;line-height:1.6}
a{color:inherit;text-decoration:none}
img{display:block;border-radius:6px;border:1px solid var(--border)}

/* Layout */
.layout{display:grid;grid-template-columns:220px 1fr;min-height:100vh}
.sidebar{position:sticky;top:0;height:100vh;overflow-y:auto;background:var(--bg-card);border-right:1px solid var(--border);padding:20px 14px;flex-shrink:0}
.main{padding:40px 48px;min-width:0}
@media(max-width:900px){.layout{grid-template-columns:1fr}.sidebar{display:none}.main{padding:20px 16px}}

/* Sidebar */
.side-brand{font-size:10px;font-weight:800;letter-spacing:.15em;text-transform:uppercase;color:#6366f1;margin-bottom:20px}
.toc-heading{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:var(--muted);margin-bottom:8px;padding-left:8px}
.toc-item{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:6px;font-size:12px;color:var(--muted);transition:all .12s;margin-bottom:1px;overflow:hidden}
.toc-item:hover{background:var(--bg-2);color:var(--text)}
.toc-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1}

/* Header */
.rpt-header{margin-bottom:36px}
.brand-line{font-size:11px;font-weight:700;letter-spacing:.15em;text-transform:uppercase;color:#6366f1;margin-bottom:10px}
.rpt-title{font-size:32px;font-weight:800;letter-spacing:-.02em;margin-bottom:4px}
.rpt-meta{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 16px}
.chip{background:var(--bg-2);border:1px solid var(--border);padding:3px 12px;border-radius:999px;font-size:12px;color:var(--muted)}
.chip.mode-baseline{color:#22d3ee;border-color:#22d3ee40;background:rgba(34,211,238,.07)}
.chip.mode-current{color:#f59e0b;border-color:#f59e0b40;background:rgba(245,158,11,.07)}
.hdr-actions{display:flex;gap:8px}
.btn{padding:6px 14px;border-radius:8px;border:1px solid var(--border);background:var(--bg-2);color:var(--muted);cursor:pointer;font-size:12px;font-weight:600;transition:all .15s}
.btn:hover{color:var(--text);border-color:#6366f1;background:rgba(99,102,241,.08)}
.pass-bar-wrap{margin:20px 0;height:6px;border-radius:999px;background:var(--bg-3);overflow:hidden}
.pass-bar{height:100%;border-radius:999px;background:linear-gradient(90deg,#10b981,#6366f1);transition:width .6s ease}

/* Summary */
.summary{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:32px}
.sum-card{background:var(--bg-card);border:1px solid var(--border);border-radius:12px;padding:16px 20px;min-width:90px;text-align:center;box-shadow:var(--shadow)}
.sum-n{font-size:30px;font-weight:800;line-height:1}
.sum-l{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.12em;margin-top:2px}

/* Snapshot card */
.snap-card{background:var(--bg-card);border:1px solid var(--border);border-radius:16px;overflow:hidden;margin-bottom:24px;box-shadow:var(--shadow)}
.snap-header{padding:14px 20px}
.snap-title{display:flex;align-items:center;gap:10px;margin-bottom:4px}
.snap-name{font-weight:700;font-size:15px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.snap-browser{font-size:11px;padding:2px 8px;border-radius:999px;background:var(--bg-3);color:var(--muted);white-space:nowrap}
.snap-right{display:flex;align-items:center;gap:8px}
.status-badge{font-size:11px;font-weight:700;padding:3px 10px;border-radius:999px}
.diff-stats{font-size:12px;color:var(--muted);margin-top:4px;display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.triage{font-size:11px;color:var(--muted);margin-top:6px;display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.triage-label{font-weight:700;color:var(--muted)}
.triage-desc{font-style:italic;flex:1}

/* Pills */
.pill{padding:1px 7px;border-radius:999px;font-size:10px;font-weight:700}
.pill.low{color:#10b981;background:rgba(16,185,129,.12)}
.pill.medium{color:#f59e0b;background:rgba(245,158,11,.12)}
.pill.high{color:#ef4444;background:rgba(239,68,68,.12)}
.pill.amber{color:#f59e0b;background:rgba(245,158,11,.12)}
.pill.slate{color:#94a3b8;background:rgba(148,163,184,.1)}
.pill.green{color:#10b981;background:rgba(16,185,129,.12)}
.pill.red{color:#ef4444;background:rgba(239,68,68,.12)}
.pill.indigo{color:#6366f1;background:rgba(99,102,241,.12)}

/* Image grid */
.img-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));border-top:1px solid var(--border)}
.img-col{padding:16px;border-right:1px solid var(--border);min-width:0}
.img-col:last-child{border-right:none}
.col-label{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:var(--muted);margin-bottom:8px}
.img-col img{width:100%;cursor:zoom-in;transition:opacity .15s;object-fit:contain;max-height:480px}
.img-col img:hover{opacity:.88}
.no-img-col{padding:16px;border-right:1px solid var(--border)}
.no-img{display:flex;align-items:center;justify-content:center;height:120px;border-radius:8px;font-size:13px;color:var(--dim);background:var(--bg-2);border:1px dashed var(--border)}

/* Compare slider */
.compare-section{padding:16px 20px;border-top:1px solid var(--border);background:var(--bg-2)}
.compare-hint{font-size:11px;color:var(--dim);text-align:center;margin-top:8px}
.cmp-wrap{position:relative;overflow:hidden;border-radius:8px;border:1px solid var(--border);cursor:col-resize;user-select:none;-webkit-user-select:none}
.cmp-after{width:100%;display:block;pointer-events:none}
.cmp-before-wrap{position:absolute;inset:0;overflow:hidden;width:50%}
.cmp-before{display:block;pointer-events:none}
.cmp-handle{position:absolute;top:0;bottom:0;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;pointer-events:none}
.handle-line{flex:1;width:2px;background:rgba(255,255,255,.9);box-shadow:0 0 6px rgba(0,0,0,.5)}
.handle-knob{position:absolute;top:50%;transform:translateY(-50%);width:38px;height:38px;border-radius:50%;background:#fff;color:#0f172a;font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 12px rgba(0,0,0,.5)}

/* Lightbox */
.modal{display:none;position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.9);backdrop-filter:blur(8px);align-items:center;justify-content:center;cursor:zoom-out}
.modal.open{display:flex}
.modal img{max-width:94vw;max-height:92vh;object-fit:contain;border-radius:10px;box-shadow:0 20px 80px rgba(0,0,0,.8);border:1px solid rgba(255,255,255,.1)}
.modal-close{position:absolute;top:16px;right:16px;width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.2);color:#fff;font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .15s}
.modal-close:hover{background:rgba(255,255,255,.25)}

/* Footer */
footer{text-align:center;padding:40px 20px 60px;color:var(--dim);font-size:12px;border-top:1px solid var(--border);margin-top:16px}
.footer-brand{font-weight:700;color:var(--muted);margin-bottom:4px}
</style>
</head>
<body>
<div class="layout">

  <!-- Sidebar TOC -->
  <nav class="sidebar">
    <div class="side-brand">TestForge</div>
    <div class="toc-heading">Snapshots (${run.snapshots.length})</div>
    ${toc}
  </nav>

  <!-- Main content -->
  <div class="main">

    <!-- Report header -->
    <div class="rpt-header">
      <div class="brand-line">TestForge · Visual Testing Report</div>
      <h1 class="rpt-title">${run.project}</h1>
      <div class="rpt-meta">
        <span class="chip mode-${run.mode}">${run.mode === "baseline" ? "Baseline Capture" : "Current + Compare"}</span>
        <span class="chip">${run.browser}</span>
        <span class="chip">${date}</span>
        ${run.sourceUrl ? `<span class="chip" title="${run.sourceUrl}">↗ ${run.sourceUrl.replace(/^https?:\/\//, "").slice(0, 50)}</span>` : ""}
        <span class="chip" style="color:var(--dim);font-size:11px">ID: ${run.runId}</span>
      </div>
      ${run.mode === "current" ? `<div class="pass-bar-wrap"><div class="pass-bar" style="width:${passRate}%"></div></div>` : ""}
      <div class="hdr-actions">
        <button class="btn" onclick="toggleTheme()">⊙ Toggle Theme</button>
        <button class="btn" onclick="window.print()">🖨 Print</button>
      </div>
    </div>

    <!-- Summary -->
    <div class="summary">${summaryCards}</div>

    <!-- Snapshot cards -->
    ${cards}

    <footer>
      <div class="footer-brand">TestForge · Visual Testing</div>
      <div>Report generated ${date} · Project: ${run.project} · Run: ${run.runId}</div>
      <div style="margin-top:8px;font-size:11px">
        ${counts.diff} diff${counts.diff !== 1 ? "s" : ""} ·
        ${counts.pass} passed ·
        ${counts.approved} approved ·
        ${counts.rejected} rejected
      </div>
    </footer>
  </div>
</div>

<!-- Lightbox -->
<div class="modal" id="modal" onclick="closeModal()">
  <button class="modal-close" onclick="closeModal()">✕</button>
  <img id="modalImg" src="" />
</div>

<script>
// Theme
function toggleTheme(){
  const h=document.documentElement;
  h.dataset.theme=h.dataset.theme==='dark'?'light':'dark';
  localStorage.setItem('tfTheme',h.dataset.theme);
}
(function(){
  const t=localStorage.getItem('tfTheme');
  if(t)document.documentElement.dataset.theme=t;
})();

// Lightbox
function openModal(src){
  document.getElementById('modalImg').src=src;
  document.getElementById('modal').classList.add('open');
}
function closeModal(){document.getElementById('modal').classList.remove('open');}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});

// Comparison slider
document.querySelectorAll('[data-compare]').forEach(function(cmp){
  var bw=cmp.querySelector('.cmp-before-wrap');
  var bImg=cmp.querySelector('.cmp-before');
  var hnd=cmp.querySelector('.cmp-handle');
  var drag=false;

  function syncBeforeWidth(){
    bImg.style.width=cmp.offsetWidth+'px';
  }
  syncBeforeWidth();
  window.addEventListener('resize',syncBeforeWidth);

  function update(clientX){
    var rect=cmp.getBoundingClientRect();
    var pct=Math.max(0,Math.min(100,(clientX-rect.left)/rect.width*100));
    bw.style.width=pct+'%';
    hnd.style.left=pct+'%';
    hnd.style.transform='translateX(-50%)';
  }

  cmp.addEventListener('mousedown',function(e){drag=true;update(e.clientX);e.preventDefault();});
  document.addEventListener('mouseup',function(){drag=false;});
  document.addEventListener('mousemove',function(e){if(drag)update(e.clientX);});
  cmp.addEventListener('touchstart',function(e){drag=true;update(e.touches[0].clientX);},{passive:true});
  document.addEventListener('touchend',function(){drag=false;});
  document.addEventListener('touchmove',function(e){if(drag)update(e.touches[0].clientX);},{passive:true});
});
</script>
</body>
</html>`;
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const runId  = req.nextUrl.searchParams.get("runId");
  const inline = req.nextUrl.searchParams.get("inline") === "true";

  if (!runId) return new Response("runId is required", { status: 400 });

  const run = loadRun(runId);
  if (!run) return new Response("Run not found", { status: 404 });

  const html = buildReport(run);
  const safe = run.project.replace(/[^a-z0-9_-]/gi, "-").slice(0, 40);
  const filename = `visual-report-${safe}-${run.runId}.html`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": inline ? "inline" : `attachment; filename="${filename}"`,
      "Cache-Control": "no-cache",
    },
  });
}
