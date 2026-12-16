# 作者：DBAA-LCT｜生成表情目录与资源索引
"""Build the mini program catalog from the pinned Microsoft and CLDR archives."""

import argparse
import json
from itertools import groupby
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile


GROUPS = {
    'Smileys & Emotion': '表情',
    'People & Body': '人物',
    'Animals & Nature': '动物与自然',
    'Food & Drink': '食物与饮品',
    'Travel & Places': '旅行与地点',
    'Activities': '活动',
    'Objects': '物品',
    'Symbols': '符号',
    'Flags': '旗帜',
}
TONES = ['Default', 'Light', 'Medium-Light', 'Medium', 'Medium-Dark', 'Dark']


def key(glyph):
    return glyph.replace('\ufe0f', '')


def picker_emoji_bases():
    gallery = Path(__file__).resolve().parents[1] / 'miniprogram/components/emoji-picker/gallery.js'
    definition, _ = json.JSONDecoder().raw_decode(gallery.read_text(encoding='utf-8').split('const group = ', 1)[1])
    return {emoji_base(glyph) for glyph in definition['emoji'].split()}


def emoji_base(glyph):
    return key(glyph).translate(dict.fromkeys(range(0x1F3FB, 0x1F400)))


def read_assets(path, style):
    with ZipFile(path) as archive:
        files = {name.split('/assets/', 1)[1]: name for name in archive.namelist() if '/assets/' in name}
        metadata = {name.split('/')[0]: json.loads(archive.read(original))
                    for name, original in files.items() if name.endswith('/metadata.json')}
    entries = {}
    for path in files:
        parts = path.split('/')
        if not path.endswith('.png') or parts[-2] != style:
            continue
        record = metadata[parts[0]]
        variant = TONES.index(parts[1]) if len(parts) == 4 else 0
        codes = record['unicode']
        if variant:
            codes = (record['unicodeSkintones'][variant] if 'unicodeSkintones' in record
                     else f'{codes} {0x1F3FA + variant:x}')
        glyph = ''.join(chr(int(code, 16)) for code in codes.split())
        assert key(glyph) not in entries, path
        entries[key(glyph)] = (glyph, record, path, variant)
    return entries


def animation_path(path):
    return path.replace('/3D/', '/animated/').replace('_3d', '_animated')


def compact_static_path(path, folder, variant):
    if not path:
        return ''
    tone = TONES[variant] if path.count('/') == 3 else ''
    directory = f'{folder}/{tone}/3D/' if tone else f'{folder}/3D/'
    suffix = f'_{tone.lower()}' if tone else ''
    standard = f'{directory}{folder.lower().replace(" ", "_")}_3d{suffix}.png'
    if path == standard:
        return 2 if tone == 'Default' else 1
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('static_zip')
    parser.add_argument('animated_zip')
    parser.add_argument('annotations', nargs='+', help='CLDR Simplified Chinese annotation XML files')
    args = parser.parse_args()
    translations = {}
    for file in args.annotations:
        for node in ElementTree.parse(file).iterfind('.//annotation[@type="tts"]'):
            translations[key(node.attrib['cp'])] = node.text
    still = read_assets(args.static_zip, '3D')
    motion = read_assets(args.animated_zip, 'animated')
    allowed_bases = picker_emoji_bases()
    groups = {group: [] for group in GROUPS}
    for code, (glyph, record, source_path, variant) in (motion | still).items():
        if emoji_base(glyph) not in allowed_bases:
            continue
        path = source_path if code in still else ''
        base = key(record['glyph'])
        label = translations.get(code) or translations.get(base) or ''
        motion_path = motion[code][2] if code in motion else ''
        if path and motion_path == animation_path(path):
            motion_path = 1
        folder = source_path.split('/')[0]
        static_path = compact_static_path(path, folder, variant)
        groups[record['group']].append([glyph, label, folder, static_path, motion_path, variant])
    result = []
    for group, rows in groups.items():
        folders = []
        for folder, variants in groupby(sorted(rows, key=lambda row: (row[2], row[5])), key=lambda row: row[2]):
            folders.append([folder, [[glyph, label, still, motion, tone]
                                     for glyph, label, _, still, motion, tone in variants]])
        if folders:
            result.append([GROUPS[group], folders])
    target = Path(__file__).resolve().parents[1] / 'miniprogram/utils/fluent-emoji-catalog.js'
    payload = json.dumps(result, ensure_ascii=False, separators=(',', ':'))
    target.write_text('// 作者：DBAA-LCT｜由 scripts/generate-fluent-emoji-catalog.py 生成表情目录\nmodule.exports = '
                      + payload + '\n', encoding='utf-8')
    print(f'{len(still)} static, {len(motion)} animated, {target.stat().st_size:,} bytes')


if __name__ == '__main__':
    main()
