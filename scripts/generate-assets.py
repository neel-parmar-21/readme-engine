"""Build the Graphite Chrome chapters from local outline and icon sources."""

import argparse
from collections import Counter
from html import escape
import json
from pathlib import Path
import re


ROOT = Path(__file__).resolve().parents[1]
DESIGN = ROOT / "src/design"
PALETTE = json.loads((DESIGN / "palette.json").read_text(encoding="utf-8"))
OUTLINES = json.loads((DESIGN / "geist-mono-outlines.json").read_text(encoding="utf-8"))
ICONS = json.loads((DESIGN / "icons.json").read_text(encoding="utf-8"))
TYPE = json.loads((DESIGN / "typography.json").read_text(encoding="utf-8"))
BG, RULE, MUTE, SECONDARY, INK = (
    PALETTE[key] for key in ("background", "separator", "muted", "secondary", "text")
)
NS = "http://www.w3.org/2000/svg"
GLYPH_PATH = re.compile(r'<path transform="(translate\([-\d.]+\))" d="([^"]+)"/>')
CHAPTER_SIZE, BODY_SIZE, DETAIL_SIZE, EMPHASIS_SIZE = (TYPE[key] for key in ("chapter", "body", "detail", "emphasis"))
HEADING_BASELINE = 116
HEADING_LEADING = 54


def number(value):
    return f"{round(value, 3) or 0:.3f}".rstrip("0").rstrip(".")


def label(value, x, y, size, fill=INK, weight=400, tracking=0, align="left"):
    glyphs = OUTLINES["weights"][str(weight)]
    scale = size / OUTLINES["unitsPerEm"]
    width = sum(glyphs[char][0] for char in value) * scale + tracking * (len(value) - 1)
    x -= width * {"left": 0, "center": .5, "right": 1}[align]
    paths = []
    for char in value:
        advance, path = glyphs[char]
        if path:
            paths.append(f'<path transform="translate({number(x / scale)})" d="{path}"/>')
        x += advance * scale + tracking
    glyph_scale = f"{scale:.6f}".rstrip("0").rstrip(".")
    return f'<g fill="{fill}" transform="translate(0 {y}) scale({glyph_scale} -{glyph_scale})">{"".join(paths)}</g>'


def svg(width, height, title, description, body):
    counts = Counter(path for _, path in GLYPH_PATH.findall(body))
    glyphs = {path: f"glyph-{index}" for index, (path, count) in enumerate(counts.items()) if count > 1}
    definitions = "".join(f'<path id="{identifier}" d="{path}"/>' for path, identifier in glyphs.items())

    def reuse(match):
        transform, path = match.groups()
        return (f'<use href="#{glyphs[path]}" transform="{transform}"/>' if path in glyphs else match[0])

    body = GLYPH_PATH.sub(reuse, body)
    return (
        f'<svg xmlns="{NS}" width="{width}" height="{height}" viewBox="0 0 {width} {height}" '
        f'role="img" aria-labelledby="title description"><title id="title">{escape(title)}</title>'
        f'<desc id="description">{escape(description)}</desc><rect width="{width}" height="{height}" '
        f'fill="{BG}"/><defs>{definitions}</defs>{body}</svg>\n'
    )


def line(x1, y1, x2, y2, stroke=RULE):
    return f'<path d="M{x1} {y1}L{x2} {y2}" fill="none" stroke="{stroke}"/>'


def animate(attribute, values, duration, times=None, begin=None):
    key_times = f' keyTimes="{times}"' if times else ""
    delay = f' begin="{begin}"' if begin else ""
    return (f'<animate attributeName="{attribute}" values="{values}" dur="{duration}s"'
            f'{key_times}{delay} repeatCount="indefinite"/>')


def heading_sweep(phase=.25):
    duration = 4.8
    return ('<animateTransform attributeName="gradientTransform" type="translate" '
            f'values="-.68 0;.68 0;-.68 0" keyTimes="0;.5;1" dur="{duration}s" '
            f'begin="{number(-phase * duration)}s" repeatCount="indefinite"/>')


def chrome(motion):
    drift = heading_sweep() if motion else ""
    return f'''<defs>
      <linearGradient id="base-metal" x2=".12" y2="1">
        <stop stop-color="#DADAE2"/><stop offset=".32" stop-color="#9B9BA9"/>
        <stop offset=".50" stop-color="#EBEBF0"/><stop offset=".56" stop-color="#747480"/>
        <stop offset=".81" stop-color="#B8B8C4"/><stop offset="1" stop-color="#D7D7DF"/>
      </linearGradient>
      <linearGradient id="sheen" x1="0" y1=".20" x2="1" y2=".80" spreadMethod="reflect">
        <stop stop-color="#FFF" stop-opacity="0"/>
        <stop offset=".23" stop-color="#FFF" stop-opacity="0"/>
        <stop offset=".37" stop-color="#FFF" stop-opacity=".62"/>
        <stop offset=".46" stop-color="#FFF" stop-opacity="1"/>
        <stop offset=".54" stop-color="#FFF" stop-opacity="1"/>
        <stop offset=".62" stop-color="#FFF" stop-opacity=".68"/>
        <stop offset=".76" stop-color="#FFF" stop-opacity="0"/>
        <stop offset="1" stop-color="#FFF" stop-opacity="0"/>
        {drift}
      </linearGradient>
    </defs>'''


def chrome_line(value, x, y, size, tracking=0, motion=False, weight=700, key="word",
                base="url(#base-metal)", sheen="sheen"):
    shape = label(value, x, y, size, "#fff", weight, tracking)
    width = len(value) * (size * .6 + abs(tracking)) + size * .4
    frame = f'x="{x}" y="{y - size}" width="{width}" height="{size * 1.25}"'
    masked = f'<mask id="{key}" maskUnits="userSpaceOnUse" {frame}>{shape}</mask>'
    highlight = f'<rect {frame} class="heading-shine" fill="url(#{sheen})"/>' if motion else ""
    return f'<defs>{masked}</defs><g mask="url(#{key})"><rect {frame} fill="{base}"/>{highlight}</g>'


def section_line(value, x, y, motion, **style):
    return chrome_line(value, x, y, motion=motion, **TYPE["heading"], **style)


def section_headline(first, second, motion):
    return (
        section_line(first, 50, HEADING_BASELINE, motion, key="headline-first", base="#A3A3AF")
        + section_line(second, 50, HEADING_BASELINE + HEADING_LEADING, motion)
    )


def chapter(index, name):
    return line(0, .5, 900, .5) + label(f"{index} / {name}", 54, 52, CHAPTER_SIZE, SECONDARY, tracking=.3)


def cursor(x, y, motion):
    pulse = animate("opacity", ".9;.9;.24;.24;.9", 1.2, "0;.38;.5;.88;1") if motion else ""
    return f'<rect x="{x}" y="{y}" width="12" height="22" fill="{INK}" opacity=".9">{pulse}</rect>'


def status(x, y, motion):
    pulse = animate("opacity", ".55;.96;.55", 3.6) if motion else ""
    return f'<circle cx="{x}" cy="{y}" r="4" fill="#E4E4E7" opacity=".55">{pulse}</circle>'


def sculpture(motion):
    parts = (
        "M77 37L0 91V111L77 164L91 145L31 101L91 57Z",
        "M136 25L156 34L113 179L93 171Z",
        "M178 37L255 91V111L178 164L164 145L224 101L164 57Z",
    )
    faces = "".join(f'<path d="{part}"/>' for part in parts)
    layers = "".join(f'<use href="#code-face" transform="translate({depth} {depth * .75})" '
                     f'fill="{color}" stroke="#1B1B20" stroke-width=".7"/>'
                     for depth, color in ((13, "#222227"), (10, "#414149"), (7, "#5B5B63"), (4, "#797981")))
    move, tilt, glare, reflection = "", "", "", ""
    if motion:
        move = ('<animateTransform attributeName="transform" type="translate" values="0 0;0 -9;0 0;0 5;0 0" '
                'dur="8.2s" repeatCount="indefinite"/>')
        tilt = ('<animateTransform attributeName="transform" type="rotate" '
                'values="-1 128 100;1.5 128 100;-1 128 100" dur="8.2s" repeatCount="indefinite"/>')
        glare = '<rect x="0" y="20" width="255" height="165" fill="url(#code-sheen)" mask="url(#code-mask)"/>'
        reflection = '''<linearGradient id="code-sheen" x1="0" y1=".28" x2="1" y2=".72">
          <stop stop-color="#FFF" stop-opacity="0"/><stop offset=".20" stop-color="#FFF" stop-opacity="0"/>
          <stop offset=".36" stop-color="#FFF" stop-opacity=".55"/><stop offset=".46" stop-color="#FFF" stop-opacity="1"/>
          <stop offset=".53" stop-color="#FFF" stop-opacity=".94"/><stop offset=".63" stop-color="#FFF" stop-opacity=".63"/>
          <stop offset=".78" stop-color="#FFF" stop-opacity="0"/><stop offset="1" stop-color="#FFF" stop-opacity="0"/>
          <animateTransform attributeName="gradientTransform" type="translate"
            values="-.95 0;1.02 0;1.02 0" keyTimes="0;.87;1" dur="5.6s" repeatCount="indefinite"/>
        </linearGradient>'''
    return f'''<defs>
      <g id="code-face">{faces}</g>
      <mask id="code-mask" maskUnits="userSpaceOnUse" x="0" y="20" width="255" height="165">
        <use href="#code-face" fill="#FFF"/>
      </mask>
      <linearGradient id="code-metal" x1=".12" y1="0" x2=".82" y2="1">
        <stop stop-color="#3B3B45"/><stop offset=".19" stop-color="#D8D8DF"/>
        <stop offset=".33" stop-color="#858590"/><stop offset=".47" stop-color="#ECECF1"/>
        <stop offset=".52" stop-color="#606069"/><stop offset=".73" stop-color="#ABABB4"/>
        <stop offset=".95" stop-color="#42424B"/>
      </linearGradient>
      {reflection}
    </defs>
    <g transform="translate(624 137) scale(.60) rotate(-8 128 100)"><g>{move}<g>{tilt}
       {layers}<use href="#code-face" fill="url(#code-metal)" stroke="#C6C6D0" stroke-width="1.5"
       stroke-linejoin="round"/>{glare}
       <path d="M76 42L7 91M136 30L154 38M179 42L248 91" fill="none" stroke="#FFF" opacity=".52"/>
    </g></g></g>'''


def hero(motion):
    header = "".join(f'<circle cx="{x}" cy="35" r="4" fill="{c}"/>'
                     for x, c in ((54, "#8D8D96"), (69, "#62626C"), (84, "#404049")))
    body = f'''{chrome(motion)}
      {header}{label('neel / personal space', 106, 41, DETAIL_SIZE, SECONDARY)}
      {status(650, 35, motion)}{label('session active', 846, 41, DETAIL_SIZE, SECONDARY, align='right')}
      {line(54, 66, 846, 66)}{label('~ $ whoami', 54, 116, DETAIL_SIZE, SECONDARY)}
      {chrome_line('neel', 50, 178, motion=motion, key='neel', **TYPE["name"])}
      {chrome_line('parmar', 50, 234, motion=motion, key='parmar', **TYPE["name"])}
      {sculpture(motion)}
      {label('where logic meets imagination.', 54, 291, BODY_SIZE, INK, 500)}{cursor(497, 275, motion)}
      {line(54, 330, 846, 330)}
      {label('student / developer / design enthusiast', 54, 369, DETAIL_SIZE, SECONDARY)}
      {label('est. 2026', 846, 369, DETAIL_SIZE, SECONDARY, align='right')}'''
    return svg(900, 417, "Neel Parmar",
               "Where logic meets imagination. Student, developer and design enthusiast. Est. 2026.", body)


def introduction(motion):
    body = (chapter("01", "a little about me") + chrome(motion)
            + section_headline("a work", "in progress.", motion)
            + label("exploring the intersection of technology,", 54, 218, BODY_SIZE, SECONDARY)
            + label("logic and design.", 54, 247, BODY_SIZE, SECONDARY)
            + line(54, 280, 846, 280)
            + label("computer science engineering", 54, 320, EMPHASIS_SIZE, INK, 500)
            + label("CodingGita", 54, 352, DETAIL_SIZE, SECONDARY)
            + label("2026—30", 846, 330, EMPHASIS_SIZE, SECONDARY, 500, align="right"))
    return svg(900, 412, "A little about me",
               "A work in progress. Exploring the intersection of technology, logic and design. "
               "B.Tech Computer Science Engineering at CodingGita, 2026 to 2030. UI/UX design interest.", body)


def icon(name, x, y, size, fill, extra=""):
    data = ICONS[name]
    rule = ' fill-rule="evenodd"' if name == "vscode" else ""
    return (f'<path d="{data["path"]}" transform="translate({x} {y}) scale({number(size / data["size"])})" '
            f'fill="{fill}"{rule}>{extra}</path>')


def toolkit(motion):
    body = chapter("02", "my creative toolkit") + chrome(motion)
    body += '''<defs><linearGradient id="icon-metal" x2=".12" y2="1">
      <stop stop-color="#F4F4F6"/><stop offset=".36" stop-color="#B6B6C0"/>
      <stop offset=".51" stop-color="#E8E8ED"/><stop offset=".57" stop-color="#888893"/>
      <stop offset=".84" stop-color="#CDCDD5"/><stop offset="1" stop-color="#E8E8ED"/>
    </linearGradient></defs>'''
    body += section_headline("the tools behind", "the ideas.", motion)
    names = ("HTML", "CSS", "JavaScript", "Python", "Figma", "Git", "GitHub", "VS Code")
    for index, (name, key) in enumerate(zip(names, ICONS)):
        col, row = index % 4, index // 4
        x, y = 153 + col * 198, 220 + row * 116
        glow = animate("opacity", ".60;.96;.60;.60", 6.8, "0;.15;.33;1", f"-{index * .84}s") if motion else ""
        body += f'<g opacity=".83">{icon(key, x - 21, y, 42, "url(#icon-metal)")}{glow}</g>'
        body += label(name, x, y + 74, BODY_SIZE, INK, 500, align="center")
    for x in (252, 450, 648):
        body += line(x, 207, x, 432)
    body += line(54, 316, 846, 316)
    body += label("UI/UX design", 54, 471, DETAIL_SIZE, SECONDARY)
    return svg(900, 530, "My creative toolkit",
               "The tools behind the ideas: HTML, CSS, JavaScript, Python, Figma, Git, GitHub, and Visual Studio Code. UI/UX design.",
               body)


def interests(motion):
    body = chapter("03", "beyond the familiar") + chrome(motion)
    body += section_headline("curiosity has", "no limits.", motion)
    for index, interest in enumerate(("full-stack", "artificial intelligence", "problem-solving", "app development")):
        x, y = (54 if index % 2 == 0 else 463), (222 + index // 2 * 80)
        body += line(x, y - 12, x + 383, y - 12)
        glow = animate("opacity", ".30;.9;.30;.30", 7.5, "0;.17;.33;1", f"-{index * 1.64}s") if motion else ""
        body += f'<g opacity=".64">{line(x, y - 12, x + 41, y - 12, INK)}{glow}</g>'
        body += label(f"0{index + 1} —", x, y + 30, DETAIL_SIZE, SECONDARY)
        body += label(interest, x + 60, y + 30, DETAIL_SIZE, INK, 500)
    body += label("new interests. new possibilities.", 54, 402, BODY_SIZE, SECONDARY)
    return svg(900, 457, "Beyond the familiar", "Curiosity has no limits. "
               "Exploring full-stack development, artificial intelligence and machine learning, "
               "problem-solving including data structures and algorithms, and app development.", body)


def progress(motion):
    body = (chapter("04", "traces of progress") + chrome(motion)
            + section_headline("small steps.", "consistent progress.", motion))
    return svg(900, 206, "Traces of progress", "Small steps. Consistent progress. GitHub activity follows.", body)


def timeline(motion, year):
    xs = (86, 268, 450, 632, 814)
    body = (chapter("05", "the road ahead") + chrome(motion)
            + section_headline("the story", "is just beginning.", motion)
            + '<g transform="translate(0 -45)">'
            + line(xs[0], 329, xs[-1], 329, "#53535D"))
    if motion:
        travel = ('<animateTransform attributeName="transform" type="translate" '
                  'values="0 0;0 0;728 0;728 0" keyTimes="0;.07;.93;1" dur="7.4s" repeatCount="indefinite"/>')
        fade = animate("opacity", "0;1;1;0", 7.4, "0;.07;.93;1")
        body += f'''<defs><clipPath id="track-clip"><rect x="82" y="315" width="736" height="28"/></clipPath>
          <linearGradient id="track-light"><stop stop-color="#F5F5FA" stop-opacity="0"/>
          <stop offset="1" stop-color="#F5F5FA"/></linearGradient></defs>
          <g clip-path="url(#track-clip)"><g opacity="0">{fade}<g>{travel}
            <rect x="-34" y="327" width="120" height="4" fill="url(#track-light)"/>
            <circle cx="86" cy="329" r="10" fill="#E4E4E7" opacity=".25"/>
            <circle cx="86" cy="329" r="4.2" fill="#FFF"/>
          </g></g></g>'''
    for index, (x, milestone) in enumerate(zip(xs, ("foundation", "build", "expand", "experience", "graduate"))):
        stage = 2026 + index
        current = stage == year
        color = INK if current else SECONDARY
        body += label(str(stage), x, 295, 29, color, 700 if current else 500, align="center")
        body += f'<circle cx="{x}" cy="329" r="6" fill="{BG}" stroke="{color}" stroke-width="1.6"/>'
        if motion:
            center = .07 + .86 * index / 4
            keys = f"0;{center - .065:.4f};{center:.4f};{center + .065:.4f};1"
            pulse = animate("opacity", "0;0;.95;0;0", 7.4, keys)
            body += f'<circle cx="{x}" cy="329" r="7" opacity="0" fill="#FFF">{pulse}</circle>'
        body += label(milestone, x, 375, BODY_SIZE, color, align="center")
        stage_label = "current" if current else ("planned" if stage > year else "")
        if stage_label:
            body += label(stage_label, x, 406, DETAIL_SIZE, SECONDARY, align="center")
    body += label("2030 and beyond.", 54, 470, BODY_SIZE, SECONDARY) + cursor(295, 453, motion) + "</g>"
    desc = ("The story is just beginning. Academic milestones: 2026 foundation, 2027 build, "
            "2028 expand, 2029 experience, and 2030 graduate. Future stages are planned. "
            f"Current marked stage: {year}." if 2026 <= year <= 2030
            else "Academic plan: 2026 foundation, 2027 build, 2028 expand, 2029 experience, 2030 graduate.")
    return svg(900, 488, "The road ahead", desc, body)


def philosophy(motion):
    body = chapter("06", "the mindset") + chrome(False)
    for index, word in enumerate(("learn.", "build.", "improve.", "create.")):
        x, y = (50 if index % 2 == 0 else 463), (HEADING_BASELINE + index // 2 * 66)
        sheen = f"sheen-mindset-{index}"
        if motion:
            body += (f'<defs><linearGradient id="{sheen}" href="#sheen">{heading_sweep(.25 + index * .25)}'
                     '</linearGradient></defs>')
        body += section_line(word, x, y, motion, key=f"mindset-{index}", sheen=sheen)
    body += line(54, 221, 846, 221)
    body += label("understand before building.", 54, 266, BODY_SIZE, SECONDARY)
    body += label("improve with every commit.", 54, 298, BODY_SIZE, SECONDARY)
    return svg(900, 356, "The mindset", "Learn. Build. Improve. Create. Understand before building. Improve with every commit.",
               body)


def footer(motion):
    body = chapter("07", "to be continued") + chrome(motion)
    body += section_headline("the journey", "continues.", motion)
    body += label("one commit at a time.", 54, 219, BODY_SIZE, SECONDARY)
    return svg(900, 279, "To be continued", "The journey continues. One commit at a time.", body)


def footer_status(motion):
    body = (label("neel@localhost:~$", 54, 64, BODY_SIZE, SECONDARY) + cursor(310, 48, motion)
            + line(54, 102, 846, 102) + label("neel parmar / 2026", 54, 139, DETAIL_SIZE, SECONDARY)
            + status(578, 133, motion)
            + label("journey in progress", 846, 139, DETAIL_SIZE, SECONDARY, align="right"))
    return svg(900, 166, "Journey in progress", "Neel Parmar, 2026. Journey in progress.", body)


def contact(name, width, x, finish):
    body = line(x, 1, finish, 1) + line(x, 70, finish, 70)
    body += label(name, x + 10, 45, EMPHASIS_SIZE, INK, 500)
    body += label("→", finish - 27, 46, 28, SECONDARY, align="right")
    return svg(width, 71, name, f"Contact Neel on {name}." if name != "email" else "Email Neel Parmar.",
               body)


def write_asset(relative, content):
    path = ROOT / "public/assets" / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8", newline="\n")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--current-year", type=int, default=2026)
    parser.add_argument("--static-only", action="store_true")
    options = parser.parse_args()
    chapters = {"hero": hero, "introduction": introduction, "toolkit": toolkit, "interests": interests,
                "progress": progress, "timeline": lambda motion: timeline(motion, options.current_year),
                "philosophy": philosophy, "footer": footer, "footer-status": footer_status}
    for name, render in chapters.items():
        write_asset(f"static/{name}.svg", render(False))
        if not options.static_only:
            write_asset(f"{name}.svg", render(True))
    for name, width, start, end in (("github", 300, 54, 300), ("linkedin", 450, 54, 432), ("email", 450, 18, 396)):
        artwork = contact(name, width, start, end)
        write_asset(f"static/contacts/{name}.svg", artwork)
        if not options.static_only:
            write_asset(f"contacts/{name}.svg", artwork)
    for name in ICONS:
        write_asset(f"icons/{name}.svg", svg(48, 48, name, f"{name} mark.", icon(name, 6, 6, 36, INK)))


if __name__ == "__main__":
    main()
