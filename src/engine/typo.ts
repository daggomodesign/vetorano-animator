// Erro de digitação simulado: escreve, engana-se, apaga só até à parte certa e corrige. Acaba sempre no texto certo.
const PAUSE = 4;
/** Sem versão errada dada: troca duas letras (ou repete uma) na palavra mais comprida. */
export function autoTypo(text: string): string {
  const w = (text.match(/\S+/g) ?? []).sort((a, b) => [...b].length - [...a].length)[0]; if (!w) return text;
  const c = [...w]; let i = Math.floor(c.length / 2); while (i < c.length - 1 && c[i] === c[i + 1]) i++;
  if (i < c.length - 1) [c[i], c[i + 1]] = [c[i + 1], c[i]]; else c.push(c[c.length - 1]);
  return text.replace(w, () => c.join(''));
}
/** Cache limitada: «Errar e corrigir» recalculava todos os estados a cada quadro e a cada troca de quadro. */
const stepsMemo = new Map<string, string[]>();
/** Todos os estados do texto, um por tecla. */
export function typoSteps(right: string, wrong?: string): string[] {
  const ck = right + '\u0000' + (wrong ?? '');
  const hit = stepsMemo.get(ck); if (hit) return hit;
  const res = computeTypoSteps(right, wrong);
  if (stepsMemo.size >= 256) stepsMemo.delete(stepsMemo.keys().next().value!);
  stepsMemo.set(ck, res); return res;
}
function computeTypoSteps(right: string, wrong?: string): string[] {
  const bad = wrong && wrong !== right ? wrong : autoTypo(right);
  let a: string[] = right.match(/\s+|\S+/g) ?? [], b: string[] = bad.match(/\s+|\S+/g) ?? [];
  if (a.length !== b.length) { a = [right]; b = [bad]; }
  const out = ['']; let done: string[] = [];
  const push = (c: string[]) => out.push(c.join(''));
  a.forEach((word, n) => {
    const r = [...word], w = [...b[n]]; let p = 0; while (p < r.length && p < w.length && r[p] === w[p]) p++;
    let s = 0; while (s < r.length - p && s < w.length - p && r[r.length - 1 - s] === w[w.length - 1 - s]) s++;
    const cur = [...done];
    if (word !== b[n]) {
      const until = a.length > 1 ? w.length : w.length - s;
      for (let i = 0; i < until; i++) { cur.push(w[i]); push(cur); }
      for (let i = 0; i < PAUSE; i++) push(cur);
      while (cur.length > done.length + p) { cur.pop(); push(cur); }
    }
    for (let i = cur.length - done.length; i < r.length; i++) { cur.push(r[i]); push(cur); }
    done = cur;
  });
  return out;
}
