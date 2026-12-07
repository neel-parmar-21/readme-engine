"""Check production SVG paths, motion, accessibility, and local references."""

import argparse
from pathlib import Path
import re
from xml.etree import ElementTree as E

from fontTools.pens.recordingPen import RecordingPen
from fontTools.svgLib.path import parse_path


ROOT = Path(__file__).resolve().parents[1]
SVG = "{http://www.w3.org/2000/svg}"
LOCAL_PAINT = re.compile(r"url\(#([^)]*)\)")


def validate(file, expect_motion=None):
    svg = E.parse(file).getroot()
    assert svg.tag == f"{SVG}svg", f"{file}: invalid root"
    _, _, width, height = map(float, svg.attrib["viewBox"].split())
    assert width > 0 and height > 0, f"{file}: invalid viewBox"
    assert svg.findtext(f"{SVG}title") and svg.findtext(f"{SVG}desc"), f"{file}: missing accessible text"
    ids = [item.attrib["id"] for item in svg.iter() if "id" in item.attrib]
    assert len(ids) == len(set(ids)), f"{file}: duplicate ID"
    assert set(svg.get("aria-labelledby", "").split()).issubset(ids), f"{file}: invalid accessible reference"
    animations = []
    for item in svg.iter():
        assert item.tag.rsplit("}", 1)[-1] not in {"script", "foreignObject", "image"}, f"{file}: unsafe content"
        for name, value in item.attrib.items():
            assert not name.startswith("on"), f"{file}: event handler"
            if name.rsplit("}", 1)[-1] == "href":
                assert value.startswith("#") and value[1:] in ids, f"{file}: invalid href {value}"
            for reference in LOCAL_PAINT.findall(value):
                assert reference in ids, f"{file}: invalid paint reference {reference}"
        if item.tag in (f"{SVG}path", f"{SVG}glyph"):
            path = item.get("d")
            if path:
                parse_path(path, RecordingPen())
        if item.tag in (f"{SVG}animate", f"{SVG}animateTransform"):
            animations.append(item)
            assert item.get("repeatCount") == "indefinite", f"{file}: motion does not repeat"
            if key_times := item.get("keyTimes"):
                times = [float(value) for value in key_times.split(";")]
                assert [0, *sorted(times[1:-1]), 1] == times, f"{file}: invalid key times"
                assert len(times) == len(item.attrib["values"].split(";")), f"{file}: key time count"
    if expect_motion is not None:
        assert bool(animations) == expect_motion, f"{file}: unexpected motion"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("extras", type=Path, nargs="*")
    options = parser.parse_args()
    assets = ROOT / "public/assets"
    files = list(assets.rglob("*.svg"))
    assert len(files) == 32, "Expected all 32 static and animated production SVG assets"
    for file in files:
        contact_motion = file.parent == assets / "contacts" and file.stem in {"linkedin", "email"}
        validate(file, file.parent == assets or contact_motion)
    for file in options.extras:
        validate(file)
    size = sum(file.stat().st_size for file in files)
    print(f"Validated {len(files)} production SVGs ({size:,} bytes) and {len(options.extras)} additional SVGs.")


if __name__ == "__main__":
    main()
