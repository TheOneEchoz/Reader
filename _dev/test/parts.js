// The app's parts stay apart: the reader uses nothing of a part by name, and a part nothing of another one, unless it says that it needs it
// (_dev/parts.json). They meet at the places in Parts. This reads the code itself (with the parser that Node brings), no browser needed.
const cp = require('child_process'), fs = require('fs'), path = require('path');
if (!process.execArgv.includes('--expose-internals')) process.exit(cp.spawnSync(process.execPath, ['--expose-internals', '--no-warnings', __filename], { stdio: 'inherit', env: process.env }).status);
const acorn = require('internal/deps/acorn/acorn/dist/acorn'), dev = process.env.DEVDIR || path.join(__dirname, '..'), src = path.join(dev, 'src');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); };
const parts = JSON.parse(fs.readFileSync(path.join(dev, 'parts.json'), 'utf8')), partOf = f => Object.keys(parts).find(p => parts[p].files.includes(f.slice(0, 3))) || 'reader';
const files = fs.readdirSync(src).filter(f => /\.js$/.test(f)).sort(), names = o => { const out = []; const pat = n => { if (!n) return; if (n.type === 'Identifier') out.push(n.name); else if (n.type === 'ObjectPattern') n.properties.forEach(p => pat(p.value || p.argument)); else if (n.type === 'ArrayPattern') n.elements.forEach(pat); else if (n.type === 'AssignmentPattern') pat(n.left); else if (n.type === 'RestElement') pat(n.argument); }; pat(o); return out; };
const FN = /Function/, kids = n => Object.entries(n).filter(([k]) => k !== 'type').flatMap(([, v]) => Array.isArray(v) ? v : [v]).filter(v => v && typeof v.type === 'string');
/* the names a function (or a file) makes for itself, not looking into the functions inside it */
const declared = body => { const out = new Set(); (function w(n) { if (n.type === 'VariableDeclarator') names(n.id).forEach(x => out.add(x)); if (n.type === 'CatchClause') names(n.param).forEach(x => out.add(x)); if (/^(Function|Class)Declaration$/.test(n.type)) { out.add(n.id.name); if (FN.test(n.type)) return; } if (FN.test(n.type)) return; kids(n).forEach(w); })(body); return out; };
const def = new Map(), trees = files.map(f => [f, acorn.parse(fs.readFileSync(path.join(src, f), 'utf8'), { ecmaVersion: 'latest', locations: true, allowAwaitOutsideFunction: true })]);
for (const [f, t] of trees) for (const s of t.body) { if (s.type === 'VariableDeclaration') s.declarations.forEach(d => names(d.id).forEach(x => def.set(x, f))); else if (/Declaration$/.test(s.type) && s.id) def.set(s.id.name, f); }
const bad = [], used = new Map();
for (const [f, t] of trees) {
  const me = partOf(f), may = new Set([me, 'reader', ...((parts[me] || {}).needs || [])]);
  (function w(n, scopes, parent, key) {
    if (n.type === 'Identifier') {
      if (parent && ((parent.type === 'MemberExpression' && key === 'property' && !parent.computed) || (/^(Property|MethodDefinition|PropertyDefinition)$/.test(parent.type) && key === 'key' && !parent.computed && !parent.shorthand) || /^(LabeledStatement|BreakStatement|ContinueStatement)$/.test(parent.type))) return;
      if (scopes.some(s => s.has(n.name))) return; const d = def.get(n.name); if (d && !may.has(partOf(d))) bad.push(`${f}:${n.loc.start.line} [${me}] uses ${n.name} of ${partOf(d)}`); return;
    }
    if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.name === 'Parts' && /^(ask|all|tell|offers)$/.test(n.callee.property.name)) used.set(n.arguments[n.callee.property.name === 'tell' ? 1 : 0].value, `${f}:${n.loc.start.line}`);
    let sc = scopes; if (FN.test(n.type)) { const s = declared(n.body); n.params.forEach(p => names(p).forEach(x => s.add(x))); if (n.id) s.add(n.id.name); sc = [...scopes, s]; }
    for (const [k, v] of Object.entries(n)) if (k !== 'type') for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c.type === 'string') w(c, sc, n, k);
  })(t, [], null, '');
}
ok('no part reaches into another, nor the reader into a part', !bad.length, bad.length + (bad.length ? '\n   ' + bad.slice(0, 60).join('\n   ') : ''));
const offered = new Set(); for (const [, t] of trees) for (const s of t.body) { const e = s.type === 'ExpressionStatement' && s.expression; if (e && e.type === 'CallExpression' && e.callee.type === 'MemberExpression' && e.callee.object.name === 'Parts' && e.callee.property.name === 'add') e.arguments[1].properties.forEach(p => offered.add(p.key.name)); }
const none = [...used].filter(([p]) => !offered.has(p)), idle = [...offered].filter(p => !used.has(p)); ok('every place that is asked is offered by some part, and the other way round', !none.length && !idle.length && used.size > 10, `${used.size} places${none.length ? '; nobody offers ' + none.join(', ') : ''}${idle.length ? '; nobody asks ' + idle.join(', ') : ''}`);
const gone = Object.entries(parts).flatMap(([p, x]) => x.files.filter(n => !files.some(f => f.startsWith(n))).map(n => p + ' ' + n)); ok('parts.json names files that exist', !gone.length, gone.join(', '));
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
