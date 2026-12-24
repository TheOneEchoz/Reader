/* ================= direct Wi-Fi transfer (apps only) =================
   One app serves its encrypted page files on the home network; the other downloads many at once and writes them
   straight into its library. The files stay encrypted the whole way, and a one-time code is needed to get any. */
const LAN = {
  canServe: () => NATIVE && nativeHas('lanServe'),
  canFetch: () => NATIVE && nativeHas('lanFetch'),
  serve: token => ANDROID ? Nat('Tankobon').lanServe({ token }) : TkbDesktop.lanServe(token),
  stop: () => { try { return ANDROID ? Nat('Tankobon').lanStop() : DESK ? TkbDesktop.lanStop() : null; } catch (e) { } },
  async fetch(bases, token, rels, onProg) {
    if (DESK) return TkbDesktop.lanFetch(bases, token, rels, 6, onProg);
    const T = Nat('Tankobon'); let sub = null;
    try { sub = await T.addListener('lanProgress', e => onProg && onProg(e.done, e.total)); } catch (e) { }
    try { return await T.lanFetch({ bases, token, rels, parallel: 6 }); }
    finally { try { sub && sub.remove(); } catch (e) { } }
  },
};

