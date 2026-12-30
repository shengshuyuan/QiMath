# [INPUT]: 用 Blender 5 打开 CloudScout.blend 后执行。-- 后可指定输出路径。
# [OUTPUT]: js/sky-scout.js 保存六个可独立挂载的定点网格。
# [POS]: 从造型样件导出探险家头部。沿用 sky-meshes 的顶点格式。
# [PROTOCOL]: Update this header on change, then check AGENTS.md
import base64
import json
import re
import struct
import sys
from pathlib import Path

import bpy
import bmesh

# 以游戏距离可见的轮廓分配三角形。略去单根发丝、针脚和眼睫。
BUDGET = {
    '01 • Head sculpt': 2050, 'Auricle': 200, 'Nostril': 22,
    'Smile pocket': 130, 'Upper teeth': 68, 'Tongue': 72, 'Smile edge': 64,
    'Almond sclera': 220, 'Iris': 240, 'Pupil': 96, 'Catchlight': 40,
    'Upper lid': 96, 'Eyebrow': 96,
    'Nape volume': 115, 'Cap liner': 92, 'Crown volume': 90,
    'Six panels • crown': 860, 'Crown stud': 70, 'Bottom welt': 208,
    'Visor • curved bill': 334, 'Rolled peak': 116, 'French seam': 42,
    'Adjustable tab': 70, 'Buckle': 100, 'Pin': 16,
    'Wing cloud • patch': 174, 'North star • embroidery': 86
}
EYES = {'Almond sclera', 'Iris', 'Pupil', 'Catchlight', 'Upper lid'}
SMILE = {'Smile pocket', 'Upper teeth', 'Tongue', 'Smile edge'}
# 眼白、虹膜、瞳孔向前错开，避免降面后互相穿插。
DEPTH = {'Almond sclera': .012, 'Iris': .026, 'Pupil': .04, 'Catchlight': .06,
         'Upper lid': .032, 'Eyebrow': .014, 'Upper teeth': .012, 'Tongue': .018,
         'Nostril': .008, 'French seam': .008}

def prepare():
    objects = []
    for ob in list(bpy.context.scene.objects):
        if ob.type not in {'MESH', 'CURVE'}:
            continue
        name = re.sub(r'\.\d+$', '', ob.name)
        budget = BUDGET.get(name)
        if ob.active_material.name == 'Chestnut • ribbon':
            budget = 110 if name.startswith(('Fringe', 'Wind', 'Temple')) else 68
        if not budget:
            continue
        for mod in list(ob.modifiers):
            if mod.type in {'SUBSURF', 'BEVEL'}:
                ob.modifiers.remove(mod)
        if ob.type == 'CURVE':
            ob.data.bevel_resolution = 0
        else:
            b = bmesh.new()
            b.from_mesh(ob.data)
            bmesh.ops.remove_doubles(b, verts=list(b.verts), dist=.0001)
            b.to_mesh(ob.data)
            b.free()
        objects.append((ob, name, budget))
    # 先测实体厚度和曲线细分后的真实面数，再统一计算修改器。
    deps = bpy.context.evaluated_depsgraph_get()
    ratios = []
    for ob, name, budget in objects:
        mesh = ob.evaluated_get(deps).to_mesh()
        ratios.append(min(1, budget / max(1, len(mesh.loop_triangles))))
        ob.evaluated_get(deps).to_mesh_clear()
    for (ob, name, budget), ratio in zip(objects, ratios):
        if ratio < 1:
            mod = ob.modifiers.new('Game LOD', 'DECIMATE')
            mod.ratio = ratio
            mod.use_collapse_triangulate = True
    return objects

def part(ob, name, center):
    if name in EYES:
        return 'eye0Gloss' if center > 0 else 'eye1Gloss'
    if name in SMILE:
        return 'smile'
    if ob.users_collection[0].name[:2] in ('04','05'):
        return 'cap'
    return 'hair' if ob.users_collection[0].name.startswith('03') else 'face'

def color(ob, attr, vertex, name, z):
    rgb = attr.data[vertex.index].color if attr else ob.active_material.diffuse_color
    light = min(1.04, max(.78, .94 + z * .073))
    if name in EYES:
        light = 1
    if name == 'Six panels • crown' or name == 'Visor • curved bill':
        return (int(240*light), 28, 44)
    return tuple(round(255*min(1, max(0, channel)**(1/2.2)*light)) for channel in rgb[:3])

def export():
    parts = {}
    objects = prepare()
    deps = bpy.context.evaluated_depsgraph_get()
    for ob, name, _ in objects:
        obj = ob.evaluated_get(deps)
        geo = obj.to_mesh()
        mat = obj.matrix_world
        center = (mat @ geo.vertices[0].co).x
        key = part(ob, name, center)
        points, faces = parts.setdefault(key, ([], []))
        attr = geo.color_attributes.get('Paint')
        start = len(points)
        for vert in geo.vertices:
            x, y, z = mat @ vert.co
            # 把 Blender 的 -Y 前向映射到玩家 -Z 前向。统一缩放不改变脸型。
            position = (-x, z, y-DEPTH.get(name, 0))
            points.append((*[round(a*4210) for a in position], *color(ob, attr, vert, name, z)))
        for tri in geo.loop_triangles:
            faces.append(tuple(start+i for i in tri.vertices))
        obj.to_mesh_clear()
    assert set(parts) == {'face','hair','smile','cap','eye0Gloss','eye1Gloss'}
    result = {}
    for key, (pts, faces) in parts.items():
        raw = bytearray(struct.pack('<H', len(pts)))
        for p in pts:
            raw.extend(struct.pack('<hhhBBB', *p))
        for f in faces:
            raw.extend(struct.pack('<HHH', *f))
        result[key] = base64.b64encode(raw).decode()
        print(key, len(pts), len(faces))
    return result

destination = Path(__file__).resolve().parents[1]/'js/sky-scout.js'
if '--' in sys.argv:
    destination = Path(sys.argv[sys.argv.index('--')+1])
content = json.dumps(export(), indent=2, sort_keys=True)
destination.write_text("""/**
 * [INPUT]: tools/export-sky-scout.py 从 CloudScout.blend 导出。勿手改。
 * [OUTPUT]: MT.skyScoutParts 提供脸部、头发、笑口、帽子和双眼。
 * [POS]: sky-explorer.js 将头部装配到动作关节。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
window.MT.skyScoutParts = """ + content + ';\n', encoding='utf-8')
