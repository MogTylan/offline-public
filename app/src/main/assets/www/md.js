// Petit moteur Markdown : titres, citations, listes imbriquées, cases à cocher,
// tableaux, images, liens et HTML brut (le contenu en contient).
const MD = (() => {
  const LIST = /^(\s*)([*+-]|\d+[.)])\s+(.*)$/;
  const isHr = l => /^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l);
  const isList = l => LIST.test(l) && !isHr(l);
  const isBlockStart = l => /^\s{0,3}(#|>|\|)/.test(l) || isList(l) || isHr(l) || /^\s*</.test(l);

  function inline(s, ctx) {
    const codes = [];
    s = s.replace(/`([^`]+)`/g, (m, c) => {
      codes.push(c.replace(/&/g, '&amp;').replace(/</g, '&lt;'));
      return `\u0000${codes.length - 1}\u0000`;
    });
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
      (m, alt, src) => `<img src="${ctx.img(src)}" alt="${alt.replace(/"/g, '&quot;')}" loading="lazy">`);
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, href) => ctx.link(t, href));
    s = s.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '<strong>$2</strong>');
    s = s.replace(/(^|[^\w*\\])\*(?=[^\s*])([^*]*?[^\s\\])\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^\w\\])_(?=\S)([^_]*?[^\s\\])_(?!\w)/g, '$1<em>$2</em>');
    s = s.replace(/\\([\\`*_{}[\]()#+\-.!|>])/g, '$1');
    s = s.replace(/ {2,}$/, '<br>');
    return s.replace(/\u0000(\d+)\u0000/g, (m, i) => `<code>${codes[i]}</code>`);
  }

  function list(items, ctx) {
    let html = '';
    const stack = [];
    for (const it of items) {
      const tag = it.ord ? 'ol' : 'ul';
      while (stack.length && it.ind < stack[stack.length - 1].ind) html += `</li></${stack.pop().tag}>`;
      const top = stack[stack.length - 1];
      if (!top || it.ind > top.ind) {
        stack.push({ ind: it.ind, tag });
        html += `<${tag}>`;
      } else html += '</li>';
      const task = it.text.match(/^\[( |x)\]\s+([\s\S]*)$/i);
      const text = (task ? task[2] : it.text).split('\n').map(t => inline(t, ctx)).join('<br>');
      html += task
        ? `<li class="task"><label><input type="checkbox" data-task="${ctx.task()}"><span>${text}</span></label>`
        : `<li>${text}`;
    }
    while (stack.length) html += `</li></${stack.pop().tag}>`;
    return html;
  }

  function cells(row) {
    return row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  }

  function render(md, ctx) {
    const lines = md.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      let m;
      if (!l.trim()) { i++; continue; }

      if ((m = l.match(/^\s{0,3}(#{1,6})\s*(.*?)\s*#*\s*$/))) {
        const n = m[1].length;
        out.push(`<h${n}>${inline(m[2], ctx)}</h${n}>`);
        i++;
      } else if (isHr(l)) {
        out.push('<hr>');
        i++;
      } else if (/^\s{0,3}>/.test(l)) {
        const buf = [];
        while (i < lines.length && lines[i].trim() && (/^\s{0,3}>/.test(lines[i]) || !isBlockStart(lines[i]))) {
          buf.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
          i++;
        }
        out.push(`<blockquote>${render(buf.join('\n'), ctx)}</blockquote>`);
      } else if (/^\s*\|/.test(l) && /^\s*\|?\s*:?-+/.test(lines[i + 1] || '')) {
        const head = cells(l);
        i += 2;
        let html = '<div class="table"><table><thead><tr>' + head.map(c => `<th>${inline(c, ctx)}</th>`).join('') + '</tr></thead><tbody>';
        while (i < lines.length && /^\s*\|/.test(lines[i])) {
          html += '<tr>' + cells(lines[i]).map(c => `<td>${inline(c, ctx)}</td>`).join('') + '</tr>';
          i++;
        }
        out.push(html + '</tbody></table></div>');
      } else if (isList(l)) {
        const items = [];
        while (i < lines.length) {
          const cur = lines[i];
          if (!cur.trim()) {
            let j = i + 1;
            while (j < lines.length && !lines[j].trim()) j++;
            if (j < lines.length && isList(lines[j])) { i = j; continue; }
            break;
          }
          const lm = cur.match(LIST);
          if (lm && !isHr(cur)) items.push({ ind: lm[1].length, ord: /\d/.test(lm[2]), text: lm[3] });
          else if (isBlockStart(cur)) break;
          else items[items.length - 1].text += (/ {2,}$/.test(lines[i - 1]) ? '\n' : ' ') + cur.trim();
          i++;
        }
        out.push(list(items, ctx));
      } else if (/^\s*</.test(l)) {
        out.push(inline(l, ctx));
        i++;
      } else {
        const buf = [];
        while (i < lines.length && lines[i].trim() && (buf.length === 0 || !isBlockStart(lines[i]))) {
          buf.push(lines[i]);
          i++;
        }
        out.push(`<p>${buf.map(t => inline(t.trim() + (/ {2,}$/.test(t) ? '  ' : ''), ctx)).join('\n')}</p>`);
      }
    }
    return out.join('\n');
  }

  function plain(md) {
    return md
      .replace(/<[^>]+>/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^\s*(#+|>|[*+-]\s+(\[[ x]\]\s+)?|\d+[.)]\s+|\|)/gim, '')
      .replace(/[*_`|\\]/g, '')
      .replace(/\s+/g, ' ');
  }

  return { render, plain };
})();
