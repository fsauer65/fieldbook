"""Offline speech worker. One model stays warm between turns."""
from collections import deque
import json
from pathlib import Path
import re
import sys
from threading import Event


def offline(event, args):
    if event in ('socket.connect', 'socket.getaddrinfo'):
        raise PermissionError('Speech must work offline')


sys.addaudithook(offline)
runtime = Path(__file__).resolve().parent / 'runtime'
# Apple silicon keeps NumPy and ONNX Runtime with the embedding models.
sys.path[:0] = [str(runtime / 'piper'), str(runtime / 'embedders')]
from piper_tts import PiperVoice, SynthesisConfig
import miniaudio

if '--check' in sys.argv:
    # Exercise the native extension and data files without a microphone,
    # speakers, a downloaded model or an internet connection.
    from piper_tts.phonemize_espeak import EspeakPhonemizer
    if not EspeakPhonemizer().phonemize('en-us', 'Turn left.'):
        raise RuntimeError('Missing Piper phonemes')
    sys.exit(0)


def playback(queue, finished):
    """Feed mono 16-bit frames without running inference on the audio thread."""
    frames = yield b''
    remaining = memoryview(b'')
    while True:
        buffer = bytearray(frames * 2)
        offset = 0
        while offset < len(buffer):
            if not remaining:
                if not queue:
                    break
                chunk = queue.popleft()
                if chunk is None:
                    finished.set()
                    return
                remaining = memoryview(chunk)
            count = min(len(remaining), len(buffer) - offset)
            buffer[offset:offset + count] = remaining[:count]
            remaining = remaining[count:]
            offset += count
        frames = yield bytes(buffer)


def synthesize(voice, request):
    config = SynthesisConfig(speaker_id=request['speaker'])
    parts = re.findall(r'.{1,350}(?:\s+|$)|.{1,350}', request['text'], re.S)
    chunks = (chunk.audio_int16_bytes for part in parts
              for chunk in voice.synthesize(part.strip(), config))
    return next(chunks), chunks


def speak(voice, audio):
    first, chunks = audio
    queue = deque([first])
    finished = Event()
    stream = playback(queue, finished)
    next(stream)
    rate = voice.config.sample_rate
    with miniaudio.PlaybackDevice(nchannels=1, sample_rate=rate,
                                  buffersize_msec=40, callback_periods=2) as device:
        if device.backend.lower() == 'null':
            raise RuntimeError('No audio device')
        device.start(stream)
        print('started', flush=True)
        queue.extend(chunks)
        # Drain audio already handed to the device before closing it.
        queue.extend((bytes(rate * 2 // 5), None))
        finished.wait()


sys.stdin.reconfigure(encoding='utf-8')
voice = None
loaded = None
prepared = None
for line in sys.stdin:
    request = {}
    try:
        request = json.loads(line)
        if request['model'] != loaded:
            voice = PiperVoice.load(request['model'])
            loaded = request['model']
        # A reroute, new translation or different speaker invalidates the prediction.
        key = (loaded, request['speaker'], request['text'])
        if request.get('prepare'):
            prepared = (key, synthesize(voice, request)) if request['text'] else None
            continue
        audio = prepared[1] if prepared and prepared[0] == key else synthesize(voice, request)
        prepared = None
        speak(voice, audio)
        print('done', flush=True)
    except Exception:
        prepared = None
        if not request.get('prepare'):
            print('failed', flush=True)
