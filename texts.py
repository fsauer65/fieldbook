import html,re
from html.parser import HTMLParser
class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip=0
        self.parts=[]
    def handle_starttag(self,tag,attrs):
        if tag in ('style','script','nav'):self.skip+=1
        if tag in ('p','h2','h3','li','br','tr'):self.parts.append('\n')
    def handle_endtag(self,tag):
        if tag in ('style','script','nav'):self.skip=max(0,self.skip-1)
    def handle_data(self,s):
        if not self.skip:self.parts.append(s)
def read(z,path):
    entry=z.get_entry_by_path(path)
    item=entry.get_item()
    if item.mimetype!='text/html':return []
    parser=Text()
    parser.feed(bytes(item.content[:4000000]).decode('utf8','replace'))
    return [s.strip()[:2000] for s in ''.join(parser.parts).splitlines() if s.strip()][:2000]
def lead(entry):
    item=entry.get_item()
    if item.mimetype!='text/html':return ''
    raw=bytes(item.content[:180000]).decode('utf8','replace')
    if 'stackexchange' in raw[:3000].lower():
        raw=raw.split('class="s-prose',1)[-1]
    for match in re.finditer(r'<p(?:\s[^>]*)?>(.*?)</p>',raw,re.S|re.I):
        text=html.unescape(re.sub(r'<[^>]+>',' ',match.group(1)))
        text=' '.join(re.sub(r'\[\d+\]','',text).split())
        if len(text)>=45:return text[:520]
    return ''

def web_text(raw):
    """Read static HTML without running scripts or fetching embedded resources."""
    class Page(Text):
        omitted = {'style', 'script', 'nav', 'footer', 'form', 'svg', 'template', 'noscript', 'aside', 'head'}
        def __init__(self):
            super().__init__()
            self.article = None
            self.start = None
        def handle_starttag(self, tag, attrs):
            if tag in self.omitted:
                self.skip += 1
            if self.skip:
                return
            if tag in ('article', 'main') and self.start is None:
                self.start = len(self.parts)
            if tag in ('p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'br', 'tr', 'section', 'blockquote'):
                self.parts.append('\n')
            if tag in ('td', 'th'):
                self.parts.append('  ')
        def handle_endtag(self, tag):
            if tag in self.omitted:
                self.skip = max(0, self.skip - 1)
            if not self.skip and tag in ('article', 'main') and self.start is not None:
                candidate = ''.join(self.parts[self.start:])
                if len(candidate) > len(self.article or ''):
                    self.article = candidate
                self.start = None
    parser = Page()
    parser.feed(raw)
    parser.close()
    text = parser.article if len((parser.article or '').strip()) > 100 else ''.join(parser.parts)
    return '\n'.join(' '.join(line.split()) for line in text.splitlines() if line.strip())[:900000]

if __name__ == '__main__':
    import sys
    sys.stdout.buffer.write(web_text(sys.stdin.buffer.read().decode('utf8', 'replace')).encode())
