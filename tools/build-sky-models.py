# [INPUT]: Blender 5 后台运行。-- 后传工作文件输出目录。
# [OUTPUT]: 生成带分色角、翼耳和下颌关节的 SkyCast.blend、样片和 js/sky-cast.js。
# [POS]: 构建期按关节合并网格。游戏使用 sky-meshes 的定点解码器。
# [PROTOCOL]: Update this header on change, then check AGENTS.md
import base64
import json
import struct
import sys
from math import atan2, cos, sin, pi, sqrt, copysign
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector as V

out = Path(sys.argv[sys.argv.index('--')+1])
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
parts = {}
gold, honey, cream, navy = 'ffc132', 'ef8020', 'fff2cb', '241c46'


def tint(hexcode, gain=1):
    return tuple(min(255, round(gain * v)) for v in bytes.fromhex(hexcode))


def part(key):
    global verts, faces, colors
    verts, faces, colors = parts[key] = ([], [], [])


def add(vertices, polygons, color):
    start = len(verts)
    verts.extend(vertices)
    faces.extend(tuple(start+i for i in f) for f in polygons)
    colors.extend([tint(color)] * len(vertices) if isinstance(color, str) else color)


def rows(lines, color, caps=True):
    n = len(lines[0])
    fs = []
    for j in range(len(lines)-1):
        for i in range(n):
            a, b = j*n+i, j*n+(i+1)%n
            fs.append((a, a+n, b+n, b))
    if caps:
        fs.extend([tuple(range(n)), tuple(range(n*len(lines)-1, n*(len(lines)-1)-1, -1))])
    add(sum(lines, []), fs, color)


# 以游戏的横、上、前为局部轴。较低指数产生圆角方形。
def oval(color, center, radii, angle=0, power=1, n=12):
    def curve(v):
        return copysign(abs(v)**power, v)
    rings, paint = [], []
    for j in range(n//2+1):
        b = (j/(n//2)-.5)*(pi-.004)
        ring = []
        for i in range(n):
            a = i*2*pi/n
            x = radii[0]*curve(cos(b)*cos(a))
            y = radii[1]*curve(sin(b))
            z = radii[2]*curve(cos(b)*sin(a))
            ring.append((center[0]+x*cos(angle)-y*sin(angle),
                         center[1]+x*sin(angle)+y*cos(angle), center[2]+z))
            paint.append(tint(color, .92+.13*sin(b)))
        rings.append(ring)
    rows(rings, paint)


def sweep(color, path, depth=1, sides=10):
    lines = []
    for i, (x, y, z, r) in enumerate(path):
        a, b = path[max(0, i-1)], path[min(len(path)-1, i+1)]
        dx, dy = b[0]-a[0], b[1]-a[1]
        l = sqrt(dx*dx+dy*dy)
        lines.append([(x+r*dy/l*cos(k*2*pi/sides), y-r*dx/l*cos(k*2*pi/sides),
                       z+r*depth*sin(k*2*pi/sides)) for k in range(sides)])
    rows(lines, color)


def band(color, profile, n=24):
    rows([[(r*cos(i*2*pi/n), y, r*sin(i*2*pi/n)) for i in range(n)]
          for y, r in profile], color)


# 面部的睫线、眼白、瞳孔、高光分层。左右共用网格。
part('lid')
oval('382046', (0,.015,-.018), (.229,.267,.118), n=16)
oval('fffaf4', (0,0,0), (.216,.247,.141), n=16)
part('irisGloss')
oval('44339a', (0,0,0), (.149,.184,.075), n=16)
oval('4a9cae', (0,-.061,.018), (.139,.116,.065), n=14)
oval('171330', (0,.018,.018), (.123,.145,.071), n=16)
oval('98eeff', (-.048,-.11,.05), (.048,.022,.014))
part('sparkGloss')
oval('ffffff', (0,0,0), (.055,.057,.028))
oval('ffffff', (-.087,-.099,0), (.021,.021,.013), n=8)
part('grin')
oval('451535', (0,0,0), (.284,.165,.062), power=.78, n=16)
oval('ff6786', (0,-.072,.05), (.162,.08,.029))
for s in [-1,1]:
    sweep(cream, [(s*.166,.15,.046,.052),(s*.163,.078,.073,.045),
                  (s*.147,.018,.08,.009)])
# 紫角兽的咬合线。口腔、下牙和下巴分别随颌骨开合。
part('bite')
oval('391439', (0,.01,-.048), (.725,.164,.111),power=.47,n=24)
oval('fe6786', (0,-.062,.063), (.231,.048,.024),power=.75,n=16)
part('jaw')
oval('ab6bff',(0,0,.245),(.819,.232,.489),power=.55,n=28)
oval('d997ff',(0,-.052,.646),(.55,.138,.097),power=.62,n=20)
for s in [-1,1]:
    for i in range(2):
        oval(cream,(s*(.253+i*.261),.205,.716-i*.023),(.082,.079+i*.035,.071),-.09*s,power=.61)
part('brow')
oval('412364',(0,0,0),(.253,.064,.075),power=.67,n=16)
oval('8544d0',(0,.024,.019),(.229,.038,.062),power=.7,n=12)
part('blockEye')
oval('582776',(0,0,-.01),(.275,.274,.126),power=.68,n=20)
oval('ffffec',(0,0,.019),(.245,.238,.143),power=.68,n=20)
part('pinion')
for i, col in enumerate(['fff6f2','cfb5ff','9576f3']):
    sweep(col, [(0,0,0,.09),(.28,.18-i*.13,0,.125-i*.01),
                (.51-i*.07,.36-i*.17,0,.082),(.68-i*.095,.56-i*.23,0,.008)], .64)
    sweep('fceaff',[(.22,.15-i*.13,.073,.022),(.46-i*.05,.32-i*.16,.057,.018),(.58-i*.075,.456-i*.20,.033,.004)],.7,6)
part('leaf')
oval('83dc39', (.25,.12,0), (.39,.146,.09), .48)
oval('e0fe72', (.26,.12,.082), (.26,.025,.016), .48)
part('mantle')
for i in range(3):
    sweep(['52205d','9c3278','e54272'][i], [(0,0,0,.09),(.39,.19-i*.16,0,.15),
          (.66-i*.094,.44-i*.23,0,.052),(.74-i*.09,.64-i*.29,0,.005)], .63)

palette = {
    'plum': ('9954ff','5d2db7','f5c0ff'),
    'mint': ('21cda5','0c8286','b2ffcd'),
    'amber': ('ff9c1b','d75524','ffeb89'),
    'king': ('ce3067','5c1a53','ff979c')
}
for key, (skin, shade, accent) in palette.items():
    king, mint = key=='king', key=='mint'
    part(key)
    if key=='plum':
        oval(skin,(0,1.173,-.005),(.897,.454,.697),power=.47,n=32)
        oval(shade,(0,.709,-.232),(.821,.53,.454),power=.54,n=24)
        for s in [-1,1]:
            for i in range(3):
                x=.105+i*.212
                oval('fff7df',(x*s,.758,.695-i*.016),(.085,.084+i*.021,.086),-.055*s,power=.56)
            oval('622eaa',(s*.091,.884,.694),(.044,.032,.016),.13*s)
    else:
        oval(skin, (0,.86,0), (.844,.721,.667), power=.62 if not mint else .85, n=24)
        oval(accent, (0,.402,.548), (.46,.224,.103), n=16)
    for s in [-1,1]:
        if key=='plum':
            oval('fc7d9c', (s*.684,.965,.625), (.105,.051,.056), s*.17)
            for i in range(2):
                oval('ffd1cb',(s*(.646+i*.055),.977+i*.014,.676),(.013,.018,.01),-.18*s,n=8)
        else:
            oval('ff8791', (s*.565,.827,.567), (.119,.068,.058), s*.19)
        for i in range(2):
            oval(accent, (s*(.61+i*.077),1.286-i*.102,.42), (.054-i*.012,)*3, n=8)
        if key=='plum':
            # 加宽角根，抬高角尖。分色带与外套使用同一条弧线。
            oval(shade,(s*.571,1.546,-.038),(.218,.115,.221))
            sweep('ffc26a',[(s*.57,1.535,-.046,.164),(s*.68,1.663,-.061,.14),(s*.733,1.737,-.065,.114)])
            sweep(cream,[(s*.724,1.717,-.062,.123),(s*.77,1.82,-.058,.098),
                         (s*.75,1.924,-.028,.054),(s*.677,1.99,.015,.008)])
            oval(gold,(s*.629,1.601,-.054),(.185,.041,.18),-s*.69)
        elif mint:
            oval(shade,(s*.656,1.381,0),(.22,.226,.173))
            oval('caff6f',(s*.664,1.407,.124),(.136,.151,.06))
        else:
            oval(shade,(s*.568,1.393,-.05),(.215,.2,.205))
            sweep(gold if king else cream, [(s*.57,1.419,-.05,.175),(s*.689,1.539,-.06,.156),
                  (s*.76,1.71,-.058,.103),(s*.737,1.843,-.032,.052),(s*.68,1.91,0,.009)])
            oval(honey if king else 'f5b776',(s*.633,1.505,-.05),(.182,.045,.18),-s*.66)
        if king:
            oval(navy,(s*.315,1.316,.59),(.284,.078,.076),s*.31,power=.65)
    if mint:
        for s in [-1,1]:
            oval('99ed36',(s*.192,1.774,0),(.315,.132,.14),s*.59)
            oval('e9ff87',(s*.192,1.77,.128),(.205,.026,.026),s*.59)
        oval('508c22',(0,1.603,0),(.058,.19,.054))
    elif king:
        band(gold,[(1.501,.39),(1.59,.467),(1.824,.526)])
        band(honey,[(1.545,.473),(1.614,.485)])
        for i in range(7):
            a = i*2*pi/7+pi/2
            x,z = .444*cos(a), .444*sin(a)
            sweep(gold,[(x,1.754,z,.171),(x*1.1,1.898,z*1.1,.108),(x*1.17,2.054,z*1.17,.026)])
            oval(cream,(x*1.17,2.056,z*1.17),(.058,)*3,n=8)
        oval('22efff',(0,1.754,.562),(.108,.135,.058),power=.64)
    else:
        for i in [-1,0,1]:
            oval(accent if i==0 else skin,(i*.135,1.565,-.01),(.114,.224-abs(i)*.06,.135),-.36-i*.36)
    part(key+'Arm')
    oval(shade,(0,-.065,0),(.193,.271,.204))
    if key=='plum':
        oval(skin,(0,-.151,.05),(.159,.341,.176),power=.79)
        oval('6432b2',(0,-.262,.094),(.184,.063,.19))
        oval('b177ff',(0,-.366,.117),(.19,.161,.192))
        oval('d7a1ff',(-.123,-.322,.221),(.078,.096,.081),n=10)
    else:
        oval(skin,(0,-.137,.061),(.212,.201,.21))
    for j in [-1,0,1]:
        oval(cream,(j*.1,-.468 if key=='plum' else -.248,.208-abs(j)*.035),(.044,.066,.054),.25*j,n=8)
    if king:
        oval(gold,(0,.107,0),(.302,.162,.299),power=.7)
        oval(honey,(0,.025,0),(.306,.035,.303))
        oval('ffe788',(0,.189,0),(.236,.119,.246))
    part(key+'Foot')
    oval(shade,(0,.032,.023),(.273,.169,.321),power=.75)
    for i in [-1,0,1]:
        oval(cream,(i*.128,.053,.301-abs(i)*.054),(.061,.059,.085),n=8)

# 颜色层由游戏传入选项色。宝箱盖以背面铰链为原点。
part('case')
oval('763629',(0,-.194,0),(.819,.385,.612),power=.19,n=24)
for y in [-.483,.128]:
    oval(gold,(0,y,0),(.841,.07,.631),power=.2,n=24)
for s in [-1,1]:
    oval(honey,(s*.589,-.182,0),(.081,.326,.653),power=.2,n=16)
    for y in [-.369,.02]:
        oval(cream,(s*.589,y,.65),(.044,)*3,n=8)
oval('ffe46a',(0,.154,0),(.69,.054,.5),power=.2)
part('caseTint')
oval('ffffff',(0,-.178,0),(.828,.218,.628),power=.22,n=20)
part('coverTint')
oval('ffffff',(0,.138,.59),(.81,.321,.618),power=.45,n=24)
part('cover')
for s in [-1,1]:
    oval(gold,(s*.589,.143,.59),(.09,.351,.642),power=.4,n=16)
oval(gold,(0,.045,1.232),(.22,.22,.076),pi/4,.35)
oval('673810',(0,.079,1.306),(.077,.076,.023))
oval('673810',(0,-.001,1.309),(.031,.079,.025),power=.3)
part('plinth')
band('27335a',[(-.245,.978),(-.16,1.184),(.21,1.184),(.265,1.076)])
for y in [-.128,.234]:
    band(gold,[(y-.045,1.19),(y,1.217),(y+.047,1.186)])
for j in range(12):
    a = j*pi/6
    oval('ffec98',(1.191*cos(a),.048,1.191*sin(a)),(.066,.091,.066),n=8)
for s in [-1,1]:
    for z in [-.277,.21]:
        add([(s*x,.408,z+d) for x,d in [(0,-.261),(.52,.102),(.52,.31),(0,-.04)]],[(0,1,2,3)],'ffffdc')
part('plinthTint')
band('ffffff',[(.257,1.09),(.34,1.08),(.4,.985)],32)
part('jewelTint')
band('ffffff',[(-.697,.025),(-.08,.655),(.074,.664),(.406,.391)],8)
part('jewel')
band(gold,[(-.106,.652),(-.058,.68),(-.015,.67)],8)
oval('ffffef',(.242,.244,.485),(.064,.163,.035),-.29,n=8)
oval('ffffff',(.242,.244,.49),(.129,.039,.036),-.29,n=8)

# 将正二十面体截角成足球，五边形和六边形沿球面鼓起。
part('ball')
oval('343353',(0,0,0),(.402,)*3,n=20)
bm = bmesh.new()
bmesh.ops.create_icosphere(bm,subdivisions=1,radius=1)
def panel(points, color):
    mid = sum(points, V())/len(points)
    axis = mid.normalized()
    tangent = (points[0]-mid).normalized()
    across = axis.cross(tangent)
    points.sort(key=lambda v: atan2(v.dot(across),v.dot(tangent)))
    rows([[tuple(mid.lerp(v,w).normalized()*r) for v in points]
          for w,r in [(.987,.408),(.92,.417),(.57,.421),(.13,.424)]], color)
for v in bm.verts:
    panel([v.co.lerp(e.other_vert(v).co,1/3) for e in v.link_edges], '151b35')
for f in bm.faces:
    panel([v.co.lerp(w.co,1/3) for v in f.verts for w in f.verts if v!=w],'fffdfa')
bm.free()

# Blender 统一法线，导出与视图共用同一份顶点数据。
data, meshes = {}, {}
mat = bpy.data.materials.new('糖果釉')
mat.use_nodes = True
nt = mat.node_tree
paint = nt.nodes.new('ShaderNodeVertexColor')
paint.layer_name = 'Paint'
shader = nt.nodes.get('Principled BSDF')
nt.links.new(paint.outputs[0], shader.inputs['Base Color'])
shader.inputs['Roughness'].default_value = .39
for name,(vs,fs,cs) in parts.items():
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x,-z,y) for x,y,z in vs],[],fs)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    # 样片展示一组选项色，游戏端按题目实时着色。
    if name.endswith('Tint'):
        enamel = mat.copy()
        nodes = enamel.node_tree
        color = 'eb4756' if name in ('caseTint','coverTint') else '45dfb0' if name=='plinthTint' else '905bff'
        base = nodes.nodes.get('Principled BSDF').inputs['Base Color']
        nodes.links.remove(base.links[0])
        base.default_value = tuple((k/255)**2.2 for k in tint(color))+(1,)
        mesh.materials.append(enamel)
    else:
        mesh.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = name!='jewelTint'
    attr = mesh.color_attributes.new(name='Paint',type='FLOAT_COLOR',domain='POINT')
    raw = bytearray(struct.pack('<H',len(vs)))
    for i, (v,c) in enumerate(zip(vs,cs)):
        attr.data[i].color = tuple((n/255)**2.2 for n in c)+(1,)
        raw.extend(struct.pack('<hhhBBB',*[round(k*10000) for k in v],*c))
    for tri in mesh.loop_triangles:
        raw.extend(struct.pack('<HHH',*tri.vertices))
    data[name] = base64.b64encode(raw).decode()
    meshes[name] = mesh

target = Path(__file__).resolve().parents[1]/'js/sky-cast.js'
target.write_text("""/**
 * [INPUT]: tools/build-sky-models.py 使用 Blender 生成。勿手改。
 * [OUTPUT]: MT.skyCastParts 提供怪物眼眶、翼耳、分色角、下颌、四肢与关卡道具网格。
 * [POS]: sky-meshes.js 负责解码，sky-art.js 组装道具。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
window.MT.skyCastParts = """+json.dumps(data,indent=2)+';\n')

def place(name,x,y,z,mirror=1,angle=0):
    o = bpy.data.objects.new(name,meshes[name])
    group.objects.link(o)
    o.location = (origin+x,-z,y)
    o.scale.x = mirror
    o.rotation_euler.y = -angle
    return o

def collection(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c

for i,key in enumerate(palette):
    group = collection(key)
    origin = (i-1.5)*2.99
    place(key,0,0,0)
    block = key=='plum'
    if block:
        place('jaw',0,.391,0)
        place('bite',0,.67,.645)
    else:
        place('grin',0,.67,.672)
    for s in [-1,1]:
        x = s*.303
        y = 1.191 if block else 1.059
        if block:
            place('brow',x,1.46,.782,1,s*.235)
        place('blockEye' if block else 'lid',x,y,.638)
        place('irisGloss',x,y,.762)
        place('sparkGloss',x+.05,y+.067,.837)
        place(key+'Foot',s*.386,.14,.17)
        place(key+'Arm',s*(.937 if key=='king' else .811),.73,.135,s,s*.39)
        place({'king':'mantle','mint':'leaf'}.get(key,'pinion'),s*.633,1,-.124,s)
group = collection('道具')
origin = 0
for piece in ['case','caseTint','cover','coverTint']:
    cover = piece.startswith('cover')
    place(piece,-4.48,-1.35+(.19 if cover else 0),-.59 if cover else 0)
for piece in ['plinth','plinthTint']:
    place(piece,-1.495,-1.59,0)
for piece in ['jewel','jewelTint']:
    place(piece,1.49,-1.2,0)
place('ball',4.48,-1.44,0)
group = collection('摄影棚')
scene.world = bpy.data.worlds.new('海天蓝')
scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs[0].default_value = (.038,.093,.213,1)
scene.view_settings.look = 'AgX - Medium High Contrast'
for pos,energy in [((-4,-5,7),715),((4,-4,3),425),((1,3,6),1350)]:
    light = bpy.data.lights.new('柔光','AREA')
    light.energy, light.size = energy, 5
    o = bpy.data.objects.new('柔光',light)
    group.objects.link(o)
    o.location = pos
    o.rotation_euler = (-V(pos)).to_track_quat('-Z','Y').to_euler()
cam = bpy.data.objects.new('预览',bpy.data.cameras.new('预览'))
scene.camera = cam
group.objects.link(cam)
cam.data.type, cam.data.ortho_scale = 'ORTHO', 12.4
cam.location = (0,-15,4.4)
cam.rotation_euler = (-V(cam.location)).to_track_quat('-Z','Y').to_euler()
scene.render.engine = 'CYCLES'
scene.cycles.samples = 10
scene.render.resolution_x,scene.render.resolution_y = 1600,636
scene.render.resolution_percentage = 100
scene.render.filepath = str(out/'SkyCast.png')
bpy.ops.wm.save_as_mainfile(filepath=str(out/'SkyCast.blend'))
bpy.ops.render.render(write_still=True)
