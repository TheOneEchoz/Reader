/* ================= sheet ================= */
let sheetOnClose = null;
let sheetScroll = null; // the menu that just closed and how far down it was, so reopening it (after a change) keeps the place
function openSheet(title, body, onClose) {
  const sb = $('#sheetBody'), again = !$('#sheet').hidden && $('#sheetTitle').textContent === title ? sb.scrollTop
    : sheetScroll && sheetScroll.title === title && Date.now() - sheetScroll.at < 600 ? sheetScroll.top : 0;
  sheetScroll = null;
  $('#sheetTitle').textContent = title;
  if (sheetBack) { sheetBack = null; body = h('div', { class: 'stack' }, h('button', { class: 'btn ghost small', style: 'justify-self:start', onclick: () => { closeSheet(); openGlobalSettings(); } }, icon('back'), 'Settings'), body); }
  sb.replaceRaw(body); $('#sheet .sp').classList.remove('half');
  $('#sheet').hidden = false; sheetOnClose = onClose || null; LOSTSCROLL.delete(sb);
  sb.scrollTop = again || 0; // a different menu starts at the top
  if (again) { const put = () => { if (sb.scrollTop !== again) sb.scrollTop = again; }; put(); requestAnimationFrame(put); setTimeout(put, 120); }
}
function closeSheet() {
  if ($('#sheet').hidden) return;
  sheetScroll = { title: $('#sheetTitle').textContent, top: $('#sheetBody').scrollTop, at: Date.now() };
  $('#sheet').hidden = true; $('#sheetBody').replaceChildren();
  const f = sheetOnClose; sheetOnClose = null; f && f();
}
$('#sheet .scrim').addEventListener('click', closeSheet);
$('#sheetClose').append(icon('x')); $('#sheetClose').addEventListener('click', closeSheet);

