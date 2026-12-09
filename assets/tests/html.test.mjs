import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';

// utils/html.js needs a DOM: linkedom, with a DOMParser that gives a whole document
globalThis.Node = parseHTML('<html></html>').window.Node;
globalThis.DOMParser = class {
    parseFromString(html) {
        return parseHTML(`<!doctype html><html><head></head>${html}</html>`).document;
    }
};
const html = await import('../dist/utils/html.js');
const {normalizeColor, normalizeUrl, textToHtml, SIZES} = html;
// linkedom writes a no-break space as &#160;, a browser as &nbsp;
const nbsp = (value) => value.replace(/&#160;/g, '&nbsp;');
const cleanHtml = (value, options) => nbsp(html.cleanHtml(value, options));

test('an address: the schemes of the list, the addresses of the site, the ones completed', () => {
    assert.equal(normalizeUrl('https://example.org/a?b=1'), 'https://example.org/a?b=1');
    assert.equal(normalizeUrl('mailto:a@example.org'), 'mailto:a@example.org');
    assert.equal(normalizeUrl('/clients/3'), '/clients/3');
    assert.equal(normalizeUrl('#top'), '#top');
    assert.equal(normalizeUrl('example.org'), 'https://example.org');
    assert.equal(normalizeUrl('a@example.org'), 'mailto:a@example.org');
});

test('an address that leads out of the site or runs a script is refused', () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,x', '//evil.com', '/\\evil.com', '\\\\evil.com', 'https://a b', '', null]) {
        assert.equal(normalizeUrl(url), null, String(url));
    }
});

test('a colour is #rrggbb, a name or a transparent colour is nothing', () => {
    assert.equal(normalizeColor('#F00'), '#ff0000');
    assert.equal(normalizeColor('rgb(0, 128, 255)'), '#0080ff');
    assert.equal(normalizeColor('rgba(0,0,0,0.5)'), null);
    assert.equal(normalizeColor('red'), null);
    assert.equal(normalizeColor('rgb(300,0,0)'), null);
});

test('the elements of the browser are brought back to the list', () => {
    assert.equal(cleanHtml('<div>a</div><b>b</b> <i>c</i>'), '<p>a</p><p><strong>b</strong> <em>c</em></p>');
    assert.equal(cleanHtml('<h1>t</h1><h5>u</h5>'), '<h2>t</h2><h4>u</h4>');
    assert.equal(cleanHtml('<p>a<script>alert(1)</script><style>p{}</style></p>'), '<p>a</p>');
    assert.equal(cleanHtml('<p onclick="x()" class="y">a</p>'), '<p>a</p>');
});

test('a link keeps its href only when it is an address', () => {
    assert.equal(cleanHtml('<p><a href="https://example.org" target="_blank">a</a></p>'), '<p><a href="https://example.org">a</a></p>');
    assert.equal(cleanHtml('<p><a href="javascript:alert(1)">a</a></p>'), '<p>a</p>');
    assert.equal(cleanHtml('<p><a href="/\\evil.com">a</a></p>'), '<p>a</p>');
});

test('the styles: the colours, the sizes and the alignments of the list, the rest dropped', () => {
    assert.equal(cleanHtml('<p><span style="color: rgb(255, 0, 0); font-family: Arial">a</span></p>'), '<p><span style="color:#ff0000">a</span></p>');
    assert.equal(cleanHtml('<p><span style="font-size: large">a</span></p>'), `<p><span style="font-size:${SIZES[2]}">a</span></p>`);
    assert.equal(cleanHtml('<p><span style="font-size: 40px">a</span></p>'), '<p>a</p>');
    assert.equal(cleanHtml('<p style="text-align:center; margin:9px">a</p>'), '<p style="text-align:center">a</p>');
    assert.equal(cleanHtml('<p><span style="color:#000001">a</span></p>'), '<p>a</p>');
});

test('a size or a colour written on the <b> itself (Chrome) is kept', () => {
    assert.equal(cleanHtml('<p><b style="font-size: 1.25em;">a</b></p>'), `<p><strong><span style="font-size:${SIZES[2]}">a</span></strong></p>`);
    assert.equal(cleanHtml('<p><i style="color: rgb(255, 0, 0);">a</i></p>'), '<p><em><span style="color:#ff0000">a</span></em></p>');
});

test('a colour written on the <a> itself is kept, as a span in the link', () => {
    assert.equal(cleanHtml('<p><a href="https://example.org" style="color: rgb(255, 0, 0);">a</a></p>'), '<p><a href="https://example.org"><span style="color:#ff0000">a</span></a></p>');
});

test('a paste drops the colours, the backgrounds and the sizes, not the alignment', () => {
    assert.equal(cleanHtml('<p style="text-align:right"><span style="color:#333;background-color:#fff;font-size:large">a</span></p>', {styles: false}), '<p style="text-align:right">a</p>');
});

test('Word and Google Docs: spans in bold, italic and underline', () => {
    assert.equal(cleanHtml('<p><span style="font-weight:700">a</span><span style="font-style:italic">b</span><span style="text-decoration:underline">c</span></p>'),
        '<p><strong>a</strong><em>b</em><u>c</u></p>');
    assert.equal(cleanHtml('<b style="font-weight:normal"><p>a</p><p>b</p></b>'), '<p>a</p><p>b</p>');
});

test('a paragraph in bold or in italic: its content is', () => {
    assert.equal(cleanHtml('<p style="font-weight:bold">a</p>'), '<p><strong>a</strong></p>');
    assert.equal(cleanHtml('<p style="font-style:italic">a</p>'), '<p><em>a</em></p>');
});

test('a block that holds blocks keeps them when it is in bold', () => {
    assert.equal(cleanHtml('<blockquote style="font-weight:bold"><p>a</p><p>b</p></blockquote>'), '<blockquote><p>a</p><p>b</p></blockquote>');
    assert.equal(cleanHtml('<ul><li style="font-weight:700">x<ul><li>y</li></ul></li></ul>'), '<ul><li>x<ul><li>y</li></ul></li></ul>');
});

test('a table pasted: a row is a paragraph, the cells are separated by a bar, even when they hold paragraphs (Word)', () => {
    assert.equal(cleanHtml('<table><tr><td>Cell1</td><td>Cell2</td></tr><tr><td>Cell3</td></tr></table>'), '<p>Cell1 | Cell2</p><p>Cell3</p>');
    assert.equal(cleanHtml('<table><tr><td><p>Toto</p></td><td><p>Tata</p></td></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></table>'), '<p>Toto | Tata</p><p>1 | 2</p>');
    assert.equal(cleanHtml('<table><tr><td></td><td><p>A</p></td><td></td></tr></table>'), '<p> | A | </p>');
    // A row of empty cells (<p><br></p> in Word) gives nothing, and no line break comes out of a cell
    assert.equal(cleanHtml('<table><tr><td>1</td></tr><tr><td><p><br></p></td><td><p><br></p></td></tr><tr><td><p>A</p></td></tr></table>'), '<p>1</p><p>A</p>');
});

test('a line break in a cell is a space', () => {
    assert.equal(cleanHtml('<table><tr><td>Rue X<br>Paris</td><td>1</td></tr></table>'), '<p>Rue X Paris | 1</p>');
});

test('an item in bold keeps it, unless it holds a sub-list', () => {
    assert.equal(cleanHtml('<ul><li style="font-weight:700">x</li></ul>'), '<ul><li><strong>x</strong></li></ul>');
});

test('the structure: loose text in a paragraph, a list holds items, a block comes out of a paragraph', () => {
    assert.equal(cleanHtml('loose'), '<p>loose</p>');
    assert.equal(cleanHtml('<p>a<ul><li>b</li></ul></p>'), '<p>a</p><ul><li>b</li></ul>');
    assert.equal(cleanHtml('<ul>text<li>a</li></ul>'), '<ul><li>text</li><li>a</li></ul>');
    assert.equal(cleanHtml('<p><strong><p>a</p></strong></p>'), '<p><strong>a</strong></p>');
});

test('blank lines: <p>&nbsp;</p> in the value, the last ones dropped, no text is ""', () => {
    assert.equal(cleanHtml('<p>a</p><p><br></p><p>b</p><p><br></p>'), '<p>a</p><p>&nbsp;</p><p>b</p>');
    assert.equal(cleanHtml('<p><br></p>'), '');
    assert.equal(cleanHtml(''), '');
});

test('plain text as HTML: a blank line splits the paragraphs, the characters are escaped', () => {
    assert.equal(textToHtml('a\nb\n\nc <i>'), '<p>a<br>b</p><p>c &lt;i&gt;</p>');
});
