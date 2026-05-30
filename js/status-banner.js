(async () => {
  try {
    const r = await fetch('https://status.projectreal.net/api/status', {
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return;
    const data = await r.json();
    const statuses = Object.values(data.services || {});
    const hasOutage   = statuses.some(v => v === 'outage');
    const hasDegraded = statuses.some(v => v === 'degraded');
    if (!hasOutage && !hasDegraded) return;
    const b = document.createElement('div');
    b.className = 'outage-banner' + (hasDegraded && !hasOutage ? ' outage-banner--degraded' : '');
    const level = hasOutage ? 'a major outage' : 'degraded performance';
    b.innerHTML = '&#9888;&#xFE0E; We are currently experiencing ' + level
      + '. Check <a href="https://status.projectreal.net" target="_blank" rel="noopener">status.projectreal.net</a> for live updates.';
    document.body.prepend(b);
  } catch {}
})();
