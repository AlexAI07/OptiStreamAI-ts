/* ============================================================
   OptiStreamAI marketing website — interactivity
   ============================================================ */

// Smooth-scroll all in-page anchor links (already handled by html { scroll-behavior } but this adds a small offset for the sticky nav)
document.querySelectorAll('a[href^="#"]').forEach(a => {
  a.addEventListener('click', (e) => {
    const href = a.getAttribute('href');
    if (href === '#' || href.length < 2) return;
    const target = document.querySelector(href);
    if (!target) return;
    e.preventDefault();
    const offset = 70; // sticky nav height
    const y = target.getBoundingClientRect().top + window.pageYOffset - offset;
    window.scrollTo({ top: y, behavior: 'smooth' });
  });
});

// Pilot form — friendly client-side handler (no backend yet, so we just
// open a pre-filled mailto + show a confirmation)
function handlePilotSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const email = form.email.value.trim();
  const company = form.company.value.trim();

  if (!email || !company) return;

  const subject = encodeURIComponent(`OptiStreamAI 14-day evaluation request — ${company}`);
  const body = encodeURIComponent(
    `Hi Alexander,\n\n` +
    `${company} would like to start a 14-day OptiStreamAI evaluation.\n\n` +
    `Contact email: ${email}\n\n` +
    `Please send next steps.\n\n` +
    `Best,`
  );
  window.location.href = `mailto:hello@optistreamai.com?subject=${subject}&body=${body}`;

  // Visual feedback
  const btn = form.querySelector('button');
  const orig = btn.textContent;
  btn.textContent = 'Opening email…';
  btn.disabled = true;
  setTimeout(() => {
    btn.textContent = '✓ Email drafted — check your mail app';
    setTimeout(() => {
      btn.textContent = orig;
      btn.disabled = false;
      form.reset();
    }, 3000);
  }, 600);
}

// Add subtle "scrolled" class to nav once user scrolls down
const navEl = document.querySelector('.nav');
function onScroll() {
  if (window.scrollY > 12) navEl.classList.add('scrolled');
  else navEl.classList.remove('scrolled');
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// Reveal-on-scroll for sections (subtle fade-in)
const io = new IntersectionObserver((entries) => {
  entries.forEach(en => {
    if (en.isIntersecting) {
      en.target.classList.add('in-view');
      io.unobserve(en.target);
    }
  });
}, { threshold: 0.12 });

document.querySelectorAll('.section, .hero-dashboard').forEach(el => {
  el.classList.add('reveal');
  io.observe(el);
});

// Inject reveal CSS (kept here so styles.css stays declarative)
const style = document.createElement('style');
style.textContent = `
  .reveal { opacity: 0; transform: translateY(16px); transition: opacity 0.6s ease, transform 0.6s ease; }
  .reveal.in-view { opacity: 1; transform: translateY(0); }
  .nav.scrolled { box-shadow: 0 1px 0 rgba(15,23,42,0.05), 0 4px 12px rgba(15,23,42,0.03); }
`;
document.head.appendChild(style);
