import json
import sys
import serial
from serial.tools.list_ports import comports

ports = [p.device for p in comports() if p.vid is not None]
if len(sys.argv) == 1:
    print(json.dumps(ports))
elif sys.argv[1] in ports:
    with serial.Serial(sys.argv[1], int(sys.argv[2]), timeout=1) as receiver:
        while True:
            sys.stdout.buffer.write(receiver.read_until(size=256))
