"""Sets the user's own hook as an article's headline: black serif type on white, with the box of every word, in the same
form a captured page has (pipeline/clip.mjs), so the same sheet and the same marks are drawn on it.
  python headline.py <in.json> <out.png> <out.json>     in.json: {text, font, width, room} (the sheet's width and the height it may take)
"""
import json
import sys

from PIL import Image, ImageDraw, ImageFont

EM = 150                      # the type's size in the picture; the sheet scales it to the frame
TOP, BOX, PITCH = .86, 1.06, 1.08      # a word's box above the baseline, its height, and from one line to the next (in ems)
LARGEST, SMALLEST = 100, 54            # how tall a line's box may be on the frame


def balanced(words, n, length):
    """The words in n lines, the widest line as short as it can be."""
    best = {(0, 0): (0, [])}
    for k in range(1, n + 1):
        for end in range(k, len(words) + 1):
            options = [(max(best[k - 1, at][0], length(' '.join(words[at:end]))), best[k - 1, at][1] + [words[at:end]])
                       for at in range(k - 1, end) if (k - 1, at) in best]
            if options:
                best[k, end] = min(options, key=lambda option: option[0])
    return best.get((n, len(words)))


def main(source, picture, notes):
    with open(source, encoding='utf8') as file:
        spec = json.load(file)
    font = ImageFont.truetype(spec['font'], EM)
    wanted = {'Weight': 850, 'Optical Size': 144}
    axes = font.get_variation_axes()
    names = [axis['name'].decode() if isinstance(axis['name'], bytes) else axis['name'] for axis in axes]
    font.set_variation_by_axes([min(axis['maximum'], wanted[name]) if name in wanted else axis['default'] for axis, name in zip(axes, names)])
    words, box = spec['text'].split(), BOX * EM

    best = None
    for n in range(1, min(4, len(words)) + 1):
        widest, lines = balanced(words, n, font.getlength)
        scale = spec['width'] / max(widest + .8 * box, box * spec['width'] / LARGEST)
        tall = (n - 1) * PITCH * EM + 1.37 * box
        if tall * scale > spec['room']:      # too tall at the sheet's full width: smaller type, with white to the right
            scale = spec['room'] / tall
        if best is None or scale > best[0] * 1.02:
            best = (scale, lines)
    scale, lines = best
    if scale * box < SMALLEST:
        sys.exit(f'The headline "{spec["text"]}" is too long to be read above the head. Say it in about 60 characters.')

    width, height = round(spec['width'] / scale), round((len(lines) - 1) * PITCH * EM + 1.6 * box)
    page, found = Image.new('RGB', (width, height), '#FFFFFF'), []
    draw = ImageDraw.Draw(page)
    for i, line in enumerate(lines):
        x, y = .4 * box, .3 * box + i * PITCH * EM
        draw.text((x, y + TOP * EM), ' '.join(line), font=font, fill='#0A0A0A', anchor='ls')
        for k, word in enumerate(line):
            left = font.getlength(' '.join(line[:k]) + ' ') if k else 0
            found.append({'text': word, 'x': round(x + left), 'y': round(y), 'width': round(font.getlength(word)), 'height': round(box)})
    page.save(picture)
    with open(notes, 'w', encoding='utf8') as file:
        json.dump({'width': width, 'height': height, 'words': found}, file)


main(*sys.argv[1:4])
