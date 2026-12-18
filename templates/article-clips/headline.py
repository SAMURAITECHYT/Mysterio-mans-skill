"""Sets the user's own hook as an article's headline: three lines of black serif type on white, each about as long as the
others, with the box of every word, in the same form a captured page has (pipeline/clip.mjs), so the same sheet and the
same marks are drawn on it.
  python headline.py <in.json> <out.png> <out.json>     in.json: {text, font, width, room} (the sheet's width and the height it may take)
"""
import json
import sys

from PIL import Image, ImageDraw, ImageFont, features

EM = 150                               # the type's size in the picture; the sheet scales it to the frame
TOP, BOX, PITCH = .86, 1.06, 1.04      # a word's box above the baseline, its height, and from one line to the next (in ems)
SMALLEST = 54                          # how small a line's box may get on the frame
LINES, EVEN = 3, .78                   # a headline's lines, and the shortest one against the longest
FIGURES = ['lnum', 'pnum'] if features.check('raqm') else None      # figures as tall as capitals, no gaps around a 1


def balanced(words, n, length):
    """The words in n lines, the widest line as short as it can be."""
    best = {(0, 0): (0, [])}
    for k in range(1, n + 1):
        for end in range(k, len(words) + 1):
            options = [(max(best[k - 1, at][0], length(' '.join(words[at:end]))), best[k - 1, at][1] + [words[at:end]])
                       for at in range(k - 1, end) if (k - 1, at) in best]
            if options:
                best[k, end] = min(options, key=lambda option: option[0])
    return best.get((n, len(words)), (0, []))[1]


def main(source, picture, notes):
    with open(source, encoding='utf8') as file:
        spec = json.load(file)
    font = ImageFont.truetype(spec['font'], EM)
    wanted = {'Weight': 800, 'Optical Size': 72}
    axes = font.get_variation_axes()
    names = [axis['name'].decode() if isinstance(axis['name'], bytes) else axis['name'] for axis in axes]
    font.set_variation_by_axes([min(axis['maximum'], wanted[name]) if name in wanted else axis['default'] for axis, name in zip(axes, names)])

    def length(text):
        return font.getlength(text, features=FIGURES)

    # The lines as they were written, or the words in three.
    said, box = spec['text'].strip(), BOX * EM
    lines = [line.split() for line in said.split('\n') if line.strip()] if '\n' in said else balanced(said.split(), LINES, length)
    if len(lines) != LINES:
        sys.exit(f'The headline "{" ".join(said.split())}" must fill {LINES} lines, each about as long as the others. Write about 60 characters.')
    widths = [length(' '.join(line)) for line in lines]
    if min(widths) < EVEN * max(widths):
        broken = ' / '.join(' '.join(line) for line in lines)
        sys.exit(f'The headline falls into uneven lines: {broken}. Reword it so that its {LINES} lines are about as long as each other (about 20 characters each).')
    tall = (LINES - 1) * PITCH * EM + 1.37 * box
    scale = min(spec['width'] / (max(widths) + .8 * box), spec['room'] / tall)      # smaller, with white to the right, when the head is high
    if scale * box < SMALLEST:
        sys.exit(f'The headline "{" ".join(said.split())}" is too long to be read above the head. Say it in about 60 characters.')

    width, height = round(spec['width'] / scale), round((LINES - 1) * PITCH * EM + 1.6 * box)
    page, found = Image.new('RGB', (width, height), '#FFFFFF'), []
    draw = ImageDraw.Draw(page)
    for i, line in enumerate(lines):
        x, y = .4 * box, .3 * box + i * PITCH * EM
        draw.text((x, y + TOP * EM), ' '.join(line), font=font, fill='#0A0A0A', anchor='ls', features=FIGURES)
        for k, word in enumerate(line):
            left = length(' '.join(line[:k]) + ' ') if k else 0
            found.append({'text': word, 'x': round(x + left), 'y': round(y), 'width': round(length(word)), 'height': round(box)})
    page.save(picture)
    with open(notes, 'w', encoding='utf8') as file:
        json.dump({'width': width, 'height': height, 'words': found}, file)


main(*sys.argv[1:4])
