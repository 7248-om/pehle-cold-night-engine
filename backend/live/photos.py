"""Crop photos: JPEG only, checked and cleaned before storage.

The browser shrinks and re-encodes every photo to JPEG first. The server still checks the bytes
itself and removes every metadata segment (EXIF, XMP, comments), because phone photos often carry
the GPS position of the farmer's home or field.
"""

import os
import re
from pathlib import Path

MAX_BYTES = 2 * 1024 * 1024
MAX_SIDE = 4096
SOF = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}


class PhotoError(ValueError):
    pass


def clean_jpeg(data):
    """Return (clean_bytes, width, height). Raises PhotoError for anything that is not a sane JPEG."""
    if not isinstance(data, (bytes, bytearray)) or not 0 < len(data) <= MAX_BYTES:
        raise PhotoError("Send one photo of at most 2 MB.")
    if data[:3] != b"\xff\xd8\xff":
        raise PhotoError("Only JPEG photos are accepted.")
    out = bytearray(b"\xff\xd8")
    i, size = 2, None
    while i < len(data):
        if data[i] != 0xFF:
            raise PhotoError("The photo file is damaged.")
        while i < len(data) and data[i] == 0xFF:  # fill bytes
            i += 1
        if i >= len(data):
            raise PhotoError("The photo file is damaged.")
        marker = data[i]
        i += 1
        if marker == 0xD9:  # end of image without scan data
            raise PhotoError("The photo has no image data.")
        if 0xD0 <= marker <= 0xD7 or marker == 0x01:
            out += bytes((0xFF, marker))
            continue
        if i + 2 > len(data):
            raise PhotoError("The photo file is damaged.")
        length = int.from_bytes(data[i:i + 2], "big")
        if length < 2 or i + length > len(data):
            raise PhotoError("The photo file is damaged.")
        segment = data[i:i + length]
        if marker in SOF:
            if length < 7:
                raise PhotoError("The photo file is damaged.")
            height, width = int.from_bytes(segment[3:5], "big"), int.from_bytes(segment[5:7], "big")
            if not (0 < width <= MAX_SIDE and 0 < height <= MAX_SIDE):
                raise PhotoError(f"Photos can be at most {MAX_SIDE} pixels on each side.")
            size = (width, height)
        if marker == 0xDA:  # start of scan: the rest is image data
            if size is None:
                raise PhotoError("The photo file is damaged.")
            out += bytes((0xFF, marker)) + data[i:]
            if not data.rstrip(b"\x00").endswith(b"\xff\xd9"):
                raise PhotoError("The photo file is incomplete.")
            return bytes(out), size[0], size[1]
        if 0xE1 <= marker <= 0xEF or marker == 0xFE:
            i += length  # drop EXIF, XMP, ICC and comments
            continue
        out += bytes((0xFF, marker)) + segment
        i += length
    raise PhotoError("The photo has no image data.")


class LocalPhotos:
    """Photo bytes on this machine, next to the live store (git-ignored, private to this user)."""

    def __init__(self, folder):
        self.folder = Path(folder)

    def _path(self, farm_id, photo_id):
        for part in (farm_id, photo_id):
            if not re.fullmatch(r"[a-z0-9-]{1,64}", part):
                raise PhotoError("Bad photo id.")
        return self.folder / farm_id / f"{photo_id}.jpg"

    def put(self, farm_id, photo_id, data):
        path = self._path(farm_id, photo_id)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_bytes(data)
        os.chmod(tmp, 0o600)
        os.replace(tmp, path)

    def get(self, farm_id, photo_id):
        path = self._path(farm_id, photo_id)
        return path.read_bytes() if path.exists() else None

    def delete(self, farm_id, photo_id):
        self._path(farm_id, photo_id).unlink(missing_ok=True)


class S3Photos:
    """Hosted storage: a private bucket, server-side encryption. Not deployed yet."""

    def __init__(self, s3, bucket, prefix="live-photos/"):
        self.s3, self.bucket, self.prefix = s3, bucket, prefix

    def put(self, farm_id, photo_id, data):
        self.s3.put_object(Bucket=self.bucket, Key=f"{self.prefix}{farm_id}/{photo_id}.jpg", Body=data,
                           ContentType="image/jpeg", ServerSideEncryption="AES256")

    def get(self, farm_id, photo_id):
        try:
            return self.s3.get_object(Bucket=self.bucket, Key=f"{self.prefix}{farm_id}/{photo_id}.jpg")["Body"].read()
        except self.s3.exceptions.NoSuchKey:
            return None

    def delete(self, farm_id, photo_id):
        self.s3.delete_object(Bucket=self.bucket, Key=f"{self.prefix}{farm_id}/{photo_id}.jpg")
