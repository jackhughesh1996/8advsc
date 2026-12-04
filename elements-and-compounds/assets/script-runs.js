export function parseScriptRuns(markup, { stack = false, superscriptsOnly = false } = {}) {
  const pattern = superscriptsOnly ? /<(sup)>([^<]*)<\/sup>/g : /<(sup|sub)>([^<]*)<\/\1>/g;
  const runs = [];
  let end = 0;
  for (const match of markup.matchAll(pattern)) {
    if (match.index > end) runs.push({ type: 'text', text: markup.slice(end, match.index) });
    const previous = runs.at(-1);
    if (stack && match[1] === 'sub' && previous?.type === 'sup') {
      runs[runs.length - 1] = { type: 'stack', sup: previous.text, sub: match[2] };
    } else {
      runs.push({ type: match[1], text: match[2] });
    }
    end = match.index + match[0].length;
  }
  if (end < markup.length) runs.push({ type: 'text', text: markup.slice(end) });
  return runs;
}
