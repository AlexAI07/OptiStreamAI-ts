/* ============================================================
   OptiStreamAI Pilot Program — application form handler
   ============================================================ */

// Smooth-scroll with offset for sticky topbar
document.querySelectorAll('a[href^="#"]').forEach(a => {
  a.addEventListener('click', (e) => {
    const href = a.getAttribute('href');
    if (href === '#' || href.length < 2) return;
    const target = document.querySelector(href);
    if (!target) return;
    e.preventDefault();
    const offset = 70;
    const y = target.getBoundingClientRect().top + window.pageYOffset - offset;
    window.scrollTo({ top: y, behavior: 'smooth' });
  });
});

/**
 * Handle the pilot application submission.
 *
 * Strategy (pre-backend):
 *   1. Build a structured email body from form fields
 *   2. Open the user's mail client with mailto:
 *   3. Show a success card with Calendly fallback
 *
 * Once we have a backend (Formspree, Netlify Forms, or a custom API),
 * we swap the mailto for a fetch() POST and keep the same UX.
 */
function handleApply(e) {
  e.preventDefault();
  const f = e.target;

  // Pull all fields
  const data = {
    name:    f.name.value.trim(),
    email:   f.email.value.trim(),
    company: f.company.value.trim(),
    role:    f.role.value.trim(),
    size:    f.size.value,
    streams: f.streams.value,
    problem: f.problem.value.trim(),
    when:    f.when.value,
    source:  f.source.value,
  };

  // Required fields guard
  if (!data.name || !data.email || !data.company || !data.role) {
    alert('Please fill in the required fields (name, email, company, role).');
    return false;
  }

  // Compose structured email body
  const subject = `OptiStreamAI Pilot Application — ${data.company}`;
  const lines = [
    `Pilot application from ${data.name} <${data.email}>`,
    ``,
    `Company:          ${data.company}`,
    `Role:             ${data.role}`,
    `Company size:     ${data.size || '—'}`,
    `Streaming volume: ${data.streams || '—'}`,
    `Preferred start:  ${data.when || '—'}`,
    `Source:           ${data.source || '—'}`,
    ``,
    `What problem are you hoping to solve?`,
    data.problem || '(not specified)',
    ``,
    `---`,
    `Submitted from optistreamai.com/pilot`,
    `${new Date().toISOString()}`,
  ];
  const body = lines.join('\n');

  // Open mail client
  const mailto = `mailto:hello@optistreamai.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  window.location.href = mailto;

  // Show success state
  setTimeout(() => {
    f.style.display = 'none';
    document.getElementById('apply-success').hidden = false;
    document.getElementById('apply-success').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, 400);

  // Track submission in localStorage (lightweight; not analytics)
  try {
    const log = JSON.parse(localStorage.getItem('optistream_pilot_apps') || '[]');
    log.push({
      ts: new Date().toISOString(),
      company: data.company,
      role: data.role,
    });
    localStorage.setItem('optistream_pilot_apps', JSON.stringify(log));
  } catch (_) { /* ignore */ }

  return false;
}

// Pre-fill UTM parameters into hidden source field if present
(function utmAutofill() {
  const qs = new URLSearchParams(location.search);
  const utm = qs.get('utm_source') || qs.get('source') || qs.get('ref');
  if (!utm) return;
  const sourceEl = document.getElementById('f-source');
  if (!sourceEl) return;
  // If utm matches a known option, select it; otherwise leave default
  const map = {
    linkedin: 'LinkedIn',
    li: 'LinkedIn',
    email: 'Direct outreach from founder',
    founder: 'Direct outreach from founder',
    ref: 'Industry contact / referral',
    referral: 'Industry contact / referral',
    conf: 'Conference / event',
    event: 'Conference / event',
    google: 'Search / Google',
    search: 'Search / Google',
  };
  const target = map[utm.toLowerCase()];
  if (target) {
    [...sourceEl.options].forEach(o => { if (o.text === target) o.selected = true; });
  }
})();

// Pre-fill company if provided in URL (?company=Acme) - useful for personalized outreach links
(function companyAutofill() {
  const qs = new URLSearchParams(location.search);
  const c = qs.get('company') || qs.get('co');
  if (!c) return;
  const el = document.getElementById('f-company');
  if (el) el.value = c;
})();

// Pre-fill name if provided (?name=Slava)
(function nameAutofill() {
  const qs = new URLSearchParams(location.search);
  const n = qs.get('name') || qs.get('to');
  if (!n) return;
  const el = document.getElementById('f-name');
  if (el) el.value = n;
})();
