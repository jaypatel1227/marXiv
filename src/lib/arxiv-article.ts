const htmlTags = new Set('article section header footer div p h1 h2 h3 h4 h5 h6 span br hr a abbr b i em strong small sub sup cite q blockquote ul ol li dl dt dd figure figcaption img table caption colgroup col thead tbody tfoot tr th td pre code var samp details summary'.split(' '));
const mathTags = new Set('math semantics maction merror mfrac mi mn mo mover mpadded mphantom mroot mrow ms mspace msqrt mstyle msub msubsup msup mtable mtd mtext mtr munder munderover'.split(' '));
const mathAttributes = new Set('accent accentunder align alttext bevelled columnalign columnlines columnspacing columnspan depth display displaystyle fence form height linethickness lspace mathsize mathvariant maxsize minsize movablelimits notation rowalign rowlines rowspacing rowspan rspace scriptlevel separator stretchy symmetric voffset width'.split(' '));
const htmlNamespace = 'http://www.w3.org/1999/xhtml';
const mathNamespace = 'http://www.w3.org/1998/Math/MathML';
const anchorPrefix = 'arxiv-text-';

export function articleAnchor(id: string) {
  return anchorPrefix + id;
}

export function articleUrl(value: string, base: string, kind: 'link' | 'image'): string | undefined {
  if (!value.trim()) return;
  try {
    const url = new URL(value, base);
    if (url.protocol !== 'https:' || url.username || url.password) return;
    if (kind === 'image' && url.origin !== 'https://arxiv.org') return;
    if (kind === 'link' && url.hash && url.origin + url.pathname + url.search === new URL(base).href.split('#')[0]) {
      return '#' + articleAnchor(decodeURIComponent(url.hash.slice(1)));
    }
    return url.href;
  } catch {
    return undefined;
  }
}

export function createArxivArticle(source: HTMLElement, base: string): HTMLElement {
  const doc = source.ownerDocument;
  const copy = (node: Node, insideWide = false): Node | undefined => {
    if (node.nodeType === 3) return doc.createTextNode(node.textContent ?? '');
    if (node.nodeType !== 1) return;
    const element = node as Element;
    const tag = element.localName;
    const math = element.namespaceURI === mathNamespace && mathTags.has(tag);
    const graphic = element.namespaceURI === htmlNamespace && tag === 'object' && element.getAttribute('type') === 'image/svg+xml';
    if (!math && !graphic && !(element.namespaceURI === htmlNamespace && htmlTags.has(tag))) return;
    const next = math ? doc.createElementNS(mathNamespace, tag) : doc.createElement(graphic ? 'img' : tag);
    if (element.id) next.id = articleAnchor(element.id);
    const classes = [...element.classList].filter(name => /^ltx_[a-z\d_-]+$/i.test(name));
    if (classes.length) next.setAttribute('class', classes.join(' '));
    if (math) {
      for (const { name, value } of element.attributes) {
        if (mathAttributes.has(name)) next.setAttribute(name, value);
      }
    } else {
      for (const attr of ['title', 'alt', 'colspan', 'rowspan', 'scope', 'width', 'height', 'start', 'value']) {
        const value = element.getAttribute(attr);
        if (value !== null) next.setAttribute(attr, value);
      }
    }
    if (tag === 'a') {
      const href = articleUrl(element.getAttribute('href') ?? '', base, 'link');
      if (href) next.setAttribute('href', href);
      if (href?.startsWith('https:')) {
        next.setAttribute('target', '_blank');
        next.setAttribute('rel', 'noopener noreferrer');
      }
    }
    if (tag === 'img' || graphic) {
      const src = articleUrl(element.getAttribute(graphic ? 'data' : 'src') ?? '', base, 'image');
      if (!src) return;
      next.setAttribute('loading', 'lazy');
      next.setAttribute('referrerpolicy', 'no-referrer');
      next.setAttribute('src', src);
    }
    const wide = !insideWide && (tag === 'table' || tag === 'pre' || tag === 'math' || classes.includes('ltx_equationgroup'));
    for (const child of node.childNodes) {
      const item = copy(child, insideWide || wide);
      if (item) next.appendChild(item);
    }
    if (!wide) return next;
    const inline = tag === 'math' && element.getAttribute('display') !== 'block';
    const region = doc.createElement(inline ? 'span' : 'div');
    region.className = inline ? 'arxiv-inline-math' : 'arxiv-wide';
    region.appendChild(next);
    return region;
  };
  return copy(source) as HTMLElement;
}
