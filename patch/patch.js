#!/usr/bin/env node
// solidtime-de: replaces English UI strings in solidtime's built frontend with German ones.
// Only string literals that (a) originate from solidtime's own source (resources/js, via source maps),
// (b) sit in a "display" position (not a comparison, object key, switch case, import, ...) and
// (c) match an entry of de.json exactly (ignoring surrounding whitespace) are replaced.
//
//   node patch.js extract <assetsDir> <out.json>   -> list candidate strings (for maintaining de.json)
//   node patch.js apply   <assetsDir> <de.json>    -> patch files in place, print report
const fs = require('fs'), path = require('path');
const acorn = require('acorn'), walk = require('acorn-walk');
const { SourceMapConsumer } = require('source-map');

const [mode, dir, file] = process.argv.slice(2);
if (!['extract', 'apply'].includes(mode) || !dir || !file) {
  console.error('usage: patch.js extract|apply <assetsDir> <json>'); process.exit(2);
}

function unsafe(node, ancestors) {
  const p = ancestors[ancestors.length - 2];
  if (!p) return 'top';
  if (p.type === 'BinaryExpression' && /^[!=]==?$/.test(p.operator)) return 'compare';
  if (p.type === 'SwitchCase' && p.test === node) return 'case';
  if ((p.type === 'Property' || p.type === 'MethodDefinition' || p.type === 'PropertyDefinition') && p.key === node) return 'key';
  if (p.type === 'MemberExpression' && p.property === node) return 'member';
  if (/^(Import|Export)/.test(p.type) || p.type === 'ImportExpression') return 'module';
  if (p.type === 'CallExpression' && p.callee) {
    const c = p.callee;
    const name = c.type === 'Identifier' ? c.name : (c.type === 'MemberExpression' && c.property ? (c.property.name || c.property.value) : '');
    if (/^(route|includes|indexOf|startsWith|endsWith|getItem|setItem|removeItem|querySelector|getElementById|addEventListener|emit|\$emit|has|get|set)$/.test(name)) return 'call:' + name;
  }
  return null;
}

function isUiText(t) {
  if (t.length > 600 || t.length < 2) return false;
  if (!/[A-Za-z]{2}/.test(t) || !/[A-Z ]/.test(t)) return false;
  if (/[{}<>;]|=>|\bfunction\b|^https?:|^\/|^\.\//.test(t)) return false;
  const toks = t.split(/\s+/);
  if (toks.every(x => /^[a-z0-9\-:\[\]\/.!%#()_&>~*@=]+$/.test(x))) return false; // css classes, identifiers
  if (toks.length === 1 && /^[A-Za-z0-9_.\-]+$/.test(t) && !/^[A-Z][a-z]+$/.test(t)) return false;
  if (/^[hHmsSaAdDMYyZ:\/. \-,]+$/.test(t)) return false; // date formats
  if (/^M[\d.\-]/.test(t) || /^(minmax|repeat|calc|var|rgba?|hsla?)\(/.test(t)) return false; // svg paths, css functions
  if (/^(on)?[uU]pdate:/.test(t) || /^[a-z]+:[a-zA-Z]+$/.test(t)) return false; // vue emits
  return true;
}

function quote(orig, text) {
  const q = orig[0];
  if (q === '`') return '`' + text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${') + '`';
  const body = JSON.stringify(text).slice(1, -1);
  if (q === "'") return "'" + body.replace(/\\"/g, '"').replace(/'/g, "\\'") + "'";
  return '"' + body + '"';
}

(async () => {
  const dict = mode === 'apply' ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  const found = {}; let replaced = 0; const used = new Set(); const skipped = {};
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    const fp = path.join(dir, f), mapFile = fp + '.map';
    if (!fs.existsSync(mapFile)) continue;
    const code = fs.readFileSync(fp, 'utf8');
    let ast;
    try { ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true }); }
    catch (e) { console.error('parse failed:', f, e.message); continue; }
    const smc = await new SourceMapConsumer(JSON.parse(fs.readFileSync(mapFile, 'utf8')));
    const edits = [];
    walk.fullAncestor(ast, (node, _s, ancestors) => {
      let val, isTpl = false;
      if (node.type === 'Literal' && typeof node.value === 'string') val = node.value;
      else if (node.type === 'TemplateElement') { val = node.value.cooked ?? node.value.raw; isTpl = true; }
      else return;
      const t = val.trim();
      if (!isUiText(t)) return;
      if (dict && !(t in dict)) return;
      const pos = smc.originalPositionFor({ line: node.loc.start.line, column: node.loc.start.column });
      if (!pos.source || !/resources\/js\//.test(pos.source) || /node_modules/.test(pos.source)) return;
      const why = isTpl ? null : unsafe(node, ancestors);
      if (mode === 'extract') {
        const e = found[t] || (found[t] = { src: new Set(), unsafe: new Set(), tpl: false });
        e.src.add(pos.source.replace(/^.*resources\/js\//, '')); if (why) e.unsafe.add(why); if (isTpl) e.tpl = true;
        return;
      }
      if (why) { (skipped[t] = skipped[t] || new Set()).add(why); return; }
      const de = dict[t];
      if (!de || de === t) return;
      const lead = val.match(/^\s*/)[0], trail = val.match(/\s*$/)[0];
      const newVal = lead + de + trail;
      if (isTpl) {
        const raw = newVal.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
        edits.push([node.start, node.end, raw]);
      } else {
        edits.push([node.start, node.end, quote(code.slice(node.start, node.end), newVal)]);
      }
      used.add(t);
    });
    smc.destroy();
    if (edits.length) {
      edits.sort((a, b) => b[0] - a[0]);
      let out = code;
      for (const [s, e, r] of edits) out = out.slice(0, s) + r + out.slice(e);
      fs.writeFileSync(fp, out);
      replaced += edits.length;
    }
  }
  if (mode === 'extract') {
    const arr = Object.entries(found).map(([t, e]) => ({ t, src: [...e.src].slice(0, 2), unsafe: [...e.unsafe], tpl: e.tpl }))
      .sort((a, b) => a.src[0].localeCompare(b.src[0]) || a.t.localeCompare(b.t));
    fs.writeFileSync(file, JSON.stringify(arr, null, 1));
    console.log('candidates:', arr.length);
  } else {
    const missing = Object.keys(dict).filter(k => !used.has(k) && !k.startsWith('_'));
    console.log(`replaced ${replaced} literals, ${used.size}/${Object.keys(dict).length} dictionary entries used`);
    const sk = Object.entries(skipped).filter(([t]) => !used.has(t));
    if (sk.length) console.log('kept English (unsafe position only):', sk.map(([t, w]) => `${t} [${[...w]}]`).join(' | '));
    if (missing.length) console.log('unused entries (gone upstream?):', missing.length);
  }
})();
