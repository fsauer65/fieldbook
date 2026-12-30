"""One offline Valhalla actor per Fieldbook process, using private stdio."""
import json
import sys
from pathlib import Path

# Apple silicon keeps the routing wheel separate from the reader.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'runtime/roads/bindings'))
from valhalla import Actor, ValhallaError

actor = Actor('config.json')
actions = {'route': actor.route, 'trace_attributes': actor.trace_attributes}
print('ready', flush=True)
for line in sys.stdin.buffer:
    action, payload = line.decode('utf-8').rstrip('\n').split('\t', 1)
    try:
        result = actions[action](payload)
    except ValhallaError as error:
        result = json.dumps({'error_code': error.code, 'error': error.message})
    sys.stdout.buffer.write(result.encode('utf-8') + b'\n')
    sys.stdout.buffer.flush()
