/*
 * HTML of the rich text editor (controller rich-text): what the editor shows is what the form sends, so the browser's
 * own mark-up (<b>, <div>, styles, the garbage of a paste from Word) is brought back to a short list of elements. It is
 * not a security barrier: the server cleans the value with the same list (HtmlSanitizer of CruditBundle) and is the one
 * that counts.
 *
 * Elements kept: p, h2, h3, h4, strong, em, u, span, a[href], blockquote, ul, ol, li, br. b becomes strong, i em, div p; h1
 * and h2 become h2, h3 h3, h4 to h6 h4 (the page has its own h1); a span in bold or in italic (Word, Google Docs)
 * becomes strong or em. The other elements are removed and keep their text, except script, style and the like, removed
 * with it. Attributes: the href of a link, and only with http, https, mailto or tel (or an address of the site,
 * "/…" or "#…"), and `style`, of a closed list: on a span `color`, `background-color` and `font-size`, on a paragraph,
 * a heading, an item or a quote `text-align`. The values are the ones the editor writes (a colour as #rrggbb, a size among
 * SIZES, an alignment among ALIGNS); the others are dropped. What the browser writes (`<font color size>`, rgb(), the keywords
 * of font-size, `text-decoration: underline`) is brought back to them.
 */

const DROPPED = new Set(['script', 'style', 'template', 'noscript', 'title', 'head', 'iframe', 'object', 'embed', 'svg', 'math', 'textarea', 'select', 'button']);
const HEADINGS = { h1: 'h2', h2: 'h2', h3: 'h3', h4: 'h4', h5: 'h4', h6: 'h4' };
const BLOCK_TAGS = new Set(['p', 'h2', 'h3', 'h4', 'blockquote', 'ul', 'ol', 'li']);
const INLINE_TAGS = new Set(['strong', 'em', 'u', 'span', 'a', 'br']);
// font-size: the sizes the editor offers, in em (the normal size has no style); the keywords and the sizes of <font>
// that the browser writes for them
export const SIZES = ['0.7em', '0.85em', '1.25em', '1.5em', '1.75em', '2em'];
export const SIZE_KEYWORDS = { 'xx-small': 0, 'x-small': 0, small: 1, large: 2, 'x-large': 3, 'xx-large': 4, 'xxx-large': 5 };
const FONT_SIZES = { 1: 0, 2: 1, 4: 2, 5: 3, 6: 4, 7: 5 };
export const ALIGNS = ['left', 'center', 'right', 'justify'];
const STYLED_BLOCKS = new Set(['p', 'h2', 'h3', 'h4', 'li', 'blockquote']);
const SPACES = /^[ \t\r\n]*$/;

/**
 * The address of a link as the editor keeps it: http, https, mailto and tel as they are, an address of the site as is,
 * an address without a scheme completed (an e-mail address becomes mailto:, "example.org" https://). null when the
 * address is not one (javascript:, data:…).
 */
export function normalizeUrl(value) {
    const url = String(value ?? '').trim();
    if (url === '' || /[\s<>"\\]/.test(url)) {
        return null;
    }
    if (/^(https?:\/\/|mailto:|tel:)\S+$/i.test(url) || (/^[/#]/.test(url) && !url.startsWith('//'))) {
        return url;
    }
    if (/^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/.test(url)) {
        return `mailto:${url}`;
    }
    if (/^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(url)) {
        return `https://${url}`;
    }

    return null;
}

/**
 * A colour as #rrggbb (lower case): #rgb, #rrggbb and rgb() or rgba() with an opaque colour. null for anything else
 * (a name, a function, a transparent colour).
 */
export function normalizeColor(value) {
    const color = String(value ?? '').trim().toLowerCase();
    let match = /^#([0-9a-f]{3})$/.exec(color);
    if (match) {
        return `#${[...match[1]].map((digit) => digit + digit).join('')}`;
    }
    if (/^#[0-9a-f]{6}$/.test(color)) {
        return color;
    }
    match = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/.exec(color);
    if (match && match.slice(1, 4).every((part) => Number(part) <= 255) && (match[4] === undefined || parseFloat(match[4]) >= (match[4].endsWith('%') ? 100 : 1))) {
        return `#${match.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;
    }

    return null;
}

/**
 * The declarations of a `style` kept as an object: { color, background, size, align }, each one only if it is a value the
 * editor writes. `fontSize` is the size of an attribute of <font> (1 to 7).
 */
function styleOf(node) {
    const properties = {};
    (node.getAttribute('style') ?? '').split(';').forEach((declaration) => {
        const index = declaration.indexOf(':');
        if (index === -1) {
            return;
        }
        const name = declaration.slice(0, index).trim().toLowerCase();
        const value = declaration.slice(index + 1).replace(/!important/i, '').trim().toLowerCase();
        // The colours the editor paints "no colour" with are no colour
        const colour = (candidate) => (candidate === '#000001' || candidate === '#fffffe' ? null : candidate);
        if (name === 'color') {
            properties.color = colour(normalizeColor(value)) ?? properties.color;
        } else if (name === 'background-color' || name === 'background') {
            properties.background = colour(normalizeColor(value)) ?? properties.background;
        } else if (name === 'font-size') {
            const size = SIZES.includes(value) ? SIZES.indexOf(value) : SIZE_KEYWORDS[value];
            if (size !== undefined) {
                properties.size = SIZES[size];
            }
        } else if (name === 'text-align') {
            // start and end are the sides of the language of the page, not "left" and "right": no way to know here
            if (ALIGNS.includes(value)) {
                properties.align = value;
            }
        } else if (name === 'text-decoration' || name === 'text-decoration-line') {
            properties.underline = /underline/.test(value);
        }
    });
    if (node.tagName.toLowerCase() === 'font') {
        const color = normalizeColor(node.getAttribute('color'));
        if (color) {
            properties.color = color;
        }
        const size = FONT_SIZES[Number(node.getAttribute('size'))];
        if (size !== undefined) {
            properties.size = SIZES[size];
        }
    }
    if (node.getAttribute('align') && ALIGNS.includes(node.getAttribute('align').toLowerCase())) {
        properties.align = properties.align ?? node.getAttribute('align').toLowerCase();
    }

    return properties;
}

// The style attribute written for the properties of a span (always in this order)
const spanStyle = (properties) => [
    properties.color ? `color:${properties.color}` : '',
    properties.background ? `background-color:${properties.background}` : '',
    properties.size ? `font-size:${properties.size}` : '',
].filter(Boolean).join(';');

// The text-align of a block, taken from the source (the element of the paste, or the one cleaned in phase 1)
function alignOf(node) {
    return node.nodeType === Node.ELEMENT_NODE ? styleOf(node).align ?? null : null;
}

function withAlign(element, align) {
    if (align) {
        element.setAttribute('style', `text-align:${align}`);
    }

    return element;
}

const isInline = (node) => node.nodeType === Node.TEXT_NODE || (node.nodeType === Node.ELEMENT_NODE && INLINE_TAGS.has(node.tagName.toLowerCase()));

// Whether the colours, backgrounds and sizes are kept: not for a paste, which would bring the white background and the
// grey text of the page it comes from (the alignments and the underline are kept)
let keepStyles = true;
// Depth of the cells of a table being copied: a row is a paragraph, so what a cell holds is inline (Word puts a <p> in each)
let inCell = 0;

// Phase 1: copies the allowed elements, unwraps the others
function copy(source, target, document) {
    source.childNodes.forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE) {
            target.append(document.createTextNode(node.textContent));

            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) {
            return;
        }
        const tag = node.tagName.toLowerCase();
        if (DROPPED.has(tag)) {
            return;
        }
        // A row with no text is nothing (the empty cells of Word hold <p><br></p>)
        if (tag === 'tr' && node.textContent.trim() === '') {
            return;
        }
        // No line break in a cell, a space: "Rue X<br>Paris" must not become "Rue XParis"
        if (inCell > 0 && tag === 'br') {
            target.append(document.createTextNode(' '));

            return;
        }
        const style = node.getAttribute('style') ?? '';
        const bold = /font-weight\s*:\s*(bold|bolder|[6-9]00)/i.test(style);
        const italic = /font-style\s*:\s*italic/i.test(style);
        // Google Docs wraps a whole paste in <b style="font-weight: normal">
        const notBold = /font-weight\s*:\s*(normal|[1-4]00)/i.test(style);
        let name = null;
        if (tag === 'b' || tag === 'strong') {
            name = notBold ? null : 'strong';
        } else if (tag === 'i' || tag === 'em') {
            name = 'em';
        } else if (tag === 'div' || tag === 'tr') {
            // A row of a table is a paragraph (the blocks of its cells come out of it, in order)
            name = 'p';
        } else if (tag in HEADINGS) {
            name = HEADINGS[tag];
        } else if (BLOCK_TAGS.has(tag) || tag === 'br' || tag === 'a') {
            name = tag;
        } else if (tag === 'u' || tag === 'ins') {
            name = 'u';
        } else if (tag === 'span' || tag === 'font') {
            // A span in bold, in italic or underlined: strong, em and u; with a colour, a background or a size: a span
            const properties = styleOf(node);
            let parent = target;
            [bold ? 'strong' : null, italic ? 'em' : null, properties.underline ? 'u' : null].filter(Boolean).forEach((wrapper) => {
                const element = document.createElement(wrapper);
                parent.append(element);
                parent = element;
            });
            if (keepStyles && (properties.color || properties.background || properties.size)) {
                const span = document.createElement('span');
                span.setAttribute('style', spanStyle(properties));
                parent.append(span);
                parent = span;
            }
            copy(node, parent, document);

            return;
        }
        if (name === 'a') {
            const href = normalizeUrl(node.getAttribute('href'));
            if (href === null) {
                name = null;
            }
        }
        if (inCell > 0 && name !== null && (['h2', 'h3', 'h4'].includes(name) || ['p', 'blockquote', 'ul', 'ol', 'li'].includes(name))) {
            // A block in a cell: unwrapped, with a space after it when something follows
            copy(node, target, document);
            if (node.nextSibling) {
                target.append(document.createTextNode(' '));
            }

            return;
        }
        if (tag === 'td' || tag === 'th') {
            // The cells of a row are separated by a bar (an empty cell keeps its place)
            if (node.previousElementSibling && ['td', 'th'].includes(node.previousElementSibling.tagName.toLowerCase())) {
                target.append(document.createTextNode(' | '));
            }
            inCell++;
            try {
                copy(node, target, document);
            } finally {
                inCell--;
            }

            return;
        }
        if (name === null) {
            copy(node, target, document);

            return;
        }
        const element = document.createElement(name);
        if (STYLED_BLOCKS.has(name) || tag === 'div') {
            withAlign(element, styleOf(node).align);
        }
        if (name === 'a') {
            element.setAttribute('href', normalizeUrl(node.getAttribute('href')));
        }
        target.append(element);
        if (name === 'br') {
            return;
        }
        // A paragraph, a heading or an item in bold or in italic (<p style="font-weight:bold"> of a paste): its content is.
        // Not the blocks that hold blocks (quote, item with a sub-list): flatten() would glue what is in the strong; a
        // heading is in bold already
        let inner = element;
        if (name === 'p' || name in { h2: 1, h3: 1, h4: 1 } || (name === 'li' && !node.querySelector('ul, ol, p, div'))) {
            [bold && name in { p: 1, li: 1 } ? 'strong' : null, italic ? 'em' : null].filter(Boolean).forEach((wrapper) => {
                const wrapperElement = document.createElement(wrapper);
                inner.append(wrapperElement);
                inner = wrapperElement;
            });
        }
        // Chrome writes the colour or the size on the <b>, <i>, <u> or <a> itself when the selection is all of it: a span inside
        if (keepStyles && ['strong', 'em', 'u', 'a'].includes(name)) {
            const properties = styleOf(node);
            if (properties.color || properties.background || properties.size) {
                const span = document.createElement('span');
                span.setAttribute('style', spanStyle(properties));
                inner.append(span);
                inner = span;
            }
        }
        copy(node, inner, document);
    });
}

// Inline content holds inline content only: no block in a strong, no link in a link
function flatten(element) {
    let again = true;
    while (again) {
        again = false;
        for (const child of [...element.children]) {
            const tag = child.tagName.toLowerCase();
            if (!INLINE_TAGS.has(tag) || (tag === 'a' && element.closest('a'))) {
                child.replaceWith(...child.childNodes);
                again = true;
                break;
            }
        }
    }
    [...element.children].forEach(flatten);
}

// Phase 2: the structure. In a container of blocks (the root, a quote), loose inline content goes into paragraphs; a
// paragraph or a heading holds inline content only (a block found in it comes out, in order); a list holds items only.
// An empty paragraph, without even a <br>, is what the HTML parser leaves of a <p> that held a list: dropped (a blank line
// is <p><br></p> in the editor, <p>&nbsp;</p> in the value).
function blocksOf(nodes, document) {
    const out = [];
    let paragraph = null;
    nodes.forEach((node) => {
        if (isInline(node)) {
            if (!paragraph && node.nodeType === Node.TEXT_NODE && SPACES.test(node.textContent)) {
                return;
            }
            if (node.nodeType === Node.ELEMENT_NODE) {
                flatten(node);
            }
            if (!paragraph) {
                paragraph = document.createElement('p');
                out.push(paragraph);
            }
            paragraph.append(node);

            return;
        }
        paragraph = null;
        const tag = node.tagName.toLowerCase();
        if (tag === 'p' || tag in HEADINGS) {
            let current = null;
            [...node.childNodes].forEach((child) => {
                if (isInline(child)) {
                    if (!current && child.nodeType === Node.TEXT_NODE && SPACES.test(child.textContent) && node.childNodes.length > 1) {
                        return;
                    }
                    if (child.nodeType === Node.ELEMENT_NODE) {
                        flatten(child);
                    }
                    if (!current) {
                        current = withAlign(document.createElement(tag === 'p' ? 'p' : HEADINGS[tag]), alignOf(node));
                        out.push(current);
                    }
                    current.append(child);
                } else {
                    current = null;
                    out.push(...blocksOf([child], document));
                }
            });
        } else if (tag === 'blockquote') {
            const quote = withAlign(document.createElement('blockquote'), alignOf(node));
            quote.append(...blocksOf([...node.childNodes], document));
            out.push(quote);
        } else if (tag === 'ul' || tag === 'ol') {
            out.push(list(node, document));
        } else if (tag === 'li') {
            // A stray item: its content (its alignment is lost with it)
            out.push(...blocksOf([...node.childNodes], document));
        }
    });

    return out;
}

function list(source, document) {
    const element = document.createElement(source.tagName.toLowerCase());
    let item = null;
    [...source.childNodes].forEach((child) => {
        const tag = child.nodeType === Node.ELEMENT_NODE ? child.tagName.toLowerCase() : '';
        if (tag === 'li') {
            item = withAlign(document.createElement('li'), alignOf(child));
            itemContent(item, [...child.childNodes], document);
            dropBreakBeforeList(item);
            element.append(item);
        } else if (tag === 'ul' || tag === 'ol') {
            // A list in a list (what the browser writes when an item is indented): inside the item before it
            if (!item) {
                item = document.createElement('li');
                element.append(item);
            }
            item.append(list(child, document));
            dropBreakBeforeList(item);
        } else if (child.nodeType === Node.TEXT_NODE && SPACES.test(child.textContent)) {
            // Spaces between items
        } else {
            item = document.createElement('li');
            itemContent(item, [child], document);
            dropBreakBeforeList(item);
            element.append(item);
        }
    });

    return element;
}

// A <br> right before a list inside an item is what WebKit writes after the text of an item it indents
function dropBreakBeforeList(item) {
    item.querySelectorAll(':scope > br').forEach((br) => {
        if (br.nextSibling && ['UL', 'OL'].includes(br.nextSibling.nodeName)) {
            br.remove();
        }
    });
}

// An item holds inline content and lists, no paragraph (<li>text</li>); the paragraphs of an item are separated by a br
function itemContent(item, nodes, document) {
    nodes.forEach((node) => {
        if (isInline(node)) {
            if (node.nodeType === Node.ELEMENT_NODE) {
                flatten(node);
            }
            item.append(node);

            return;
        }
        const tag = node.tagName.toLowerCase();
        if (tag === 'ul' || tag === 'ol') {
            item.append(list(node, document));
        } else {
            if (item.lastChild && !['BR', 'UL', 'OL'].includes(item.lastChild.nodeName)) {
                item.append(document.createElement('br'));
            }
            itemContent(item, [...node.childNodes], document);
        }
    });
}

/**
 * The cleaned HTML of the editor, as a string. `styles: false` drops the colours, the backgrounds and the sizes. An empty paragraph kept for a blank line is written as
 * <p>&nbsp;</p>; the ones at the end are dropped, and an editor with no text is "".
 */
export function cleanHtml(html, { styles = true } = {}) {
    const document = new DOMParser().parseFromString('<body></body>', 'text/html');
    const source = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
    const copied = document.createElement('div');
    keepStyles = styles;
    try {
        copy(source, copied, document);
    } finally {
        keepStyles = true;
    }
    const root = document.body;
    root.append(...blocksOf([...copied.childNodes], document));
    // An element of the text with nothing in it (a link the parser split in two)
    root.querySelectorAll('a, strong, em, u, span').forEach((inline) => {
        if (inline.textContent === '' && !inline.querySelector('br')) {
            inline.remove();
        }
    });
    // The <br> the browser puts in an empty block, or at the end of a line, is not content
    root.querySelectorAll('p, h2, h3, h4, li').forEach((block) => {
        const last = block.lastChild;
        if (!last || last.nodeName !== 'BR') {
            return;
        }
        if (block.childNodes.length === 1) {
            block.replaceChildren(document.createTextNode(' '));
        } else {
            last.remove();
        }
    });
    const empty = (node) => node.textContent.replace(/[\s ]/g, '') === '';
    while (root.lastElementChild && root.lastElementChild.tagName === 'P' && empty(root.lastElementChild)) {
        root.lastElementChild.remove();
    }
    if (empty(root)) {
        return '';
    }

    return root.innerHTML.replace(/ /g, '&nbsp;');
}

/**
 * The same HTML ready to be shown in the editing area: an empty paragraph keeps a <br>, so that it has a height and a
 * caret.
 */
export function editableHtml(html) {
    return cleanHtml(html).replace(/<p>&nbsp;<\/p>/g, '<p><br></p>');
}

/**
 * Plain text as HTML: a blank line separates the paragraphs, a line break stays one.
 */
export function textToHtml(text) {
    const escape = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    return text
        .replace(/\r\n?/g, '\n')
        .split(/\n{2,}/)
        .map((paragraph) => paragraph.trim())
        .filter((paragraph) => paragraph !== '')
        .map((paragraph) => `<p>${escape(paragraph).replace(/\n/g, '<br>')}</p>`)
        .join('');
}
