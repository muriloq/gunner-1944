"""Extract identical texture payloads into one release-wide asset table."""
import base64
import json
import struct


def pack_models(models):
    packed, images, image_ids = {}, [], {}
    for key, encoded in models.items():
        original = base64.b64decode(encoded)
        size = struct.unpack_from('<I', original, 12)[0]
        doc = json.loads(original[20:20 + size])
        binary = memoryview(original)[size + 28:]
        views = doc['bufferViews']
        image_views = set()
        for image in doc.get('images', []):
            index = image.pop('bufferView')
            image_views.add(index)
            view = views[index]
            start, length = view.get('byteOffset', 0), view['byteLength']
            payload = (image['mimeType'], bytes(binary[start:start + length]))
            if payload not in image_ids:
                image_ids[payload] = len(images)
                images.append([payload[0], base64.b64encode(payload[1]).decode()])
            image['uri'] = f'gunner-image:{image_ids[payload]}'

        # The shipped GLBs use separate views for geometry and images.
        used = {accessor['bufferView'] for accessor in doc['accessors']}
        if used & image_views:
            raise ValueError(f'{key} shares image and geometry buffer views')
        geometry, remapped, indices = bytearray(), [], {}
        for index, view in enumerate(views):
            if index in image_views:
                continue
            start, length = view.get('byteOffset', 0), view['byteLength']
            indices[index] = len(remapped)
            remapped.append({**view, 'byteOffset': len(geometry)})
            geometry.extend(binary[start:start + length])
            geometry.extend(b'\0' * (-len(geometry) % 4))
        for accessor in doc['accessors']:
            accessor['bufferView'] = indices[accessor['bufferView']]
        doc['bufferViews'] = remapped
        doc['buffers'][0]['byteLength'] = len(geometry)
        metadata = json.dumps(doc, separators=(',', ':')).encode()
        metadata += b' ' * (-len(metadata) % 4)
        header = struct.pack('<4sIII4s', b'glTF', 2, 28 + len(metadata) + len(geometry),
                             len(metadata), b'JSON')
        buffer = struct.pack('<I4s', len(geometry), b'BIN\0') + geometry
        packed[key] = base64.b64encode(header + metadata + buffer).decode()
    return packed, images
