#!/usr/bin/env python3
"""Refresh the script that ships with the app.

    python3 sync-embedded.py                       # script.txt -> offline copy in index.html
    python3 sync-embedded.py "/path/to/script.docx"  # .docx -> script.txt, then the above
    python3 sync-embedded.py notes.txt             # .txt/.md -> script.txt, then the above

script.txt is the shared script the site loads, and the file to edit on GitHub.
Running this with no argument only updates the offline copy in index.html, which
is used when the app is opened from disk instead of the hosted site. A .docx is
converted with the same rules the app uses for uploads (see parser.js).
"""
import re
import sys
import zipfile
from pathlib import Path
import xml.etree.ElementTree as ET

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
INDEX = Path(__file__).resolve().parent / 'index.html'
SCRIPT = Path(__file__).resolve().parent / 'script.txt'
BLOCK = re.compile(r'(<script id="default-script" type="text/plain">)(.*?)(</script>)', re.S)


def squash(s):
    return re.sub(r'\s+', ' ', s).strip()


def para_text(p):
    parts = []
    for r in p.iter(W + 'r'):
        for n in r:
            if n.tag == W + 't':
                parts.append(n.text or '')
            elif n.tag in (W + 'tab', W + 'br', W + 'cr'):
                parts.append(' ')
    return squash(''.join(parts))


def docx_to_text(path):
    z = zipfile.ZipFile(path)
    headings = set()
    if 'word/styles.xml' in z.namelist():
        for s in ET.fromstring(z.read('word/styles.xml')).iter(W + 'style'):
            name = s.find(W + 'name')
            n = ((name.get(W + 'val') if name is not None else '') or '').lower().replace(' ', '')
            if n.startswith(('heading', 'title', 'subtitle', 'überschrift')) or re.search('heading|title', s.get(W + 'styleId', ''), re.I):
                headings.add(s.get(W + 'styleId'))
    body = ET.fromstring(z.read('word/document.xml')).find(W + 'body')
    out = []

    def para(p):
        text = para_text(p)
        if not text:
            return
        ppr = p.find(W + 'pPr')
        sid = ''
        if ppr is not None and ppr.find(W + 'pStyle') is not None:
            sid = ppr.find(W + 'pStyle').get(W + 'val')
        is_list = ppr is not None and ppr.find(W + 'numPr') is not None
        has_outline = ppr is not None and ppr.find(W + 'outlineLvl') is not None
        if sid in headings or (has_outline and not is_list):
            out.append('# ' + text)
        else:
            out.append(('- ' if is_list else '') + text)

    def table(t):
        for tr in t.iter(W + 'tr'):
            cells = [squash(' '.join(para_text(p) for p in tc.findall(W + 'p'))) for tc in tr.findall(W + 'tc')]
            out.append('| ' + ' | '.join(cells) + ' |')

    def walk(container):
        for el in container:
            if el.tag == W + 'p':
                para(el)
            elif el.tag == W + 'tbl':
                table(el)
            elif el.tag == W + 'sdt':
                c = el.find(W + 'sdtContent')
                if c is not None:
                    walk(c)

    walk(body)
    return '\n'.join(out)


def main():
    src = Path(sys.argv[1]) if len(sys.argv) == 2 else None
    if src is None:
        text = SCRIPT.read_text(encoding='utf-8')
    elif src.suffix.lower() in ('.txt', '.md'):
        text = src.read_text(encoding='utf-8')
    else:
        text = docx_to_text(src)
    if re.search(r'</script', text, re.I):
        sys.exit('refusing to embed: text contains </script')
    text = text.strip('\n') + '\n'
    if src is not None and src.resolve() != SCRIPT.resolve():
        SCRIPT.write_text(text, encoding='utf-8')
        print(f'wrote {src.name}: {len(text.splitlines())} lines -> {SCRIPT.name}')
    html = INDEX.read_text(encoding='utf-8')
    new, n = BLOCK.subn(lambda m: m.group(1) + '\n' + text.strip('\n') + '\n' + m.group(3), html, count=1)
    if not n:
        sys.exit('default-script block not found in ' + str(INDEX))
    INDEX.write_text(new, encoding='utf-8')
    print(f'{SCRIPT.name} -> {INDEX.name} ({len(text.splitlines())} lines)')


if __name__ == '__main__':
    main()
