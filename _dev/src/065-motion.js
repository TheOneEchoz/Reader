/* ================= motion =================
   What opens, closes or moves shows it, shortly. It is only a picture of what has happened already: the page is in its new state at once, so nothing waits
   for it and nothing depends on it. Not where the device asks for less motion, and never while the app locks. */
const Motion = {
  MS: 170, EASE: 'cubic-bezier(.2,.7,.2,1)', still: matchMedia('(prefers-reduced-motion: reduce)'),
  get off() { return this.still.matches || document.hidden || !$('#shield').hidden; },
  play(el, from, o = {}) { try { return el.animate(from, { duration: this.MS, easing: this.EASE, ...o }); } catch (e) { return null; } },
  /* a picture of something that is not there any more: it cannot be used or found */
  ghost(el) { const c = el.cloneNode(true); c.inert = true; c.setAttribute('aria-hidden', 'true'); [c, ...$$('[id],[data-f]', c)].forEach(x => { x.removeAttribute('id'); x.removeAttribute('data-f'); }); return c; },
  height(el, open) {
    const h1 = el.offsetHeight; if (!h1) return null; const a = { height: '0px', opacity: .3, overflow: 'hidden', paddingTop: '0px', paddingBottom: '0px' }, z = { height: h1 + 'px', opacity: 1, overflow: 'hidden' };
    return this.play(el, open ? [a, z] : [z, a], open ? {} : { fill: 'forwards' });
  },
  /* A button that folds something out says so (aria-expanded) and names it (aria-controls): that is all that is needed */
  fold(b) {
    const id = b.getAttribute('aria-controls'), was = b.getAttribute('aria-expanded') === 'true', old = was && document.getElementById(id), g = old && old.offsetHeight && old.getElementsByTagName('*').length < 1500 ? this.ghost(old) : null;
    requestAnimationFrame(() => {
      const head = $$('[aria-controls]').find(x => x.getAttribute('aria-controls') === id && x.offsetParent !== null), now = !!head && head.getAttribute('aria-expanded') === 'true'; if (!head || now === was || this.off) return;
      const ic = head.lastElementChild, body = document.getElementById(id);
      if (ic && ic.classList.contains('ic')) this.play(ic, [{ transform: was ? 'rotate(90deg)' : 'rotate(0deg)' }]);
      if (now) { if (body) this.height(body, true); return; }
      if (!g) return; if (body && body.parentNode) body.before(g); else head.after(g);
      const a = this.height(g, false); if (a) a.onfinish = a.oncancel = () => g.remove(); else g.remove();
    });
  },
  /* Where everything in a list was, by its name; then, once the list is drawn again: play it from there. pic: what in it changes its size (the rest only appears) */
  places(items, key, pic) {
    const m = new Map(); if (this.off) return m; const H = innerHeight;
    for (const e of items) { const r = e.getBoundingClientRect(); if (r.top > H + 200) break; if (r.bottom < -200 || !key(e)) continue; m.set(key(e), { r, p: pic && $(pic, e) ? $(pic, e).getBoundingClientRect() : null }); }
    return m;
  },
  moved(was, items, key, pic) {
    if (!was.size || this.off) return; const H = innerHeight, todo = [];
    for (const e of items) { const r = e.getBoundingClientRect(); if (r.top > H) break; if (r.bottom < 0) continue; const o = was.get(key(e)), pe = pic && $(pic, e); todo.push([e, r, o, pe, pe && pe.getBoundingClientRect()]); }
    for (const [e, r, o, pe, p] of todo) {
      if (!o) { this.play(e, [{ opacity: 0 }, { opacity: 1 }]); continue; }
      const same = !o.p || !p || (Math.abs(o.p.width - p.width) < 1 && Math.abs(o.p.height - p.height) < 1), a = same ? o.r : o.p, b = same ? r : p, dx = a.left - b.left, dy = a.top - b.top;
      if (same) { if (Math.abs(dx) + Math.abs(dy) > 1) this.play(e, [{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }]); continue; }
      if (!b.width || !b.height) continue;
      this.play(pe, [{ transformOrigin: '0 0', transform: `translate(${dx}px,${dy}px) scale(${a.width / b.width},${a.height / b.height})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 230 });
      for (const x of e.children) if (x !== pe) this.play(x, [{ opacity: 0 }, { opacity: 1 }], { duration: 230 });
    }
  },
  /* a sheet that closes goes down again (unless another one takes its place) */
  sheetOut(sheet) {
    if (this.off || sheet.getElementsByTagName('*').length > 2500) return; const g = this.ghost(sheet), sb = $('.sb', sheet), top = sb ? sb.scrollTop : 0; g.classList.add('sheetghost');
    this.sheetIn(); this.leaving = g; queueMicrotask(() => {
      if (!sheet.hidden || this.leaving !== g || this.off) return; document.body.append(g); if (top) $('.sb', g).scrollTop = top;
      this.play($('.scrim', g), [{ opacity: 1 }, { opacity: 0 }], { fill: 'forwards' }); const a = this.play($('.sp', g), [{ transform: 'none', opacity: 1 }, { transform: 'translateY(40px)', opacity: 0 }], { duration: 140, easing: 'ease-in', fill: 'forwards' });
      if (a) a.onfinish = a.oncancel = () => g.remove(); else g.remove();
    });
  },
  sheetIn() { if (this.leaving) this.leaving.remove(); this.leaving = null; },
};
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[aria-expanded][aria-controls]'); if (b && !Motion.off && b.getAttribute('role') !== 'combobox') Motion.fold(b); }, true);
