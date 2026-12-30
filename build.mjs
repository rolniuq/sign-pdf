// Bundles libraries, font and app into one offline file: index.html
import { readFileSync as read, writeFileSync } from 'node:fs';
const nm = p => read(new URL(`node_modules/${p}`, import.meta.url), 'utf8');
const src = p => read(new URL(`src/${p}`, import.meta.url), 'utf8');
const inline = js => js.replace(/<\/script/gi, '<\\/script').replace(/^\/\/# sourceMappingURL.*$/gm, '');
const font = read(new URL('src/Arimo-vi.ttf', import.meta.url)).toString('base64');
// The pdf.js worker is loaded on the page itself: browsers restrict workers on file://.
const libs = ['pdfjs-dist/legacy/build/pdf.min.js', 'pdfjs-dist/legacy/build/pdf.worker.min.js', 'pdf-lib/dist/pdf-lib.min.js', '@pdf-lib/fontkit/dist/fontkit.umd.min.js'].map(p => inline(nm(p))).join('\n;\n');
const html = src('app.html')
  .replace('__LIBS__', () => libs)
  .replace('__APP__', () => inline(src('app.js')).replace('__FONT__', () => font))
  .replace('__FONT__', () => font);
writeFileSync(new URL('index.html', import.meta.url), html);
console.log('index.html', (html.length / 1e6).toFixed(1), 'MB');
