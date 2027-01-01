// A made-up Flash game of scenes (ActionScript 1) for the guide's test. Working takes time and gives 20 coins, the key costs 30, the door needs the key and 50 coins,
// and behind it a button that is only there for half a second leads to the end. One scene has no way to it.
const u16 = n => Buffer.from([n & 255, n >> 8 & 255]), u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; }, cat = (...a) => Buffer.concat(a.flat(Infinity).map(x => typeof x === 'number' ? Buffer.from([x]) : x)), z = s => cat(Buffer.from(s), 0), tag = (id, ...b) => { b = cat(...b); return cat(u16(id << 6 | 63), u32(b.length), b); };
const P = (...v) => { const d = cat(...v.map(x => typeof x === 'number' ? cat(7, u32(x)) : typeof x === 'boolean' ? cat(5, +x) : cat(0, z(x)))); return cat(0x96, u16(d.length), d); }, V = n => cat(P(n), 0x1c), SET = (n, v) => cat(P(n), v, 0x1d), ADD = (n, k) => SET(n, cat(V(n), P(k), 0x47)), GO = (l, play) => cat(0x8c, u16(l.length + 1), z(l), play ? 0x06 : []), STOP = 0x07;
const IF = (c, yes, no = Buffer.alloc(0)) => { yes = cat(yes); no = cat(no); const y = no.length ? cat(yes, 0x99, u16(2), u16(no.length)) : yes; return cat(c, 0x12, 0x9d, u16(2), u16(y.length), y, no); }, ATLEAST = (n, k) => cat(V(n), P(k), 0x48, 0x12), IS = (n, k) => cat(V(n), P(k), 0x49);
const bits = l => { let s = l.map(([v, n]) => (v < 0 ? v + 2 ** n : v).toString(2).padStart(n, '0')).join(''); while (s.length % 8) s += '0'; return Buffer.from(s.match(/.{8}/g).map(x => parseInt(x, 2))); }, rect = (w, h) => bits([[16, 5], [0, 16], [w * 20, 16], [0, 16], [h * 20, 16]]), at = (x, y) => bits([[0, 1], [0, 1], [16, 5], [x * 20, 16], [y * 20, 16]]);
const shape = (id, w, h, c) => { const e = (dx, dy) => [[3, 2], [14, 4], [1, 1], [dx * 20, 16], [dy * 20, 16]]; return tag(2, u16(id), rect(w, h), 1, 0, Buffer.from(c), 0, 0x10, bits([[0, 1], [0b00010, 5], [1, 1], ...e(w, 0), ...e(0, h), ...e(-w, 0), ...e(0, -h), [0, 6]])); };
const button = (id, sh, code, on = 8) => tag(34, u16(id), 0, u16(9 + at(0, 0).length), 15, u16(sh), u16(1), at(0, 0), 0, 0, u16(0), u16(on), code, 0);
const put = (id, d, x, y, name) => tag(26, 2 | 4 | (name ? 32 : 0), u16(d), u16(id), at(x, y), name ? z(name) : []), del = d => tag(28, u16(d)), code = (...c) => tag(12, ...c, 0), label = l => tag(43, z(l)), show = () => tag(1), sprite = (id, n, ...t) => tag(39, u16(id), u16(n), ...t, tag(0));
exports.scenes = (ver = 6) => {
  const B = (id, c, on) => button(id, 1, cat(c), on), all = [shape(1, 90, 50, [230, 190, 60]), shape(2, 550, 400, [30, 40, 60]),
    B(10, [GO('street')]), B(11, [GO('work', true)]), B(12, [GO('shop')]), B(13, [IF(cat(ATLEAST('coins', 50), IS('key', true), 0x10), GO('hall'), GO('poor'))]), B(14, [IF(ATLEAST('coins', 30), [ADD('coins', -30), SET('key', P(true))])]), B(15, [P('_root'), 0x20, GO('end'), 0x8b, u16(1), 0]),
    sprite(20, 40, ...Array.from({ length: 40 }, (_, i) => [i === 20 ? put(15, 1, 0, 0) : i === 32 ? del(1) : [], show()]))];
  const clear = [1, 2, 3].map(del);
  return pack(ver, [...all, tag(9, Buffer.from([30, 40, 60])),
    label('start'), code(SET('coins', P(0)), SET('key', P(false)), STOP), put(10, 1, 50, 50), show(),
    label('street'), code(STOP), clear[0], put(11, 1, 50, 50), put(12, 2, 200, 50), put(13, 3, 350, 50), show(),
    label('work'), clear, ...Array.from({ length: 30 }, show), code(ADD('coins', 20), GO('street')), show(),
    label('shop'), code(STOP), put(14, 1, 50, 200), put(10, 2, 300, 200), show(),
    label('poor'), code(STOP), del(1), del(2), put(10, 1, 200, 300), show(),
    label('hall'), code(STOP), del(1), put(20, 1, 400, 300, 'slow'), show(),
    label('end'), code(STOP), del(1), show(), label('never'), code(STOP), show(), tag(0)], 8 + 31);
};
function pack(ver, tags, n) { const body = cat(rect(550, 400), u16(30 << 8), u16(n), ...tags); return cat(Buffer.from('FWS'), ver, u32(body.length + 8), body); }
// A large one: n scenes in chains, each with its own buttons and a dialogue inside a clip; 300 values, days and money; ActionScript 2 as its compiler writes it (functions, _root.x, gotoAndStop as a method).
exports.large = (n = 400) => {
  const mem = (...k) => cat(V('_root'), ...k.map(x => cat(P(x), 0x4e))), setm = (k, v) => cat(V('_root'), P(k), v, 0x4f), goto_ = l => cat(P(l, 1), V('_root'), P('gotoAndStop'), 0x52, 0x17), call = f => cat(P(0), V('_root'), P(f), 0x52, 0x17), fn = (name, body) => cat(0x9b, u16(1 + 2 + 2), 0, u16(0), u16(body.length), body);
  const B = (id, c) => button(id, 1, cat(c)), defs = [], frames = [], any = k => k % n, one = k => `s${k}`; let id = 100;
  defs.push(shape(1, 90, 50, [230, 190, 60]), sprite(2, 60, ...Array.from({ length: 60 }, show)));
  for (let k = 0; k < n; k++) {
    const b = [id++, id++, id++, id++], talk = id++, next = id++, gate = k % 7 === 6, flag = 'f' + k % 250;
    defs.push(B(b[0], [gate ? IF(cat(mem('money'), P(k % 5 * 10 + 10), 0x48, 0x12), [setm('money', cat(mem('money'), P(k % 5 * 10 + 10), 0x0b)), goto_(one(any(k + 1)))]) : goto_(one(any(k + 1)))]), B(b[1], [setm(flag, P(true)), goto_(one(any(k * 3 + 1)))]), B(b[2], [k % 4 ? goto_(one(any(k >> 1))) : call('earn')]), B(next, [V('this'), P('play'), 0x4d, 0x17, 0x17, P(0), V('this'), P('nextFrame'), 0x52, 0x17]));
    defs.push(sprite(talk, 3, tag(12, STOP, 0), put(next, 1, 0, 0), show(), tag(12, STOP, 0), show(), tag(12, STOP, IF(cat(mem('f' + (k * 5 + 3) % 250), P(true), 0x49), goto_(one(any(k + 9)))), 0), del(1), show()));
    frames.push(label(one(k)), k ? [] : code(...Array.from({ length: 300 }, (_, i) => setm(i < 250 ? 'f' + i : 'w' + i, P(i < 250 ? false : i))), setm('money', P(0)), setm('day', P(0)), fn('earn', cat(setm('money', cat(mem('money'), P(10), 0x47)), setm('day', cat(mem('day'), P(1), 0x47))))), code(STOP), [1, 2, 3, 4, 5].map(del), put(b[0], 1, 20, 20), put(b[1], 2, 130, 20), put(b[2], 3, 240, 20), put(talk, 4, 20, 200, 'talk'), put(2, 5, 300, 300, 'anim'), show(), show(), show());
  }
  return pack(8, [tag(69, u32(0)), ...defs, tag(9, Buffer.from([30, 40, 60])), ...frames, tag(0)], n * 3);
};
// A game of awkward places: two buttons with the same name, a scene where a click anywhere leads on, two triangles that share one rectangle, a ring with nothing in its middle, a button that is switched off at first, and a film of eight seconds that can be clicked away. Something always moves.
const poly = (id, w, h, c, ...loops) => tag(2, u16(id), rect(w, h), 1, 0, Buffer.from(c), 0, 0x10, bits([...loops.flatMap(l => { const o = []; let [x, y] = l[0]; o.push([0, 1], [0b00011, 5], [16, 5], [x * 20, 16], [y * 20, 16], [1, 1]); for (const [X, Y] of [...l.slice(1), l[0]]) { o.push([3, 2], [14, 4], [1, 1], [(X - x) * 20, 16], [(Y - y) * 20, 16]); x = X; y = Y; } return o; }), [0, 6]]));
exports.awkward = (ver = 8) => {
  const B = (id, sh, c, on) => button(id, sh, cat(c), on), ev = (f, ...c) => { c = cat(...c, 0); return cat(u16(0), u32(f), u32(f), u32(c.length), c, u32(0)); }, putEv = (id, d, x, y, e) => tag(26, 2 | 4 | 128, u16(d), u16(id), at(x, y), e), root = l => cat(P('_root'), 0x20, GO(l), 0x8b, u16(1), 0);
  return pack(ver, [tag(69, u32(0)), shape(1, 90, 50, [230, 190, 60]), poly(3, 200, 200, [90, 200, 120], [[0, 0], [200, 0], [0, 200]]), poly(4, 200, 200, [200, 90, 90], [[200, 0], [200, 200], [0, 200]]), poly(5, 200, 200, [120, 140, 230], [[0, 0], [200, 0], [200, 200], [0, 200]], [[30, 30], [30, 170], [170, 170], [170, 30]]),
    sprite(2, 60, ...Array.from({ length: 60 }, (_, i) => [i ? [] : put(1, 1, 0, 0), i === 30 ? del(1) : [], show()])), sprite(6, 1, show()),
    B(10, 1, [GO('film', true)]), B(17, 1, [GO('two')]), B(11, 1, [GO('one')]), B(12, 3, [GO('four')]), B(13, 4, [GO('one')]), B(14, 5, [GO('five')]), B(15, 1, [GO('end')]), B(16, 1, [SET('n', P(0))]), tag(9, Buffer.from([30, 40, 60])),
    label('one'), code(STOP), put(2, 50, 440, 320), put(11, 1, 50, 50, 'b'), put(10, 2, 250, 50, 'b'), show(),
    label('film'), del(1), del(2), put(17, 1, 400, 50), ...Array.from({ length: 240 }, show), code(GO('two')), show(),
    label('two'), code(STOP), del(1), putEv(6, 3, 0, 0, ev(0x10, root('three'))), show(),
    label('three'), code(STOP), del(3), put(12, 1, 150, 100), put(13, 2, 150, 100), show(),
    label('four'), code(STOP), del(1), del(2), put(14, 1, 150, 100), show(),
    label('five'), code(SET('n', P(1)), SM_('late', 'enabled', P(false)), STOP), del(1), put(15, 1, 50, 50, 'late'), put(16, 2, 250, 50), show(),
    label('end'), code(STOP), del(1), del(2), show(), tag(0)], 6 + 241);
};
const SM_ = (o, k, v) => cat(V(o), P(k), v, 0x4f);
// A game where scenes cannot be reached, each for its own reason: the gem has to be taken before going down the lane, from which nothing leads back; nothing changes "power"; "score" never gets to 100; "code" has to be typed; and nothing leads to "lost". endless: a value that goes down for ever, so that a search never comes to its end.
exports.reasons = (endless, ver = 8) => {
  const B = (id, ...c) => button(id, 1, cat(...c)), box = tag(37, u16(30), rect(90, 30), 0x04, 0, Buffer.from([255, 255, 255, 255]), z('code')), clear = [1, 2, 3, 4, 5, 6].map(del);
  return pack(ver, [tag(69, u32(0)), shape(1, 90, 50, [230, 190, 60]), box, B(10, SET('gem', P(true))), B(11, GO('lane')), B(12, IF(IS('gem', true), GO('vault'))), B(13, IF(IS('power', 9), GO('attic'))), B(14, IF(ATLEAST('score', 100), GO('roof'))), B(15, IF(IS('code', 'owl'), GO('cell'))), B(16, ADD('score', -1)), tag(9, Buffer.from([30, 40, 60])),
    label('one'), code(SET('gem', P(false)), SET('score', P(5)), STOP), put(10, 1, 50, 50), put(11, 2, 200, 50), show(),
    label('lane'), code(STOP), clear, put(12, 1, 50, 50), put(13, 2, 200, 50), put(14, 3, 350, 50), put(15, 4, 50, 200), put(30, 5, 200, 200), endless ? put(16, 6, 350, 200) : [], show(),
    ...['vault', 'attic', 'roof', 'cell', 'lost'].flatMap(l => [label(l), code(STOP), clear, show()]), tag(0)], 7);
};
// A village of n people. Each has a scene with three lines to click through, and is counted once. The feast is for those who talked to at least `need` of them (how 'count': a number that is compared; 'flags': each of them is asked about by name),
// and after it a cave opens that also wants the lamp, which costs money that is earned day by day. Things that do not matter can be switched on and off everywhere: a search that tries every mix of everything never ends.
exports.village = ({ n = 8, need = 5, how = 'count', toys = 6 } = {}) => {
  const B = (id, ...c) => button(id, 1, cat(...c)), clear = Array.from({ length: n + toys + 6 }, (_, i) => del(i + 1)), me = k => 'met' + k, folk = Array.from({ length: n }, (_, k) => k), T = 100, all = folk.slice(0, need).map(k => IS(me(k), true)).reduce((a, b) => cat(a, b, 0x10));
  const toy = y => Array.from({ length: toys }, (_, k) => put(T + k, n + 7 + k, 20 + k * 90, y));
  return pack(8, [tag(69, u32(0)), shape(1, 60, 40, [230, 190, 60]), ...folk.map(k => B(10 + k, GO('who' + k))), ...folk.map(k => B(40 + k, GO('bye' + k))), B(70, GO('square')), B(71, IF(how === 'count' ? ATLEAST('met', need) : all, GO('feast'))), B(72, GO('work', true)), B(73, IF(ATLEAST('money', 40), [ADD('money', -40), SET('lamp', P(true))])), B(74, IF(cat(IS('lamp', true), IS('feasted', true), 0x10), GO('cave'))), B(75, 0x04),
    ...Array.from({ length: toys }, (_, k) => B(T + k, SET('toy' + k, cat(V('toy' + k), 0x12)), IF(IS('toy' + k, true), SET('hat', P(k)), SET('hat', P(-1))))), tag(9, Buffer.from([30, 40, 60])),
    label('start'), code(SET('met', P(0)), SET('money', P(0)), SET('lamp', P(false)), SET('feasted', P(false)), ...folk.map(k => SET(me(k), P(false))), ...Array.from({ length: toys }, (_, k) => SET('toy' + k, P(false))), STOP), put(70, 1, 50, 50), show(),
    label('square'), code(STOP), clear, ...folk.map(k => put(10 + k, k + 1, 20 + k % 8 * 65, 20 + (k >> 3) * 50)), put(71, n + 1, 20, 150), put(72, n + 2, 120, 150), put(73, n + 3, 220, 150), put(74, n + 4, 320, 150), toy(250), show(),
    ...folk.flatMap(k => [label('who' + k), code(STOP), clear, put(75, 1, 50, 300), toy(200), show(), code(STOP), show(), code(STOP), del(1), put(40 + k, 1, 50, 300), show(), label('bye' + k), code(IF(IS(me(k), false), [SET(me(k), P(true)), ADD('met', 1)]), GO('square')), show()]),
    label('work'), clear, ...Array.from({ length: 20 }, show), code(ADD('money', 10), GO('square')), show(),
    label('feast'), code(SET('feasted', P(true)), STOP), clear, put(70, 1, 50, 300), show(), label('cave'), code(STOP), clear, show(), tag(0)], 2 + n * 4 + 21 + 2);
};
// Money that has to be played for. A few coins lie on the ground, once. Work is only given by the boss, and is a minigame; the gate costs more than the coins. kind: 'keys' (hold a key, the time runs out), 'touch' (two things have to touch, which leads to the scene "won"), 'luck' (a die), 'later' (the points are looked at in the scene after the game).
exports.arcade = (kind = 'keys') => {
  const B = (id, ...c) => button(id, 1, cat(...c)), ev = (f, ...c) => { c = cat(...c, 0); return cat(u16(0), u32(f), u32(f), u32(c.length), c, u32(0)); }, putEv = (id, d, x, y, e) => tag(26, 2 | 4 | 128, u16(d), u16(id), at(x, y), e), R = n => cat(P('_root'), 0x1c, P(n), 0x4e), RS = (n, v) => cat(P('_root'), 0x1c, P(n), v, 0x4f), RADD = (n, k) => RS(n, cat(R(n), P(k), 0x47)), RGO = l => cat(P('_root'), 0x20, GO(l), 0x8b, u16(1), 0), down = cat(P(32, 1), 0x8f ? V('Key') : [], P('isDown'), 0x52), touch = cat(P('_root.goalpost', 1), V('this'), P('hitTest'), 0x52), least = (n, k) => cat(R(n), P(k), 0x48, 0x12), clear = [1, 2, 3, 4, 5, 11, 12].map(del);
  const play = kind === 'touch' ? IF(touch, [RGO('won')]) : kind === 'luck' ? [IF(cat(P(6), 0x30, P(5), 0x49), [RADD('money', 30), RGO('town')])] : [IF(down, [RADD('points', 1)]), RADD('time', -1), kind === 'later' ? IF(cat(R('time'), P(1), 0x48), [RGO('result')]) : [IF(least('points', 50), [RADD('money', 30), RGO('town')]), IF(cat(R('time'), P(1), 0x48), [RGO('town')])]];
  return pack(8, [tag(69, u32(0)), shape(1, 60, 40, [230, 190, 60]), sprite(2, 1, show()), B(10, GO('ground')), B(11, GO('boss')), B(12, IF(IS('job', true), GO('work'), GO('boss'))), B(13, IF(ATLEAST('money', 60), GO('gate'))), B(14, GO('town')), B(15, IF(IS('found', false), [SET('found', P(true)), ADD('money', 10)]), GO('town')), B(16, SET('job', P(true)), GO('town')), tag(9, Buffer.from([30, 40, 60])),
    label('start'), code(SET('money', P(0)), SET('job', P(false)), SET('found', P(false)), SET('points', P(0)), SET('time', P(0)), STOP), put(14, 1, 50, 50), show(),
    label('town'), code(STOP), clear, put(10, 1, 20, 20), put(11, 2, 120, 20), put(12, 3, 220, 20), put(13, 4, 320, 20), show(), label('ground'), code(STOP), clear, put(15, 1, 20, 100), show(), label('boss'), code(STOP), clear, put(16, 1, 20, 100), show(),
    label('work'), code(SET('points', P(0)), SET('time', P(150)), STOP), clear, putEv(2, 11, 50, 50, ev(2, ...[play].flat())), put(2, 12, 300, 50, 'goalpost'), show(),
    label('result'), code(IF(ATLEAST('points', 40), ADD('money', 30)), STOP), clear, put(14, 1, 50, 50), show(), label('won'), code(ADD('money', 30), STOP), clear, put(14, 1, 50, 50), show(), label('gate'), code(STOP), clear, show(), tag(0)], 8);
};
// What was done is kept in a list and an object, not in values of their own: three rooms to look into, and a way out that counts the list; the cellar asks for what is in the object.
exports.lists = () => {
  const B = (id, ...c) => button(id, 1, cat(...c)), clear = [1, 2, 3, 4, 5].map(del), push = s => cat(P(s, 1), V('been'), P('push'), 0x52, 0x17), len = cat(V('been'), P('length'), 0x4e), bag = (k, v) => cat(V('bag'), P(k), v, 0x4f), has = k => cat(V('bag'), P(k), 0x4e);
  return pack(8, [tag(69, u32(0)), shape(1, 60, 40, [230, 190, 60]), ...[0, 1, 2].map(k => B(10 + k, GO('room' + k))), ...[0, 1, 2].map(k => B(20 + k, push('r' + k), bag('key' + k, P(true)), GO('hall'))), B(30, IF(cat(len, P(3), 0x48, 0x12), GO('out'))), B(31, IF(cat(has('key0'), P(true), 0x49, has('key2'), P(true), 0x49, 0x10), GO('cellar'))), B(32, GO('hall')), tag(9, Buffer.from([30, 40, 60])),
    label('start'), code(SET('been', cat(P(0), 0x42)), SET('bag', cat(P(0), 0x43)), STOP), put(32, 1, 50, 50), show(), label('hall'), code(STOP), clear, put(10, 1, 20, 20), put(11, 2, 120, 20), put(12, 3, 220, 20), put(30, 4, 320, 20), put(31, 5, 420, 20), show(),
    ...[0, 1, 2].flatMap(k => [label('room' + k), code(STOP), clear, put(20 + k, 1, 50, 200), show()]), label('out'), code(STOP), clear, show(), label('cellar'), code(STOP), clear, show(), tag(0)], 7);
};
// What a guide could read wrongly. In the forge the heat creeps up in small parts, and a button is only to be seen at 100; the gate opens for 3, 4 or 5 people met (one "or" after the other), but not for more;
// the trap is a minigame that takes one of three lives each time it goes wrong, and the code for that leads on when none is left.
exports.chat = () => { // a talk that goes on through four scenes, each with its own button, all more or less in the same place; the last one is somewhere else
  const B = (id, l) => button(id, 1, GO(l)), at = [[50, 50], [70, 58], [40, 62], [66, 44], [400, 300]]; return pack(8, [shape(1, 60, 40, [230, 190, 60]), ...at.map((_, i) => B(10 + i, i < 4 ? 'talk' + (i + 1) : 'fin')), tag(9, Buffer.from([30, 40, 60])), ...at.flatMap(([x, y], i) => [label('talk' + i), code(STOP), i ? del(1) : [], put(10 + i, 1, x, y), show()]), label('fin'), code(STOP), del(1), show(), tag(0)], 6); };
// Things that go on by themselves: a clock that counts all the time and that the game asks about, and a gate that opens for a moment every three seconds. Behind the first gate is a second one, open for a shorter time, after a walk of two seconds
exports.timed = () => {
  const B = (id, ...c) => button(id, 1, cat(...c)), root = l => cat(P('_root'), 0x20, GO(l, true), 0x8b, u16(1), 0), door = (id, b, from, to) => sprite(id, 90, ...Array.from({ length: 90 }, (_, i) => [i === from ? put(b, 1, 0, 0) : i === to ? del(1) : [], show()]));
  return pack(8, [tag(69, u32(0)), shape(1, 90, 50, [230, 190, 60]), B(10, GO('gate')), B(11, IF(cat(ATLEAST('_root.clock', 100000), 0x12), root('walk'))), B(12, IF(ATLEAST('_root.clock', 1), root('prize'))), B(13, GO('side')), B(14, GO('start')), sprite(20, 2, tag(12, P('_root.clock', '_root.clock'), 0x1c, P(1), 0x47, 0x1d, 0), show(), show()), door(21, 11, 50, 80), door(22, 12, 30, 48), tag(9, Buffer.from([30, 40, 60])),
    label('start'), code(SET('clock', P(0)), STOP), put(20, 9, 0, 0), put(10, 1, 50, 50), put(13, 2, 200, 50), show(), label('side'), code(STOP), del(1), del(2), put(14, 1, 50, 200), show(),
    label('gate'), code(STOP), del(1), del(2), put(21, 1, 400, 300), show(), label('walk'), del(1), ...Array.from({ length: 60 }, show), label('inner'), code(STOP), put(22, 1, 60, 300), show(), label('prize'), code(STOP), del(1), show(), tag(0)], 65);
};
// Timed things that have nothing to do with the way: a prize that blinks, a clock, and a guard who throws you out of the hall after five seconds
exports.busy = () => {
  const B = (id, ...c) => button(id, 1, cat(...c)), root = l => cat(P('_root'), 0x20, GO(l), 0x8b, u16(1), 0);
  return pack(8, [tag(69, u32(0)), shape(1, 90, 50, [230, 190, 60]), B(10, GO('hall')), B(11, GO('room')), B(12, P('_root.coins', '_root.coins'), 0x1c, P(1), 0x47, 0x1d), B(13, GO('end')), sprite(20, 2, tag(12, P('_root.clock', '_root.clock'), 0x1c, P(1), 0x47, 0x1d, 0), show(), show()),
    sprite(21, 90, ...Array.from({ length: 90 }, (_, i) => [i === 40 ? put(12, 1, 0, 0) : i === 60 ? del(1) : [], show()])), sprite(22, 151, ...Array.from({ length: 150 }, show), tag(12, root('street'), 0), show()), tag(9, Buffer.from([30, 40, 60])),
    label('start'), code(SET('clock', P(0)), SET('coins', P(0)), STOP), put(20, 9, 0, 0), put(10, 1, 50, 50), show(), label('hall'), code(STOP), del(1), put(11, 1, 250, 50), put(21, 2, 50, 300), put(22, 3, 0, 0), show(), label('street'), code(STOP), del(1), del(2), del(3), put(10, 1, 400, 300), show(),
    label('room'), code(STOP), del(1), del(2), del(3), put(13, 1, 50, 180), put(21, 2, 300, 300), show(), label('end'), code(STOP), del(1), del(2), show(), tag(0)], 5);
};
// Things that take their time: a film of eight seconds in which nothing can be done, then a hall where a third button is only there after thirty seconds of looking on; leaving the hall starts that time again. Behind it a second film, in which a button to skip it comes after three seconds
exports.late = () => {
  const B = (id, l) => button(id, 1, cat(P('_root'), 0x20, GO(l, l.startsWith('film')), 0x8b, u16(1), 0)), film = n => Array.from({ length: n }, show);
  return pack(8, [tag(69, u32(0)), shape(1, 90, 50, [230, 190, 60]), B(10, 'film1'), B(11, 'side'), B(12, 'hall'), B(13, 'garden'), B(14, 'film2'), B(15, 'end'), sprite(20, 901, ...film(900), put(14, 1, 0, 0), code(STOP), show()), tag(9, Buffer.from([30, 40, 60])),
    label('start'), code(STOP), put(10, 1, 50, 50), show(), label('film1'), del(1), ...film(240), label('hall'), code(STOP), del(1), del(2), put(11, 1, 50, 50), put(13, 2, 200, 50), put(20, 3, 400, 300), show(),
    label('side'), code(STOP), del(1), del(2), del(3), put(12, 1, 50, 200), show(), label('garden'), code(STOP), del(1), del(2), del(3), put(12, 1, 50, 200), show(), label('film2'), del(1), del(2), del(3), ...film(90), put(15, 1, 300, 100), ...film(200), label('over'), code(STOP), del(1), show(), label('end'), code(STOP), del(1), show(), tag(0)], 7);
};
exports.trials = () => {
  const B = (id, ...c) => button(id, 1, cat(...c)), ev = (f, ...c) => { c = cat(...c, 0); return cat(u16(0), u32(f), u32(f), u32(c.length), c, u32(0)); }, putEv = (id, d, x, y, e) => tag(26, 2 | 4 | 128, u16(d), u16(id), at(x, y), e), R = n => cat(P('_root'), 0x1c, P(n), 0x4e), RS = (n, v) => cat(P('_root'), 0x1c, P(n), v, 0x4f), see = v => cat(R('open'), P('_visible'), P(v), 0x4f), clear = [1, 2, 3, 4, 5, 11].map(del);
  const or = (a, b) => cat(a, 0x4c, 0x9d, u16(2), u16(b.length + 1), 0x17, b), fn = (name, ...body) => { body = cat(...body); return cat(0x9b, u16(z(name).length + 4), z(name), u16(0), u16(body.length), body); }, hit = cat(P('_root.wall', 1), V('this'), P('hitTest'), 0x52), low = cat(R('heat'), P(100), 0x48);
  return pack(8, [tag(69, u32(0)), shape(1, 60, 40, [230, 190, 60]), sprite(2, 1, show()), B(10, GO('forge')), B(11, GO('meet')), B(12, GO('trap')), B(13, IF(or(or(IS('met', 3), IS('met', 4)), IS('met', 5)), GO('gate'), GO('hall'))), B(14, GO('hall')), B(15, ADD('met', 1), GO('hall')), B(16, GO('blade')), tag(9, Buffer.from([30, 40, 60])),
    label('start'), code(SET('heat', P(0)), SET('met', P(0)), SET('lives', P(3)), fn('hurt', IF(cat(V('lives'), P(1), 0x48, 0x12), ADD('lives', -1), GO('prize'))), STOP), put(14, 1, 50, 50), show(),
    label('hall'), code(STOP), clear, put(10, 1, 20, 20), put(11, 2, 120, 20), put(12, 3, 220, 20), put(13, 4, 320, 20), show(), label('meet'), code(STOP), clear, put(15, 1, 20, 100), show(),
    label('forge'), clear, put(16, 1, 200, 200, 'open'), put(14, 2, 20, 20), putEv(2, 11, 50, 50, ev(2, IF(low, [RS('heat', cat(R('heat'), P(1), P(4), 0x0d, 0x47))], see(true)))), code(SET('heat', P(0)), see(false), STOP), show(),
    label('trap'), code(STOP), clear, put(2, 1, 300, 50, 'wall'), put(14, 2, 20, 20), putEv(2, 11, 50, 50, ev(2, IF(hit, [P(0), V('_root'), P('hurt'), 0x52, 0x17]))), show(),
    label('gate'), code(STOP), clear, show(), label('prize'), code(STOP), clear, show(), label('blade'), code(STOP), clear, show(), tag(0)], 8);
};
