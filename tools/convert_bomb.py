#!/usr/bin/env python3
"""Convert the FlightGear visual payload mesh to the game's GLB format."""
import argparse
from pathlib import Path

from convert_mustang import Model, read_ac, triangles


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()

    model = Model(None)
    for name, texture, points, surfaces, crease in read_ac(args.source):
        # The FlightGear model's nose points along -X. The game uses +Z.
        positions = [(z, y, -x) for x, y, z in points]
        for color, face in triangles(positions, surfaces, crease):
            model.groups[name, 'Bomb', color, texture].extend(face)
    args.output.write_bytes(model.glb())


if __name__ == '__main__':
    main()
