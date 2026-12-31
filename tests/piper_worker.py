"""Exercise the worker's offline protocol without voice packs or audio hardware."""
from io import StringIO, TextIOWrapper, BytesIO
import json
from pathlib import Path
import runpy
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch


class Playback:
    backend = 'test'

    def __init__(self, **kwargs):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def start(self, stream):
        self.output.append(stream.send(4))


class Worker(unittest.TestCase):
    def test_only_exact_predictions_play(self):
        generated = []
        Playback.output = []

        def load(path):
            def generate(text, config):
                generated.append((path, config['speaker_id'], text))
                yield SimpleNamespace(audio_int16_bytes=bytes([len(generated)]) * 8)
            return SimpleNamespace(synthesize=generate, config=SimpleNamespace(sample_rate=22050))

        cue = dict(model='one', speaker=97, text='Turn left.')
        commands = []
        for change in ({}, {'speaker': 87}, {'text': 'Turn right.'}, {'model': 'two'}):
            commands.extend([dict(cue, prepare=True), dict(cue, **change)])
        stdin = TextIOWrapper(BytesIO(b''.join(json.dumps(row).encode()+b'\n' for row in commands)))
        stdout = StringIO()
        modules = dict(piper_tts=SimpleNamespace(PiperVoice=SimpleNamespace(load=load), SynthesisConfig=dict),
                       miniaudio=SimpleNamespace(PlaybackDevice=Playback))
        with patch.dict(sys.modules, modules), patch.object(sys, 'stdin', stdin), \
                patch.object(sys, 'stdout', stdout), patch.object(sys, 'addaudithook'), patch('threading.Event.wait'), \
                patch.object(sys, 'path', sys.path.copy()):
            runpy.run_path(str(Path(__file__).resolve().parents[1] / 'piper-worker.py'))
        self.assertEqual(stdout.getvalue().splitlines(), ['started', 'done'] * 4)
        self.assertEqual(Playback.output, [bytes([n])*8 for n in (1, 3, 5, 7)])


if __name__ == '__main__':
    unittest.main()
