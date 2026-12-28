"""Stage the optional TranslateGemma weights on a prepared personal drive."""
import argparse
import hashlib
from pathlib import Path
import subprocess

NAME = 'translategemma-4b-it-Q4_K_M.gguf'
URL = ('https://huggingface.co/bullerwins/translategemma-4b-it-GGUF/resolve/'
       '7c938465a870d8624bcfa98a8e4a3510053c19a8/' + NAME)
SHA = '7f7357c14abd9da4eb200b38b05da502cd6e10d7e1d403fbc9f78c19f3209b72'


def check(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    if digest.hexdigest() != SHA:
        raise SystemExit(f'Checksum mismatch for {path}. Check the file before retrying.')


def install(root):
    directory = root / 'Archives/Data/models'
    if not directory.is_dir():
        raise SystemExit('Choose a prepared Fieldbook drive containing Archives/Data/models.')
    model = directory / NAME
    if model.exists():
        check(model)
        return
    part = directory / (NAME + '.part')
    if not part.exists() or part.stat().st_size < 2489909312:
        subprocess.run(['curl', '-q', '--proto', '=https', '--retry', '3', '-fL', '-C', '-',
                        URL, '-o', str(part)], check=True)
    check(part)
    (directory / 'TranslateGemma-Notice.txt').write_text(
        'Gemma is provided under and subject to the Gemma Terms of Use found at ai.google.dev/gemma/terms\n',
        encoding='utf8')
    part.rename(model)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('drive', type=Path)
    parser.add_argument('--accept-gemma-terms', required=True, action='store_true',
                        help='Confirm you have read and accept https://ai.google.dev/gemma/terms')
    install(parser.parse_args().drive)
