// One modal at a time. Do not move an obscured 3D scene or let its global
// shortcuts consume Escape / Space while a child is operating the dialog.
const active = new WeakMap();
const selectable = 'button:not(:disabled), a[href], select, input, [tabindex="0"]';

export function openDialog(el, close, focusOnClose) {
  const doc = el.ownerDocument;
  doc.querySelector('.discovery-notice')?.remove();
  const existing = active.get(doc);
  if (existing?.el === el) return;
  if (existing) existing.close();
  const before = focusOnClose ?? doc.activeElement;
  const panel = el.firstElementChild;
  el.setAttribute('aria-modal','true');
  const onKey = (e) => {
    if (e.key === 'Escape' || e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    const buttons = [...el.querySelectorAll(selectable)].filter((b) =>
      !b.closest('[hidden],[inert]') && b.getClientRects().length);
    if (!buttons.length) return;
    const edge = e.shiftKey ? buttons[0] : buttons.at(-1);
    if (doc.activeElement === edge || !el.contains(doc.activeElement)) {
      e.preventDefault();
      (e.shiftKey ? buttons.at(-1) : buttons[0]).focus();
    }
  };
  const siblings = [...doc.body.children].filter((s) => s !== el && !s.inert && !s.matches('script,style'));
  for (const s of siblings) s.inert = true;
  active.set(doc, { el, close, before, onKey, siblings });
  doc.addEventListener('keydown', onKey, true);
  if (panel) panel.scrollTop = 0;
  el.querySelector(selectable)?.focus({preventScroll:true});
}

export function closeDialog(el) {
  const doc = el.ownerDocument;
  const state = active.get(doc);
  if (state?.el !== el) return;
  active.delete(doc);
  doc.removeEventListener('keydown', state.onKey, true);
  for (const s of state.siblings) s.inert = false;
  if (state.before?.isConnected && !state.before.closest('[hidden],[inert]')) {
    state.before.focus({preventScroll:true});
  }
}

export function dialogIsOpen(doc) {
  return doc && active.has(doc);
}
