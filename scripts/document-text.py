"""Extract a preview from stdin without creating a decrypted file."""
import io
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'runtime/documents'))
limit = 64 * 1024**2
data = sys.stdin.buffer.read(limit + 1)
if len(data) > limit:
    raise ValueError('Document too large')
suffix = sys.argv[1]
if suffix == '.pdf':
    import pypdfium2
    with pypdfium2.PdfDocument(data) as pdf:
        first, last = map(int, sys.argv[2:]) if len(sys.argv) > 2 else (1, len(pdf))
        size = 0
        for i in range(first - 1, min(last, len(pdf))):
            page = pdf[i]
            text = page.get_textpage().get_text_range()
            page.close()
            sys.stdout.buffer.write((text + '\n').encode())
            size += len(text)
            if size > 900000:
                break
elif suffix == '.docx':
    with zipfile.ZipFile(io.BytesIO(data)) as doc:
        item = doc.getinfo('word/document.xml')
        if item.file_size > limit:
            raise ValueError('Document too large')
        xml = ElementTree.fromstring(doc.read(item))
        text = '\n'.join(''.join(p.itertext()) for p in xml.findall('./{*}body//{*}p'))
        sys.stdout.buffer.write(text[:900000].encode())
elif suffix == '.rtf':
    from striprtf.striprtf import rtf_to_text
    sys.stdout.buffer.write(rtf_to_text(data.decode('latin1'))[:900000].encode())
