"""Draw small orthographic scenes using projected SVG faces."""

CERAMIC = ("#55565E", "#34343B", "#25252C")
GRAPHITE = ("#41424A", "#26262D", "#19191F")
PAPER = ("#B0B0B7", "#686972", "#4C4D55")
RESIN = ("#777881", "#46474F", "#303138")
SCREEN = "#14151A"
SOFT = "#888A95"
LIGHT = "#D0D0D7"


def num(value):
    return f"{round(value, 2):g}"


def project(x, depth, z):
    return x + .61 * depth, .18 * x - .48 * depth - z


def polygon(points, fill, stroke="none", width=1):
    coordinates = " ".join(f"{num(x)},{num(y)}" for x, y in points)
    return f'<polygon points="{coordinates}" fill="{fill}" stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round"/>'


def face(points, fill, stroke="none", width=1):
    return polygon([project(*vertex) for vertex in points], fill, stroke, width)


def stroke(points, color=SOFT, width=1.5):
    coordinates = " ".join(f"{num(x)},{num(y)}" for x, y in map(lambda vertex: project(*vertex), points))
    return f'<polyline points="{coordinates}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/>'


def box(x, depth, z, width, length, height, material=GRAPHITE):
    x2, d2, z2 = x + width, depth + length, z + height
    top, front, right = material
    return (
        face(((x, depth, z), (x2, depth, z), (x2, depth, z2), (x, depth, z2)), front)
        + face(((x2, depth, z), (x2, d2, z), (x2, d2, z2), (x2, depth, z2)), right)
        + face(((x, depth, z2), (x2, depth, z2), (x2, d2, z2), (x, d2, z2)), top)
    )


def front(x, depth, z, width, height, color):
    return face(((x, depth, z), (x + width, depth, z),
                 (x + width, depth, z + height), (x, depth, z + height)), color)


def tabletop(x, depth, z, width, length, color):
    return face(((x, depth, z), (x + width, depth, z),
                 (x + width, depth + length, z), (x, depth + length, z)), color)


def shadow_defs():
    return ('<defs><radialGradient id="scene-shadow"><stop stop-color="#000" stop-opacity=".86"/>'
            '<stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>')


def shadow(x, y, rx, ry):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="url(#scene-shadow)"/>'


def place(content, x, y, scale=1):
    return f'<g transform="translate({x} {y}) scale({scale})">{content}</g>'


def move(motion, values, duration, begin=0):
    return (f'<animateTransform attributeName="transform" type="translate" values="{values}" '
            f'dur="{duration}s" begin="{begin}s" repeatCount="indefinite"/>') if motion else ""


def tilt(motion, values, duration, begin=0):
    return (f'<animateTransform attributeName="transform" type="rotate" values="{values}" '
            f'dur="{duration}s" begin="{begin}s" repeatCount="indefinite"/>') if motion else ""


def pulse(motion, values, duration, begin=0):
    return (f'<animate attributeName="opacity" values="{values}" dur="{duration}s" '
            f'begin="{begin}s" repeatCount="indefinite"/>') if motion else ""


def screen(x, depth, z, width, height):
    body = box(x, depth, z, width, 7, height, CERAMIC)
    body += front(x + 4, depth, z + 5, width - 8, height - 9, SCREEN)
    body += front(x + 4, depth, z + height - 15, width - 8, 11, "#393A43")
    for index in range(3):
        body += front(x + 10 + index * 6, depth, z + height - 11, 2, 2, SOFT)
    return body


def editor_lines(x, depth, z, rows):
    return "".join(stroke(((x + indent, depth, z - i * 7), (x + indent + length, depth, z - i * 7)), shade)
                   for i, (indent, length, shade) in enumerate(rows))


def workspace(motion):
    desk = shadow(160, 37, 180, 35)
    desk += box(13, 12, 0, 7, 8, 31, GRAPHITE) + box(224, 12, 0, 7, 8, 31, GRAPHITE)
    desk += box(224, 106, 0, 7, 8, 31, GRAPHITE)
    desk += box(0, 0, 29, 246, 123, 9, CERAMIC)
    desk += box(79, 62, 38, 61, 25, 3, RESIN) + box(103, 76, 41, 14, 7, 24, GRAPHITE)
    desk += screen(34, 72, 60, 160, 98)
    desk += front(126, 72, 70, 59, 67, "#33343C")
    desk += front(134, 72, 98, 43, 29, "#82838E") + front(134, 72, 79, 25, 12, "#51525B")
    desk += front(164, 72, 79, 13, 12, "#62636D")
    desk += editor_lines(47, 72, 133, (
        (0, 28, LIGHT), (6, 51, SOFT), (12, 40, "#666876"), (12, 56, "#666876"),
        (6, 33, LIGHT), (0, 17, SOFT), (6, 38, "#777985"),
    ))
    desk += f'<g opacity=".8">{front(87, 72, 90, 2, 6, LIGHT)}{pulse(motion, ".22;1;.22", 2.8)}</g>'
    desk += f'<g>{stroke(((144, 72, 108), (149, 72, 99), (151, 72, 104), (156, 72, 105), (144, 72, 108)), "#F0F0F2", 2.4)}{move(motion, "0 0;18 -8;27 3;0 0", 4.8)}</g>'
    desk += box(45, 22, 38, 94, 26, 4, GRAPHITE)
    for row in range(3):
        for column in range(9):
            desk += tabletop(51 + column * 9, 26 + row * 6, 42, 6, 3, "#747581")
    desk += box(156, 24, 38, 15, 24, 5, RESIN)
    desk += box(180, 15, 38, 42, 34, 3, PAPER)
    desk += stroke(((186, 21, 41.1), (209, 21, 41.1), (209, 42, 41.1), (186, 42, 41.1), (186, 21, 41.1)), "#4C4D55")
    desk += stroke(((191, 36, 41.2), (204, 36, 41.2)), "#51525C")
    pencil = stroke(((211, 18, 43), (216, 43, 43)), "#17181C", 2.8)
    desk += f'<g>{pencil}{move(motion, "0 0;-14 3;-9 -4;0 0", 4.8, -.8)}</g>' if motion else pencil
    return f'<g id="workspace-scene">{desk}</g>'


def academic(index):
    if index == 0:  # Foundation: course books.
        return (box(0, 0, 0, 66, 34, 9, RESIN) + box(4, 2, 10, 64, 32, 9, PAPER)
                + box(8, 4, 20, 60, 32, 9, CERAMIC)
                + stroke(((17, 9, 29.1), (58, 9, 29.1)), LIGHT, 1.5))
    if index == 1:  # Build: first project in an editor.
        return (box(0, 0, 0, 67, 35, 7, GRAPHITE) + screen(4, 12, 9, 60, 46)
                + editor_lines(12, 12, 34, ((0, 15, LIGHT), (4, 30, SOFT), (0, 23, SOFT))))
    if index == 2:  # Expand: open reference book.
        return (box(0, 0, 0, 73, 45, 6, GRAPHITE)
                + face(((4, 5, 18), (36, 5, 10), (36, 40, 10), (4, 40, 18)), "#B0B1BA")
                + face(((36, 5, 10), (69, 5, 18), (69, 40, 18), (36, 40, 10)), "#82848E")
                + stroke(((36, 5, 10), (36, 40, 10)), "#E4E4E8")
                + stroke(((10, 16, 16.5), (30, 16, 11.5)), "#676974")
                + stroke(((42, 18, 11.5), (64, 18, 17)), "#3D3E46"))
    if index == 3:  # Experience: work briefcase.
        return (box(0, 0, 0, 68, 26, 34, CERAMIC)
                + stroke(((21, 9, 34), (21, 9, 44), (44, 9, 44), (44, 9, 34)), "#B0B1BA", 3)
                + stroke(((2, 0, 18), (66, 0, 18)), SOFT)
                + front(29, 0, 15, 12, 7, LIGHT))
    # Graduation: mortarboard and tassel.
    return (box(14, 8, 0, 46, 38, 18, GRAPHITE)
            + box(0, 0, 18, 75, 54, 5, CERAMIC)
            + stroke(((33, 25, 23.1), (58, 42, 23.1), (71, 42, 23.1), (71, 42, 6)), LIGHT, 2)
            + stroke(((71, 42, 6), (71, 42, 1)), LIGHT, 4))
