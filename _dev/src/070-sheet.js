/* ================= sheet ================= */
let sheetOnClose = null;
let sheetScroll = null; // the menu that just closed and how far down it was, so reopening it (after a change) keeps the place
function openSheet(title, body, onClose) {
  const sb = $('#sheetBody'), again = !$('#sheet').hidden && $('#sheetTitle').textContent === title ? sb.scrollTop
    : sheetScroll && sheetScroll.title === title && Date.now() - sheetScroll.at < 600 ? sheetScroll.top : 0;
  sheetScroll = null; Motion.sheetIn();
  $('#sheetTitle').textContent = title;
  $('#sheetBack').hidden = !sheetBack; sheetBack = null;
  sb.replaceRaw(body); $('#sheet .sp').classList.remove('half');
  $('#sheet').hidden = false; sheetOnClose = onClose || null; LOSTSCROLL.delete(sb);
  sb.scrollTop = again || 0; // a different menu starts at the top
  if (again) { const put = () => { if (sb.scrollTop !== again) sb.scrollTop = again; }; put(); requestAnimationFrame(put); setTimeout(put, 120); }
}
function closeSheet() {
  if ($('#sheet').hidden) return;
  sheetScroll = { title: $('#sheetTitle').textContent, top: $('#sheetBody').scrollTop, at: Date.now() }; Motion.sheetOut($('#sheet'));
  $('#sheet').hidden = true; $('#sheetBody').replaceChildren();
  const f = sheetOnClose; sheetOnClose = null; f && f();
}
$('#sheet .scrim').addEventListener('click', closeSheet);
$('#sheetBack').append(icon('back')); $('#sheetBack').addEventListener('click', () => { closeSheet(); openGlobalSettings(true); });
$('#sheetClose').append(icon('x')); $('#sheetClose').addEventListener('click', closeSheet);

