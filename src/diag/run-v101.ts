// Node: npx esbuild src/diag/run-v101.ts --bundle --platform=node --format=esm --packages=external --loader:.css=empty --outfile=.t.mjs && node .t.mjs
import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';
import { runV101 } from './v101-tests';
const dom = new JSDOM('<!doctype html><html><body></body></html>');
(globalThis as any).DOMParser = dom.window.DOMParser;
const res = await runV101((r) => console.log(`${r.ok ? ' OK ' : 'FAIL'}  ${r.name}  ${r.msg}`));
const bad = res.filter((r) => !r.ok); console.log(`\n${res.length - bad.length}/${res.length} passaram`); process.exit(bad.length ? 1 : 0);
