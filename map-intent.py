"""Compare short map requests with a fixed offline vocabulary, never the library."""
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from embedding import encoder

# Compare subjects independently of show/hide. Opposite verbs often have
# nearly identical embeddings. The renderer checks the requested operation.
examples = {
    'coffee': 'coffee shops|cafes|grab a coffee|espresso or latte|a cappuccino',
    'food': 'restaurants|somewhere to eat|grab a bite|lunch or dinner',
    'fuel': 'gas stations|fill up my tank|refuel the car|petrol stations|almost out of gas|running low on fuel',
    'atm': 'ATMs|cash machines|withdraw cash|banks and credit unions',
    'groceries': 'grocery stores|supermarkets|buy groceries',
    'charging': 'EV charging stations|charge my electric car|electric vehicle chargers',
    'repair': 'auto repair shops|car mechanics|fix my car',
    'hospital': 'hospitals|emergency rooms|medical centers',
    'pharmacy': 'pharmacies|drug stores|fill a prescription',
    'water': 'drinking water|water fountains|refill my water bottle',
    'toilets': 'public toilets|restrooms|bathrooms|use the restroom',
    'lodging': 'hotels and motels|lodging|a place to stay overnight',
    'camp': 'campgrounds|campsites|pitch a tent',
    'sources': 'natural water sources|rivers and springs',
    'emergency': 'emergency services|police and fire stations',
    'obstacles': 'road obstacles|road hazards|roadblocks',
    'backcountry': 'hiking trails|backcountry shelters|trailheads',
    'satellite': 'satellite imagery|satellite view',
    'aerial': 'aerial photography|aerial view|NAIP photos',
    'nir': 'near infrared imagery|infrared view',
    'relief': 'terrain relief|elevation shading|topography',
    'publicLand': 'public lands|public land boundaries',
    'wildlife': 'wildlife|animal sightings',
    'speedometer': 'speedometer|my current speed|how fast am i going',
    'in': 'zoom in|move closer|a closer look|enlarge the map',
    'out': 'zoom out|pull back|a wider view|more of the map',
    'recenter': 'recenter the map|follow my location|center on my position|back to my location',
    'north': 'north up|point north|keep north at the top',
    'course': 'direction up|rotate with my heading|face the direction of travel',
    'clear': 'clear all places|remove all place markers|hide all the pins',
    'stop': 'stop listening|mute the microphone|turn off voice commands',
    'reject': 'speed limit|airports|shopping mall|coffee shop supplies|weather|traffic|cancel navigation|music|map settings|train stations|parking lots|car wash|bus stops|coffee beans',
}

def serve():
    encode = encoder(2)
    keys, phrases = zip(*((key, phrase) for key, group in examples.items() for phrase in group.split('|')))
    vectors = encode(phrases)
    for line in sys.stdin:
        scores = {}
        for key, score in zip(keys, vectors @ encode([json.loads(line)])[0]):
            scores[key] = max(scores.get(key, 0), float(score))
        best, second = sorted(scores, key=scores.get, reverse=True)[:2]
        confident = scores[best] >= .75 and scores[best] - scores[second] >= .045
        print(json.dumps(best if confident and best != 'reject' else None), flush=True)

if __name__ == '__main__':
    serve()
