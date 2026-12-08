#!/usr/bin/env python3
"""Small, offline, local QA pilot from the same verified Tehran extract.
Never takes a user's location or writes to the production tile directory.
"""
import argparse
import pathlib
from PIL import features
import renderTehranTrialMap as renderer

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=pathlib.Path)
    parser.add_argument("out", type=pathlib.Path)
    parser.add_argument("--font", type=pathlib.Path, required=True)
    args = parser.parse_args()
    if args.out.exists():
        raise SystemExit("Refusing to overwrite an existing tile directory")
    if not args.font.is_file():
        raise SystemExit("Font not found")
    if features.check_feature("raqm"):
        def display(name):
            return name
    else:
        import arabic_reshaper
        from bidi.algorithm import get_display
        def display(name):
            return get_display(arabic_reshaper.reshape(name))
    args.out.mkdir(parents=True)
    data = renderer.load_features(args.archive)
    total = 0
    # Overview only through z14; central bounded pilot at z15-17.
    # z18-19 deliberately absent so fallback can be checked.
    for zoom in range(10, 18):
        bounds = renderer.OVERVIEW if zoom <= 14 else renderer.DETAIL
        total += renderer.draw_zoom(data, args.out, zoom, bounds,
                                    font_path=str(args.font), display_name=display)
    print("TOTAL_TILES", total, flush=True)

if __name__ == "__main__":
    main()
