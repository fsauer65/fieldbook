"""Stream NAD's large ZIP entry without a platform-specific 7-Zip executable."""
import codecs
import struct
import zipfile
import zlib


def stream_lines(path, name):
    with zipfile.ZipFile(path) as archive:
        entry = archive.getinfo(name)
        if entry.compress_type != 9:
            with archive.open(entry) as f:
                yield from codecs.getreader('utf-8')(f)
            return
    # Python zipfile supports ZIP64 but not compression method 9 (Deflate64).
    from inflate64 import Inflater
    decoder = Inflater()
    with path.open('rb') as source:
        source.seek(entry.header_offset)
        header = source.read(30)
        if header[:4] != b'PK\x03\x04' or entry.flag_bits & 1:
            raise zipfile.BadZipFile(name)
        source.seek(sum(struct.unpack_from('<HH',header,26)),1)
        left, total, checksum, pending = entry.compress_size, 0, 0, b''
        while left:
            data = source.read(min(left, 32768))
            if not data:
                raise zipfile.BadZipFile('Incomplete NAD archive')
            left -= len(data)
            block = decoder.inflate(data)
            total += len(block)
            checksum = zlib.crc32(block, checksum)
            lines = (pending + block).split(b'\n')
            pending = lines.pop()
            for line in lines:
                yield (line+b'\n').decode('utf-8')
        if total != entry.file_size or checksum != entry.CRC:
            raise zipfile.BadZipFile('NAD size or CRC mismatch')
        if pending:
            yield pending.decode('utf-8')
