# 바람결 짐 16종 Blender 모델링 (PRD 3.3)
# 실행: blender -b --factory-startup -noaudio --python tools/blender/cargo_models.py -- [출력디렉터리] [id,id,...]
# 좌표 규약: 그립이 원점, 본체는 +Z(위), 앞면은 -Y. glTF 익스포트(Y-up)에서
# three 기준 +Y 위 / +Z 앞이 된다. 크기는 기존 절차 메시와 같은 스케일이라
# HeldCargo의 손/줄 오프셋을 그대로 쓴다.
# 기법: 라테(스핀) 프로파일, 아웃라인 압출+베벨, 커브 튜브, 정점 변형(테이퍼·
# 리브·주름), 버텍스컬러 그라데이션, 절차 텍스처(나무결·짜임·자루·짚·볼링 스월).
import bpy
import math
import os
import random
import sys
from mathutils import Vector, Matrix

random.seed(20270102)


def srgb(hexcode):
    h = hexcode.lstrip('#')
    rgb = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb)


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


# ---------- 절차 텍스처 (Blender 이미지로 굽고 GLB에 임베드) ----------
def make_texture(name, size, fn):
    img = bpy.data.images.new(name, size, size, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    px = [0.0] * (size * size * 4)
    for y in range(size):
        v = y / (size - 1)
        for x in range(size):
            u = x / (size - 1)
            r, g, b = fn(u, v)
            i = (y * size + x) * 4
            px[i:i + 4] = (r, g, b, 1.0)
    img.pixels = px
    img.update()
    img.pack()
    return img


def tex_wood(u, v):
    grain = 0.5 + 0.5 * math.sin((u * 13 + math.sin(v * 7.0) * 0.30 + math.sin(v * 19 + u * 4) * 0.10) * math.pi)
    base = mix(srgb('#c99a5b'), srgb('#e3bc82'), grain)
    knot = math.exp(-(((u - 0.68) * 3.2) ** 2 + ((v - 0.42) * 5.0) ** 2) * 6)
    return mix(base, srgb('#8a5a2e'), knot * 0.55)


def tex_weave(u, v):
    cx, cy = int(u * 12) % 2, int(v * 8) % 2
    over = (cx + cy) % 2 == 0
    shade = 0.82 + 0.18 * math.sin((u * 12 if over else v * 8) * math.pi)
    base = srgb('#c98f4a') if over else srgb('#9c6c33')
    return tuple(c * shade for c in base)


def tex_burlap(u, v):
    weave = 0.86 + 0.14 * math.sin(u * 220) * math.sin(v * 220)
    stain = 0.92 + 0.08 * math.sin(u * 7 + v * 5)
    return tuple(c * weave * stain for c in srgb('#d8b078'))


def tex_straw(u, v):
    strand = 0.5 + 0.5 * math.sin(u * 340 + math.sin(v * 9) * 2.0)
    return mix(srgb('#c39f3f'), srgb('#ecd084'), strand)


def tex_bowling(u, v):
    # 어두운 보라 바탕에 청록·분홍 마블 스월
    swirl = math.sin((u * 3.0 + v * 1.6 + 0.55 * math.sin(v * 12.0 + u * 5.0)) * math.pi * 2)
    swirl2 = math.sin((u * 1.7 - v * 2.3 + 0.4 * math.sin(u * 9.0)) * math.pi * 2)
    base = srgb('#241a3d')
    if swirl > 0.80:
        base = mix(base, srgb('#22b8a6'), min(1, (swirl - 0.78) * 2.8))
    if swirl2 > 0.86:
        base = mix(base, srgb('#7a3fd6'), min(1, (swirl2 - 0.86) * 3.4))
    sparkle = 0.96 + 0.04 * math.sin(u * 700) * math.sin(v * 700)
    return tuple(c * sparkle for c in base)


def tex_woodv(u, v):
    # 결이 v(길이) 방향으로 흐르는 나무결 (기타 몸통용)
    grain = 0.5 + 0.5 * math.sin((u * 15 + math.sin(v * 5.0 + u * 6.0) * 0.35) * math.pi)
    base = mix(srgb('#d69a55'), srgb('#f0c890'), grain ** 1.4)
    streak = 0.94 + 0.06 * math.sin(v * 90 + u * 40)
    return tuple(c * streak for c in base)


def tex_weave2(u, v):
    cx, cy = int(u * 16) % 2, int(v * 10) % 2
    over = (cx + cy) % 2 == 0
    # 가닥마다 원통형 음영: 셀 안 위치로 밝기 곡선
    fu = (u * 16) % 1.0
    fv = (v * 10) % 1.0
    shade = 0.62 + 0.55 * math.sin((fu if over else fv) * math.pi)
    base = srgb('#e8b96e') if over else srgb('#a87436')
    return tuple(min(1.0, c * shade) for c in base)


def tex_straw2(u, v):
    strand = 0.5 + 0.5 * math.sin(u * 230 + math.sin(v * 14) * 3.0)
    base = mix(srgb('#d9ae4e'), srgb('#f6e2a0'), strand)
    band = 0.92 + 0.08 * math.sin(v * 60)
    return tuple(c * band for c in base)


def tex_tuna(u, v):
    # u: 0=등(강청) .. 1=배(은백), 옆줄 금빛, 서리 얼룩
    if u < 0.42:
        c = mix(srgb('#1d4e6e'), srgb('#3d7ca3'), u / 0.42)
    elif u < 0.58:
        c = mix(srgb('#3d7ca3'), srgb('#b9d4de'), (u - 0.42) / 0.16)
    else:
        c = mix(srgb('#dfeef2'), srgb('#f4fafc'), (u - 0.58) / 0.42)
    stripe = math.exp(-((u - 0.50) ** 2) / 0.0012)
    c = mix(c, srgb('#d9b84a'), stripe * 0.55)
    scales = 0.96 + 0.04 * math.sin((u * 30 + v * 46) * math.pi)
    frost = math.sin(u * 90 + v * 130) * math.sin(v * 210 - u * 60)
    if frost > 0.62:
        c = mix(c, srgb('#ffffff'), min(0.8, (frost - 0.62) * 2.2))
    return tuple(min(1.0, x * scales) for x in c)


def tex_nonstick(u, v):
    sp = math.sin(u * 640) * math.sin(v * 640)
    base = srgb('#707b87')
    if sp > 0.86:
        base = mix(base, srgb('#9fb2c0'), 0.7)
    return base


def tex_paper(u, v):
    return tuple(c * (0.94 + 0.06 * math.sin(u * 160) * math.sin(v * 160)) for c in srgb('#f2e4c8'))


TEXTURES = {}


def texture(kind):
    if kind not in TEXTURES:
        fn = {'wood': tex_wood, 'weave': tex_weave, 'burlap': tex_burlap,
              'straw': tex_straw, 'bowling': tex_bowling, 'paper': tex_paper,
              'woodv': tex_woodv, 'weave2': tex_weave2, 'straw2': tex_straw2,
              'tuna': tex_tuna, 'nonstick': tex_nonstick}[kind]
        TEXTURES[kind] = make_texture('tex_' + kind, 192 if kind in ('woodv','weave2','straw2','tuna','nonstick','bowling') else 256, fn)
    return TEXTURES[kind]


# ---------- 재질 ----------
MATS = {}


def mat(name, hexcode, rough=0.6, metal=0.0, alpha=1.0, coat=0.0, tex=None,
        vcol=False, double=False, emission=None):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    base = srgb(hexcode)
    bsdf.inputs['Base Color'].default_value = (*base, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'DITHERED'
    if coat:
        bsdf.inputs['Coat Weight'].default_value = coat
        bsdf.inputs['Coat Roughness'].default_value = 0.25
    if emission:
        bsdf.inputs['Emission Color'].default_value = (*srgb(emission), 1)
        bsdf.inputs['Emission Strength'].default_value = 0.35
    if tex or vcol:
        if tex:
            node = m.node_tree.nodes.new('ShaderNodeTexImage')
            node.image = texture(tex)
            node.extension = 'REPEAT'
            src = node.outputs['Color']
        else:
            node = m.node_tree.nodes.new('ShaderNodeVertexColor')
            node.layer_name = 'Col'
            src = node.outputs['Color']
        if hexcode != '#ffffff':
            mixn = m.node_tree.nodes.new('ShaderNodeMix')
            mixn.data_type = 'RGBA'
            mixn.blend_type = 'MULTIPLY'
            mixn.inputs[0].default_value = 1.0
            mixn.inputs[6].default_value = (*base, 1)
            m.node_tree.links.new(src, mixn.inputs[7])
            src = mixn.outputs[2]
        m.node_tree.links.new(src, bsdf.inputs['Base Color'])
    if double:
        m.use_backface_culling = False
    MATS[name] = m
    return m


# ---------- 메시 빌더 ----------
def finish_obj(name, mesh, mats, loc, rot, scale, smooth=True):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for m in mats:
        mesh.materials.append(m)
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = scale
    return obj


def make_obj(name, verts, faces, mats, face_mats=None, uvs=None, vcols=None,
             loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), smooth=True, bevel=0.0):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    if face_mats:
        for poly, mi in zip(mesh.polygons, face_mats):
            poly.material_index = mi
    if uvs and any(n.type == 'TEX_IMAGE' for m in mats for n in m.node_tree.nodes):
        layer = mesh.uv_layers.new(name='UVMap')
        for loop in mesh.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
    if vcols:
        attr = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
        for i, c in enumerate(vcols):
            attr.data[i].color = (*c, 1.0)
        mesh.color_attributes.active_color = attr
    obj = finish_obj(name, mesh, mats, loc, rot, scale, smooth)
    if bevel:
        mod = obj.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 3
        mod.limit_method = 'ANGLE'
        mod.angle_limit = math.radians(38)
    return obj


def lathe(name, profile, mats, seg=36, band_mats=None, radial_fn=None, vcol_fn=None,
          uv_repeat=(1.0, 1.0), loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), smooth=True):
    """프로파일 (r,z) 목록을 Z축으로 스핀. band_mats는 프로파일 구간별 재질 인덱스."""
    verts, uvs, vcols, faces, face_mats = [], [], [], [], []
    vlen = [0.0]
    for i in range(1, len(profile)):
        vlen.append(vlen[-1] + math.hypot(profile[i][0] - profile[i - 1][0],
                                          profile[i][1] - profile[i - 1][1]))
    for pi, (r, z) in enumerate(profile):
        for si in range(seg + 1):
            th = si / seg * math.pi * 2
            rr = max(r, 0.0001)
            if radial_fn:
                rr *= radial_fn(th, z, r)
            x, y = math.cos(th) * rr, math.sin(th) * rr
            verts.append((x, y, z))
            uvs.append((si / seg * uv_repeat[0], vlen[pi] * uv_repeat[1]))
            if vcol_fn:
                vcols.append(vcol_fn(th, z, r, x, y))
    ring = seg + 1
    for pi in range(len(profile) - 1):
        for si in range(seg):
            a = pi * ring + si
            faces.append((a, a + 1, a + ring + 1, a + ring))
            face_mats.append(band_mats[pi] if band_mats else 0)
    return make_obj(name, verts, faces, mats, face_mats, uvs, vcols or None,
                    loc, rot, scale, smooth)


def ellipsoid(name, radii, mats, loc=(0, 0, 0), rot=(0, 0, 0), seg=36, rings=24,
              deform=None, vcol_fn=None, smooth=True, uv_repeat=(1.0, 1.0)):
    verts, uvs, vcols, faces = [], [], [], []
    for ri in range(rings + 1):
        phi = ri / rings * math.pi  # 0=위
        for si in range(seg + 1):
            th = si / seg * math.pi * 2
            p = Vector((math.sin(phi) * math.cos(th) * radii[0],
                        math.sin(phi) * math.sin(th) * radii[1],
                        math.cos(phi) * radii[2]))
            if deform:
                p = deform(p, th, phi)
            verts.append(tuple(p))
            uvs.append((si / seg * uv_repeat[0], ri / rings * uv_repeat[1]))
            if vcol_fn:
                vcols.append(vcol_fn(p, th, phi))
    ring = seg + 1
    for ri in range(rings):
        for si in range(seg):
            a = ri * ring + si
            faces.append((a, a + ring, a + ring + 1, a + 1))
    return make_obj(name, verts, faces, mats, None, uvs, vcols or None,
                    loc, rot, (1, 1, 1), smooth)


def catmull(points, samples=6, closed=False):
    pts = [Vector((x, z)) for x, z in points]
    out = []
    n = len(pts)
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        p0 = pts[(i - 1) % n] if closed or i > 0 else pts[0] * 2 - pts[1]
        p1, p2 = pts[i % n], pts[(i + 1) % n]
        p3 = pts[(i + 2) % n] if closed or i + 2 < n else pts[-1] * 2 - pts[-2]
        for s in range(samples):
            t = s / samples
            out.append(tuple(0.5 * ((2 * p1) + (-p0 + p2) * t +
                                    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
                                    (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)))
    if not closed:
        out.append(points[-1])
    return out


def extrude(name, outline, depth, mats, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.012,
            vcol_fn=None, uv_scale=1.0):
    """(x,z) 아웃라인을 Y 방향으로 압출. 앞면은 -Y."""
    n = len(outline)
    verts, uvs, vcols = [], [], []
    for y in (-depth / 2, depth / 2):
        for x, z in outline:
            verts.append((x, y, z))
            uvs.append((x * uv_scale + 0.5, z * uv_scale + 0.5))
            if vcol_fn:
                vcols.append(vcol_fn(x, y, z))
    # 아웃라인은 (x,z) 평면에서 CCW. 앞면(-Y)이 그 순서 그대로다.
    faces = [tuple(range(n)), tuple(reversed(range(n, 2 * n)))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, n + i, n + j, j))
    return make_obj(name, verts, faces, mats, None, uvs, vcols or None,
                    loc, rot, (1, 1, 1), True, bevel)


def tube(name, points, radius, mats, loc=(0, 0, 0), rot=(0, 0, 0), radii=None,
         resolution=7, bevel_res=2):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.resolution_u = resolution
    curve.bevel_depth = radius
    curve.bevel_resolution = bevel_res
    curve.fill_mode = 'FULL'
    spline = curve.splines.new('BEZIER')
    spline.bezier_points.add(len(points) - 1)
    for i, p in enumerate(points):
        bp = spline.bezier_points[i]
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
        if radii:
            bp.radius = radii[i]
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    for m in mats:
        curve.materials.append(m)
    obj.location = loc
    obj.rotation_euler = rot
    # 커브를 메시로 확정 (glTF 노드/이름 유지)
    deps = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
    mesh_obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(mesh_obj)
    for m in mats:
        if m.name not in mesh.materials:
            mesh.materials.append(m)
    for p in mesh.polygons:
        p.use_smooth = True
    mesh_obj.location = loc
    mesh_obj.rotation_euler = rot
    bpy.data.objects.remove(obj)
    return mesh_obj


def torus(name, major, minor, mats, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1),
          seg=34, ring_seg=14):
    verts, uvs, faces = [], [], []
    for i in range(seg + 1):
        th = i / seg * math.pi * 2
        for j in range(ring_seg + 1):
            ph = j / ring_seg * math.pi * 2
            r = major + minor * math.cos(ph)
            verts.append((r * math.cos(th), r * math.sin(th), minor * math.sin(ph)))
            uvs.append((i / seg * 6, j / ring_seg))
    ring = ring_seg + 1
    for i in range(seg):
        for j in range(ring_seg):
            a = i * ring + j
            faces.append((a, a + ring, a + ring + 1, a + 1))
    return make_obj(name, verts, faces, mats, None, uvs, None, loc, rot, scale)


def rounded_box(name, size, mats, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.02):
    x, y, z = (s / 2 for s in size)
    verts = [(sx * x, sy * y, sz * z) for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    uvs = [(0, 0), (1, 0), (1, 1), (0, 1)] * 2
    return make_obj(name, verts, faces, mats, None, uvs, None, loc, rot, (1, 1, 1), True, bevel)


def reset_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    for block in (bpy.data.meshes, bpy.data.curves, bpy.data.cameras, bpy.data.lights):
        for item in list(block):
            block.remove(item)


# ---------- 짐별 모델링 ----------

def build_pan():
    # 디스크 면이 앞(-Y)을 보게 세운다: 손잡이 축(Z)과 팬 면이 한 평면.
    # 옆에서 보면 검은 판때기가 되던 기존 방향의 근본 수정.
    steel = mat('pan_steel2', '#aeb9c4', rough=0.30, metal=0.62)
    dark = mat('pan_handle_m', '#4a545f', rough=0.42, metal=0.5)
    inner = mat('pan_inner', '#ffffff', rough=0.55, metal=0.0, tex='nonstick')
    # 프로파일: 바깥 바닥→벽→림 롤→안쪽 벽→안쪽 바닥. rot X 90도로 눕혀 세움.
    profile = [(0.001, 0.44), (0.20, 0.44), (0.27, 0.45), (0.325, 0.49), (0.36, 0.545),
               (0.378, 0.585), (0.38, 0.605), (0.365, 0.615), (0.345, 0.59),
               (0.325, 0.545), (0.285, 0.515), (0.20, 0.50), (0.001, 0.50)]
    bands = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1]
    lathe('pan_body', profile, [steel, inner], seg=48, band_mats=bands,
          loc=(0, 0.525, 0.82), rot=(math.pi / 2, 0, 0), uv_repeat=(4.0, 2.0))
    torus('pan_rim_ring', 0.372, 0.016, [steel], loc=(0, -0.085, 0.82), rot=(math.pi / 2, 0, 0), seg=48, ring_seg=10)
    # 손잡이: 넓고 두꺼운 테이퍼, 팬 아래 림(z=0.44)까지 닿는다
    outline = catmull([(-0.045, -0.06), (-0.052, 0.16), (-0.048, 0.34), (-0.062, 0.50),
                       (0.062, 0.50), (0.048, 0.34), (0.052, 0.16), (0.045, -0.06)], 5, closed=True)
    extrude('pan_handle', outline, 0.045, [dark], bevel=0.016)
    # 걸이 구멍: 어두운 인셋 + 스틸 림 (양면)
    for sy in (-1, 1):
        lathe('pan_hole', [(0.001, 0.0), (0.024, 0.0), (0.026, 0.012)], [mat('pan_hole_m', '#14181d', rough=0.7)],
              seg=20, loc=(0, sy * 0.024, 0.015), rot=(sy * math.pi / 2, 0, 0))
    torus('pan_hole_rim', 0.027, 0.008, [steel], loc=(0, 0, 0.015), rot=(math.pi / 2, 0, 0), seg=24, ring_seg=10)
    # 리벳 3개: 팬 안쪽 면에 박힌 형태
    for x, z in [(-0.055, 0.52), (0.055, 0.52), (0.0, 0.60)]:
        ellipsoid('pan_rivet', (0.024, 0.014, 0.024), [steel], loc=(x, -0.028, z), seg=16, rings=10)


def build_bat():
    wood = mat('bat_wood2', '#ffffff', rough=0.44, tex='wood', coat=0.35)
    leather = mat('bat_grip2', '#2e2118', rough=0.9)
    leather2 = mat('bat_grip3', '#4a3421', rough=0.9)
    red = mat('bat_band2', '#c23b2e', rough=0.42, coat=0.45)
    cream = mat('bat_logo', '#f2e2c0', rough=0.5)
    # 노브→얇은 손잡이→점진 팽창→굵은 배럴→둥근 끝. 배럴 반경 0.118로 실루엣 확보.
    profile = [(0.001, -0.02), (0.058, -0.02), (0.066, 0.005), (0.058, 0.035), (0.041, 0.07),
               (0.038, 0.34), (0.044, 0.55), (0.062, 0.78), (0.088, 0.98), (0.108, 1.12),
               (0.117, 1.24), (0.112, 1.33), (0.088, 1.40), (0.045, 1.445), (0.001, 1.455)]
    lathe('bat_body', profile, [wood], seg=44, uv_repeat=(2.0, 2.2))
    # 그립 테이프: 나선 링 적층으로 감긴 결이 읽히게
    for i in range(7):
        z = 0.075 + i * 0.048
        torus('bat_grip_ring', 0.0405, 0.0075, [leather if i % 2 else leather2],
              loc=(0, 0, z), rot=(0.10, 0, 0), seg=30, ring_seg=8)
    torus('bat_grip_top', 0.043, 0.011, [red], loc=(0, 0, 0.43), seg=30, ring_seg=8)
    # 배럴 밴드 + 브랜드 타원 (양면)
    torus('bat_red_ring', 0.104, 0.013, [red], loc=(0, 0, 1.08), seg=44, ring_seg=10)
    torus('bat_cream_ring', 0.097, 0.008, [cream], loc=(0, 0, 1.015), seg=44, ring_seg=8)
    for sy in (-1, 1):
        ellipsoid('bat_logo_oval', (0.052, 0.014, 0.085), [cream],
                  loc=(0, sy * 0.108, 1.24), seg=20, rings=12)
        ellipsoid('bat_logo_stripe', (0.034, 0.010, 0.016), [red], loc=(0, sy * 0.118, 1.24), seg=14, rings=10)


def build_tuna():
    # 옆모습 실루엣이 앞(-Y)을 본다: 등=-X, 배=+X, 머리=+Z, 꼬리=그립.
    # 배 쪽 정면이라 물고기로 안 읽히던 기존 방향의 근본 수정.
    body_m = mat('tuna_body2', '#ffffff', rough=0.30, tex='tuna', coat=0.55)
    fin_m = mat('tuna_fin2', '#1d4e6e', rough=0.42, double=True)
    fin_y = mat('tuna_fin_y2', '#e8b13c', rough=0.5, double=True)
    eye_m = mat('eye_black', '#10151c', rough=0.15, coat=0.8)
    frost = mat('frost', '#f2fafc', rough=0.92)
    outline = catmull([(0.03, 1.30), (-0.08, 1.25), (-0.18, 1.08), (-0.235, 0.84),
                       (-0.22, 0.60), (-0.15, 0.40), (-0.06, 0.26), (-0.045, 0.19),
                       (0.05, 0.19), (0.13, 0.32), (0.205, 0.52), (0.23, 0.74),
                       (0.205, 0.96), (0.14, 1.14), (0.09, 1.23)], 6, closed=True)
    extrude('tuna_body', outline, 0.19, [body_m], bevel=0.072, uv_scale=2.15)
    # 꼬리지느러미: 깊게 갈라진 초승달 포크, 그립 아래로 확실히 뻗는다
    tail = catmull([(-0.05, 0.24), (-0.16, 0.16), (-0.31, 0.10), (-0.345, -0.02),
                    (-0.24, -0.045), (-0.10, 0.045), (0.0, 0.075), (0.10, 0.045),
                    (0.24, -0.045), (0.345, -0.02), (0.31, 0.10), (0.16, 0.16), (0.05, 0.24)],
                   4, closed=True)
    extrude('tuna_tail', tail, 0.055, [fin_m], bevel=0.018)
    # 꼬리자루 용골(keel) 양면
    for sy in (-1, 1):
        ellipsoid('tuna_keel', (0.09, 0.018, 0.035), [fin_m], loc=(0, sy * 0.075, 0.22), seg=16, rings=10)
    # 등지느러미(등쪽 -X로 돌출) + 제2등/뒷지느러미
    dorsal = catmull([(-0.20, 0.98), (-0.33, 0.86), (-0.345, 0.70), (-0.24, 0.62), (-0.215, 0.80)],
                     5, closed=True)
    extrude('tuna_dorsal', dorsal, 0.04, [fin_m], bevel=0.012)
    for sx, z0 in [(-1, 0.40), (1, 0.40)]:
        fin = catmull([(sx * 0.13, z0 + 0.10), (sx * 0.24, z0 + 0.02), (sx * 0.13, z0 - 0.06)],
                      4, closed=True)
        extrude('tuna_fin2nd', fin, 0.035, [fin_m], bevel=0.010)
    # 노란 지느러미줄(finlet) 4쌍: 참치 시그니처
    for i in range(4):
        z = 0.335 - i * 0.038
        for sx in (-1, 1):
            x = sx * (0.105 - i * 0.016)
            ellipsoid('tuna_finlet', (0.035, 0.014, 0.020), [fin_y], loc=(x, 0, z),
                      rot=(0, 0, sx * 0.7), seg=12, rings=8)
    # 가슴지느러미 양면 + 눈 + 아가미선 + 입
    for sy in (-1, 1):
        fin = catmull([(0.0, 0.0), (0.10, -0.04), (0.155, -0.14), (0.12, -0.18), (0.02, -0.10)],
                      5, closed=True)
        extrude('tuna_pectoral', fin, 0.028, [fin_m], loc=(0.02, sy * 0.125, 0.92),
                rot=(sy * 0.35, 0, -0.25), bevel=0.009)
        ellipsoid('tuna_eye', (0.042, 0.024, 0.042), [eye_m], loc=(-0.015, sy * 0.118, 1.13), seg=18, rings=12)
        ellipsoid('tuna_eye_glint', (0.011, 0.008, 0.011), [frost], loc=(-0.025, sy * 0.134, 1.15), seg=10, rings=8)
        tube('tuna_gill', [(-0.10, sy * 0.128, 1.18), (0.02, sy * 0.138, 1.02), (0.06, sy * 0.13, 0.86)],
             0.009, [mat('tuna_gill_m', '#2a5a78', rough=0.5)], resolution=8, bevel_res=1)
        tube('tuna_mouth', [(0.045, sy * 0.10, 1.285), (0.085, sy * 0.115, 1.22), (0.10, sy * 0.12, 1.16)],
             0.008, [mat('tuna_mouth_m', '#274b5e', rough=0.5)], resolution=6, bevel_res=1)

def build_watermelon():
    skin = mat('melon_skin', '#ffffff', rough=0.38, vcol=True, coat=0.45)
    stem_m = mat('melon_stem', '#4a6b2f', rough=0.8)

    def vcol(p, th, phi):
        stripe = 0.5 + 0.5 * math.sin(th * 9 + math.sin(phi * 3.0) * 0.7)
        dark = stripe > 0.58
        c = srgb('#1e5c2e') if dark else srgb('#47a854')
        edge = abs(stripe - 0.58)
        if edge < 0.08:
            c = mix(c, srgb('#8fd07a'), (0.08 - edge) * 4)
        return c

    def deform(p, th, phi):
        rib = 1 + 0.012 * math.sin(th * 9 + math.sin(phi * 3.0) * 0.7)
        p.x *= rib
        p.y *= rib
        return p

    ellipsoid('melon_body', (0.345, 0.345, 0.40), [skin], loc=(0, 0, 0.38),
              seg=48, rings=28, deform=deform, vcol_fn=vcol)
    tube('melon_stem', [(0, 0, 0.76), (0.03, 0.01, 0.86), (0.09, 0.02, 0.90), (0.15, 0.03, 0.88)],
         0.026, [stem_m], radii=[1.25, 1.0, 0.75, 0.5])
    ellipsoid('melon_blossom', (0.045, 0.045, 0.02), [mat('melon_end', '#2c4a24', rough=0.8)],
               loc=(0, 0, -0.005), seg=18, rings=10)


def build_pumpkin():
    skin = mat('pumpkin_skin', '#ffffff', rough=0.48, vcol=True, coat=0.3)
    stem_m = mat('pumpkin_stem', '#5d7a35', rough=0.85)

    def deform(p, th, phi):
        lobe = 1 - 0.075 * (0.5 + 0.5 * math.cos(th * 10)) ** 1.5 * math.sin(phi) ** 0.7
        p.x *= lobe
        p.y *= lobe
        if p.z > 0.2:
            p.z -= (p.z - 0.2) * 0.35  # 윗면 눌림
        return p

    def vcol(p, th, phi):
        groove = (0.5 + 0.5 * math.cos(th * 10)) ** 1.5
        c = mix(srgb('#f08a24'), srgb('#c95f10'), groove * 0.85)
        return mix(c, srgb('#f7b04a'), max(0.0, p.z) * 0.5)

    ellipsoid('pumpkin_body', (0.40, 0.40, 0.32), [skin], loc=(0, 0, 0.32),
              seg=56, rings=28, deform=deform, vcol_fn=vcol)
    # 꼭지: 굽은 테이퍼 튜브 + 세로 골
    tube('pumpkin_stem', [(0, 0, 0.56), (0.015, 0, 0.68), (0.05, 0.01, 0.78), (0.10, 0.02, 0.82)],
         0.05, [stem_m], radii=[1.35, 1.05, 0.8, 0.62])
    # 덩굴손 나선
    pts = []
    for i in range(25):
        t = i / 24
        a = t * math.pi * 5
        pts.append((0.13 + math.cos(a) * 0.055 * (1 - t * 0.5), math.sin(a) * 0.055 * (1 - t * 0.5),
                    0.66 + t * 0.16))
    tube('pumpkin_tendril', pts, 0.011, [mat('pumpkin_vine', '#6d8f3a', rough=0.8)],
         resolution=3, bevel_res=2)


EGG_PROFILE = [(0.001, -0.095), (0.045, -0.088), (0.072, -0.06), (0.082, -0.02),
               (0.080, 0.02), (0.068, 0.055), (0.045, 0.082), (0.018, 0.098), (0.001, 0.102)]


def build_egg():
    shell = mat('egg_shell', '#ffffff', rough=0.34, vcol=True, coat=0.35)
    lathe('egg', EGG_PROFILE, [shell], seg=36,
          vcol_fn=lambda th, z, r, x, y: mix(srgb('#fff3dc'), srgb('#f2ddba'),
                                             0.5 + 0.5 * math.sin(th * 7 + z * 40)))



def build_eggs():
    weave = mat('basket_weave2', '#ffffff', rough=0.85, tex='weave2', double=True)
    rim_m = mat('basket_rim2', '#7a4c1e', rough=0.8)
    handle_m = mat('basket_handle2', '#9c6224', rough=0.78)
    straw_m = mat('nest_straw2', '#ffffff', rough=0.95, tex='straw2')
    # 넓고 얕은 바구니: 달걀이 림 위로 솟아 읽히게
    profile = [(0.001, 0.02), (0.19, 0.02), (0.26, 0.05), (0.325, 0.16), (0.355, 0.27),
               (0.362, 0.305), (0.335, 0.315), (0.315, 0.24), (0.27, 0.13), (0.20, 0.08),
               (0.001, 0.075)]
    lathe('basket_body', profile, [weave], seg=34, uv_repeat=(4.0, 2.4))
    torus('basket_rim', 0.352, 0.036, [rim_m], loc=(0, 0, 0.305), seg=40, ring_seg=12)
    # 가로 밴드 3줄 + 세로 살 20개: 짜임이 기하로도 읽히게
    for z, r in [(0.09, 0.295), (0.185, 0.34), (0.265, 0.358)]:
        torus('basket_band', r, 0.016, [rim_m], loc=(0, 0, z), seg=40, ring_seg=8)
    for i in range(20):
        a = i / 20 * math.pi * 2
        tube('basket_stake',
             [(math.cos(a) * 0.235, math.sin(a) * 0.235, 0.03),
              (math.cos(a) * 0.33, math.sin(a) * 0.33, 0.17),
              (math.cos(a) * 0.362, math.sin(a) * 0.362, 0.30)],
             0.015, [handle_m], resolution=4, bevel_res=1)
    # 손잡이: 이중 아치(꼰 느낌) + 끝 감개
    for dy in (-0.038, 0.038):
        arch = [(math.cos(a) * 0.335, dy, 0.30 + math.sin(a) * 0.36)
                for a in [i / 18 * math.pi for i in range(19)]]
        tube('basket_handle', arch, 0.026, [handle_m], resolution=2)
    for sx in (-1, 1):
        torus('basket_handle_wrap', 0.045, 0.016, [rim_m], loc=(sx * 0.335, 0, 0.32),
              rot=(0, math.pi / 2, 0), seg=20, ring_seg=8)
    # 짚 둥지 + 가닥
    torus('nest', 0.225, 0.075, [straw_m], loc=(0, 0, 0.29), scale=(1, 1, 0.55), seg=40, ring_seg=12)
    for i in range(14):
        a = i / 14 * math.pi * 2 + 0.2
        tube('nest_strand',
             [(math.cos(a) * 0.16, math.sin(a) * 0.16, 0.33),
              (math.cos(a + 0.35) * 0.27, math.sin(a + 0.35) * 0.27, 0.35),
              (math.cos(a + 0.6) * 0.33, math.sin(a + 0.6) * 0.33, 0.31)],
             0.009, [mat('nest_strand_m', '#d9b45c', rough=0.95)], resolution=5, bevel_res=1)
    # 달걀: 작게, 뾰족한 위, 색 변주, 줄무늬 vcol 제거(만두처럼 보이던 원인)
    tints = ['#fff8e8', '#fbe8c4', '#f4d9ac', '#fff8e8', '#f8e0b4', '#fbe8c4', '#fff4dc']
    spots = [(0, 0, 0.425, 0.08), (0.175, 0.08, 0.385, -0.38), (-0.175, 0.08, 0.385, 0.34),
             (0.10, -0.155, 0.385, 0.52), (-0.11, -0.145, 0.385, -0.48),
             (0.185, -0.09, 0.38, -0.6), (-0.19, -0.08, 0.38, 0.58)]
    for (x, y, z, tilt), tint in zip(spots, tints):
        shell = mat('egg_shell_' + tint[1:], tint, rough=0.32, coat=0.4)
        prof = [(r * 0.90, zz * 0.98) for r, zz in EGG_PROFILE]
        lathe('egg', prof, [shell], seg=26, loc=(x, y, z), rot=(tilt, tilt * 0.6, tilt * 0.3))

def build_chicken():
    feather = mat('chicken_feather', '#ffffff', rough=0.92, vcol=True)
    feather2 = mat('chicken_wing', '#eed3a0', rough=0.92)
    red = mat('chicken_comb', '#e23b2e', rough=0.5, coat=0.3)
    orange = mat('chicken_beak', '#f29b2e', rough=0.5)
    eye_m = mat('eye_black', '#10151c', rough=0.15, coat=0.8)

    def body_vcol(p, th, phi):
        c = mix(srgb('#f7e3b8'), srgb('#eecfa0'), max(0.0, p.y) * 1.6)
        speckle = math.sin(p.x * 60) * math.sin(p.z * 55 + p.y * 40)
        if speckle > 0.72:
            c = mix(c, srgb('#dfb877'), 0.5)
        return c

    def body_deform(p, th, phi):
        if p.y < 0:  # 가슴(앞 -Y) 볼록
            p.y *= 1.12
            p.z -= 0.03 * (-p.y)
        if p.z < -0.15:  # 배 아래 납작
            p.z = -0.15 + (p.z + 0.15) * 0.75
        return p

    ellipsoid('chicken_body', (0.27, 0.30, 0.29), [feather], loc=(0, 0.02, 0.36),
              rot=(0.35, 0, 0), seg=32, rings=22, deform=body_deform, vcol_fn=body_vcol)
    # 꼬리깃 5장 부채
    for i in range(-2, 3):
        feather_outline = catmull([(0.0, 0.0), (0.055, 0.16), (0.045, 0.34), (0.0, 0.44),
                                   (-0.045, 0.34), (-0.055, 0.16)], 5, closed=True)
        extrude('chicken_tail', feather_outline, 0.028,
                [mat('chicken_tail_m', '#e8b13c' if i == 0 else '#f3e3c2', rough=0.9, double=True)],
                loc=(i * 0.075, 0.26, 0.44), rot=(-0.85 + abs(i) * 0.13, 0, i * -0.30), bevel=0.008)
    # 목+머리
    tube('chicken_neck', [(0, -0.16, 0.48), (0, -0.22, 0.60), (0, -0.24, 0.70)], 0.105,
         [feather2], radii=[1.25, 1.0, 0.9])
    ellipsoid('chicken_head', (0.17, 0.175, 0.18), [feather], loc=(0, -0.25, 0.77),
              seg=30, rings=20, vcol_fn=body_vcol)
    # 벼슬: 물결 아웃라인 압출
    comb = catmull([(-0.02, 0.0), (0.10, 0.02), (0.13, 0.09), (0.07, 0.11), (0.08, 0.18),
                    (0.02, 0.19), (-0.01, 0.26), (-0.07, 0.20), (-0.12, 0.22), (-0.13, 0.13),
                    (-0.08, 0.10), (-0.09, 0.03)], 4, closed=True)
    # comb 아웃라인은 (앞뒤, 높이) 평면: YZ로 돌려 세운다
    extrude('chicken_comb', comb, 0.035, [red], loc=(0, -0.25, 0.90), rot=(0, 0, math.pi / 2), bevel=0.01)
    # 부리: 굽은 원뿔 라테를 눕힘
    beak_profile = [(0.001, 0.0), (0.055, 0.01), (0.062, 0.05), (0.04, 0.11), (0.012, 0.17), (0.001, 0.19)]
    lathe('chicken_beak', beak_profile, [orange], seg=24, loc=(0, -0.38, 0.76),
          rot=(math.pi / 2 + 0.28, 0, 0), scale=(0.85, 1, 1))
    for s in (-1, 1):
        ellipsoid('chicken_wattle', (0.032, 0.042, 0.07), [red], loc=(s * 0.042, -0.35, 0.60), seg=16, rings=12)
        ellipsoid('chicken_eye', (0.03, 0.022, 0.03), [eye_m], loc=(s * 0.115, -0.345, 0.80), seg=16, rings=12)
        ellipsoid('chicken_glint', (0.01, 0.008, 0.01), [mat('frost', '#f2fafc', rough=0.9)],
                  loc=(s * 0.125, -0.362, 0.818), seg=10, rings=8)
        ellipsoid('chicken_cheek', (0.02, 0.05, 0.05), [mat('chicken_cheek_m', '#f6c98a', rough=0.9)],
                  loc=(s * 0.14, -0.28, 0.70), seg=14, rings=10)
    # 날개: 어깨 피벗 원점, 이름 wingL/wingR (퍼덕임 애니메이션)
    for s, wname in ((-1, 'wingL'), (1, 'wingR')):
        # 접힌 날개: 어깨 피벗에서 몸통 옆 아래로 처지는 물방울형
        wing_outline = catmull([(0.0, 0.15), (0.15 * s, 0.14), (0.24 * s, 0.0), (0.22 * s, -0.18),
                                (0.10 * s, -0.33), (-0.01, -0.20)], 5, closed=True)
        if s < 0:
            wing_outline = list(reversed(wing_outline))
        wing_loc = (s * 0.19, 0.04, 0.47)
        wing = extrude(wname, wing_outline, 0.075, [feather2], loc=wing_loc, bevel=0.028)
        # 깃 결: 얇은 튜브 3줄, 날개에 부모 연결해 퍼덕일 때 같이 움직인다
        for k in range(3):
            groove = tube(wname + '_groove',
                          [(s * 0.23, 0.008, 0.55 - k * 0.06), (s * 0.36, 0.004, 0.44 - k * 0.07),
                           (s * 0.34, 0.008, 0.28 - k * 0.05)],
                          0.006, [mat('chicken_groove', '#dfb877', rough=0.95)], resolution=6, bevel_res=1)
            groove.parent = wing
            groove.matrix_parent_inverse = Matrix.Translation(Vector(wing_loc) * -1)
    # 다리+발
    for s in (-1, 1):
        tube('chicken_leg', [(s * 0.10, -0.02, 0.14), (s * 0.11, -0.03, 0.02), (s * 0.11, -0.04, -0.06)],
             0.02, [orange], radii=[1.1, 0.9, 0.8])
        for t in (-1, 0, 1):
            tube('chicken_toe',
                 [(s * 0.11, -0.04, -0.06), (s * 0.11 + t * 0.045, -0.10, -0.085),
                  (s * 0.11 + t * 0.06, -0.16, -0.08)],
                 0.011, [orange], radii=[1.0, 0.8, 0.45], resolution=5, bevel_res=1)



def build_ice():
    ice_m = mat('ice_body2', '#8fd0ee', rough=0.13, alpha=0.97, coat=0.65)
    core_m = mat('ice_core2', '#eaf7fd', rough=0.38, alpha=0.92)
    crack_m = mat('ice_crack', '#dff4fc', rough=0.55)
    drop_m = mat('ice_drop', '#7fc8e8', rough=0.08, alpha=0.9, coat=0.8)

    def displaced(name, radius, mats, loc, seed, squash=(0.95, 0.85, 1.14)):
        rng = random.Random(seed)
        verts = []
        t = (1 + math.sqrt(5)) / 2
        base = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t),
                (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
        base = [Vector(v).normalized() for v in base]
        tris = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9),
                (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2),
                (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10),
                (8, 6, 7), (9, 8, 1)]

        def subdiv(vs, fs):
            cache = {}
            out = []

            def mid(a, b):
                key = (min(a, b), max(a, b))
                if key not in cache:
                    cache[key] = len(vs)
                    vs.append(((vs[a] + vs[b]) / 2).normalized())
                return cache[key]

            for a, b, c in fs:
                ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
                out += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
            return out

        vs = list(base)
        fs = subdiv(subdiv(vs, tris), tris) if False else subdiv(vs, tris)
        for v in vs:
            n = 1 + 0.20 * math.sin(v.x * 4.2 + seed) * math.sin(v.y * 3.6 - seed) \
                + 0.12 * math.sin(v.z * 5.4 + seed * 2) + rng.uniform(-0.03, 0.03)
            verts.append(tuple(v * radius * n * Vector(squash)))
        return make_obj(name, verts, fs, mats, loc=loc, smooth=False)

    displaced('ice_body', 0.335, [ice_m], (0, 0, 0.37), 3)
    displaced('ice_core', 0.17, [core_m], (0.03, -0.03, 0.40), 9)
    # 결정 기둥 3개: 육각 프리즘 끝이 뾰족하게 솟는다
    for x, y, z, tilt, h in [(0.12, 0.05, 0.58, 0.55, 0.20), (-0.15, -0.02, 0.55, -0.65, 0.17),
                             (0.0, 0.15, 0.57, 0.18, 0.14)]:
        profile = [(0.001, 0.0), (0.052, 0.01), (0.055, h * 0.62), (0.038, h * 0.85), (0.001, h)]
        lathe('ice_crystal', profile, [mat('ice_crystal_m', '#d9f2fc', rough=0.16, alpha=0.96)],
              seg=6, loc=(x, y, z), rot=(tilt * 0.6, tilt, 0), smooth=False)
    # 내부 균열선: 앞면 위 흰 가지선
    for pts in [[(-0.16, -0.24, 0.58), (-0.05, -0.285, 0.46), (0.04, -0.27, 0.34)],
                [(-0.05, -0.285, 0.46), (0.10, -0.25, 0.52), (0.18, -0.20, 0.44)],
                [(0.04, -0.27, 0.34), (0.02, -0.26, 0.20), (0.08, -0.21, 0.12)]]:
        tube('ice_crack_line', pts, 0.0055, [crack_m], resolution=6, bevel_res=1)
    # 녹는 고드름 + 물방울: 아래로 길게
    lathe('ice_icicle', [(0.001, -0.20), (0.016, -0.12), (0.034, -0.03), (0.045, 0.05)],
          [mat('ice_icicle_m', '#cdeefb', rough=0.14, alpha=0.95)], seg=14, loc=(0.06, -0.05, 0.10))
    ellipsoid('ice_droplet', (0.026, 0.026, 0.038), [drop_m], loc=(0.06, -0.05, -0.16), seg=16, rings=12)
    ellipsoid('ice_droplet2', (0.018, 0.018, 0.026), [drop_m], loc=(-0.14, -0.16, 0.16), seg=14, rings=10)

def build_gold():
    burlap = mat('gold_sack', '#ffffff', rough=0.95, tex='burlap')
    rope_m = mat('rope', '#6d4a24', rough=0.9)
    coin_m = mat('gold_coin', '#ffd95e', rough=0.24, metal=0.68)
    coin_m2 = mat('gold_coin2', '#f4be3e', rough=0.3, metal=0.66)
    # 자루: 배불뚝이 몸통→졸린 목→벌어진 입구, 목 주름은 radial 변형
    profile = [(0.001, 0.02), (0.22, 0.02), (0.34, 0.08), (0.395, 0.24), (0.39, 0.42),
               (0.33, 0.58), (0.22, 0.68), (0.155, 0.73), (0.16, 0.78), (0.20, 0.84),
               (0.21, 0.88), (0.17, 0.885), (0.13, 0.84), (0.001, 0.82)]

    def wrinkles(th, z, r):
        neck = max(0.0, 1 - abs(z - 0.74) * 6)
        belly = max(0.0, 1 - abs(z - 0.3) * 2.2)
        return 1 + 0.055 * math.sin(th * 11) * neck + 0.018 * math.sin(th * 7 + 1.3) * belly

    lathe('gold_sack', profile, [burlap], seg=42, radial_fn=wrinkles, uv_repeat=(3.0, 2.0))
    torus('gold_rope', 0.165, 0.032, [rope_m], loc=(0, 0, 0.745), seg=34, ring_seg=12)
    ellipsoid('gold_knot', (0.055, 0.05, 0.045), [rope_m], loc=(0.10, -0.14, 0.72), seg=16, rings=12)
    tube('gold_rope_end', [(0.12, -0.15, 0.70), (0.20, -0.20, 0.58), (0.22, -0.18, 0.46)],
         0.018, [rope_m], radii=[1.0, 0.9, 0.6])
    tube('gold_rope_end2', [(0.08, -0.16, 0.70), (0.05, -0.24, 0.56), (0.09, -0.26, 0.45)],
         0.018, [rope_m], radii=[1.0, 0.9, 0.6])
    # 금화: 림 있는 코인 라테
    coin_profile = [(0.001, -0.011), (0.055, -0.011), (0.068, -0.006), (0.07, 0.0),
                    (0.068, 0.006), (0.055, 0.011), (0.001, 0.011)]
    for i in range(9):
        a = i * 2.39
        lathe('gold_coin', coin_profile, [coin_m if i % 2 else coin_m2], seg=28,
              loc=(math.cos(a) * 0.085, math.sin(a) * 0.085, 0.845 + (i % 3) * 0.028),
              rot=(0.5 + i * 0.7, a, 0.3 * i))


def build_bell():
    brass = mat('bell_brass', '#dda94e', rough=0.32, metal=0.6)
    brass_dark = mat('bell_brass_dark', '#bd8c3c', rough=0.38, metal=0.6)
    brass_light = mat('bell_brass_light', '#f2c96e', rough=0.26, metal=0.62)
    # 그립은 위 고리 원점, 종 몸통은 아래로 매달린다 (기존 오프셋 유지)
    profile = [(0.001, -0.10), (0.09, -0.105), (0.15, -0.14), (0.19, -0.22), (0.215, -0.36),
               (0.225, -0.52), (0.25, -0.68), (0.315, -0.82), (0.375, -0.90), (0.39, -0.95),
               (0.375, -0.995), (0.315, -1.0), (0.30, -0.95), (0.27, -0.86), (0.20, -0.72),
               (0.001, -0.70)]
    lathe('bell_body', profile, [brass], seg=44)
    torus('bell_rim', 0.362, 0.03, [brass_dark], loc=(0, 0, -0.925), seg=42, ring_seg=12)
    torus('bell_band', 0.228, 0.018, [brass_light], loc=(0, 0, -0.50), seg=34, ring_seg=10)
    torus('bell_band2', 0.20, 0.014, [brass_dark], loc=(0, 0, -0.26), seg=44, ring_seg=10)
    # 장식 점 무늬 띠
    for i in range(18):
        a = i / 18 * math.pi * 2
        ellipsoid('bell_stud', (0.02, 0.014, 0.02), [brass_light],
                  loc=(math.cos(a) * 0.252, math.sin(a) * 0.252, -0.66), seg=12, rings=8)
    # 크라운+고리
    lathe('bell_crown', [(0.001, -0.02), (0.07, -0.02), (0.085, -0.06), (0.06, -0.11), (0.001, -0.115)],
          [brass_dark], seg=32)
    torus('bell_loop', 0.105, 0.028, [brass_dark], loc=(0, 0, 0.0), rot=(0, math.pi / 2, 0),
          seg=36, ring_seg=12)
    # 추
    tube('bell_clapper_rod', [(0, 0, -0.70), (0.01, 0, -0.88), (0.02, 0, -1.0)], 0.02,
         [mat('bell_iron', '#4a4038', rough=0.5, metal=0.7)])
    ellipsoid('bell_clapper', (0.085, 0.085, 0.09), [mat('bell_clapper_m', '#8a6d24', rough=0.42, metal=0.55)],
               loc=(0.025, 0, -1.04), seg=24, rings=16)


def build_fireworks():
    colors = ['#d63a2e', '#2e8f6e', '#2e5fd6', '#8a3fd6', '#e8a13c', '#d63a7a']
    paper = mat('fw_paper', '#ffffff', rough=0.6, tex='paper')
    gold = mat('fw_gold', '#ffd95e', rough=0.35, metal=0.5)
    rope_m = mat('rope', '#6d4a24', rough=0.9)
    stick_m = mat('fw_stick', '#a87c40', rough=0.8)
    for i, hexcode in enumerate(colors):
        a = i / len(colors) * math.pi * 2
        x = 0 if i == 0 else math.cos(a) * 0.155
        y = 0 if i == 0 else math.sin(a) * 0.155
        h = 0.60 + (i % 3) * 0.10
        body_m = mat('fw_' + hexcode[1:], hexcode, rough=0.5, coat=0.35)
        # 로켓 몸통: 아래 크림프→통→어깨, 라벨 띠는 밴드 재질
        profile = [(0.001, 0.02), (0.05, 0.02), (0.072, 0.06), (0.076, 0.14),
                   (0.076, h * 0.45), (0.078, h * 0.52), (0.076, h * 0.78),
                   (0.076, h), (0.06, h + 0.03), (0.001, h + 0.035)]
        bands = [0, 0, 0, 0, 1, 0, 0, 0, 0]
        lathe('fw_rocket', profile, [body_m, paper], seg=28, band_mats=bands, loc=(x, y, 0))
        # 원뿔 캡 + 금띠
        lathe('fw_cap', [(0.078, 0.0), (0.07, 0.05), (0.04, 0.11), (0.001, 0.155)],
              [paper], seg=28, loc=(x, y, h + 0.02))
        torus('fw_band', 0.077, 0.011, [gold], loc=(x, y, h * 0.85), seg=28, ring_seg=8)
        # 도화선
        tube('fw_fuse', [(x, y, h + 0.16), (x + 0.035, y + 0.01, h + 0.23), (x + 0.075, y, h + 0.24)],
             0.009, [mat('fw_fuse_m', '#4a3a28', rough=0.9)], radii=[1.0, 0.9, 0.6],
             resolution=6, bevel_res=1)
        # 나무 막대
        tube('fw_stick', [(x + 0.085, y, -0.06), (x + 0.085, y, h * 0.55)], 0.011,
             [stick_m], resolution=4, bevel_res=2)
    for z in (0.22, 0.46):
        torus('fw_rope', 0.245, 0.027, [rope_m], loc=(0, 0, z), seg=34, ring_seg=10)
    ellipsoid('fw_knot', (0.05, 0.045, 0.04), [rope_m], loc=(0.16, -0.19, 0.34), seg=14, rings=10)


def build_balloons():
    colors = ['#e23b4e', '#f29b2e', '#f6d13c', '#3fae5a', '#2e7fd6', '#9a4fd6']
    string_m = mat('balloon_string', '#f2ead8', rough=0.85)
    # 풍선 프로파일: 매듭→볼록한 몸통→둥근 꼭대기
    profile = [(0.001, 0.0), (0.035, 0.015), (0.10, 0.06), (0.185, 0.16), (0.245, 0.30),
               (0.262, 0.42), (0.235, 0.54), (0.165, 0.64), (0.07, 0.70), (0.001, 0.715)]
    for i, hexcode in enumerate(colors):
        a = i / len(colors) * math.pi * 2
        x, y = math.cos(a) * 0.30, math.sin(a) * 0.30
        z = 0.88 + (i % 2) * 0.26 + math.sin(i * 2.7) * 0.06
        bm = mat('balloon_' + hexcode[1:], hexcode, rough=0.2, coat=0.7)
        lathe('balloon', profile, [bm], seg=34, loc=(x, y, z),
              rot=(math.sin(a) * 0.13, -math.cos(a) * 0.13, 0))
        lathe('balloon_knot', [(0.001, -0.055), (0.04, -0.045), (0.028, -0.01), (0.045, 0.01)],
              [bm], seg=18, loc=(x * 0.97, y * 0.97, z - 0.01))
        # 끈: 그립 원점에서 매듭까지 살짝 처진 커브
        mid = (x * 0.45 + math.sin(i * 3.1) * 0.05, y * 0.45, z * 0.52)
        tube('balloon_string', [(0, 0, 0), mid, (x * 0.97, y * 0.97, z - 0.05)],
             0.0075, [string_m], resolution=10, bevel_res=1)
    ellipsoid('balloon_grip_knot', (0.04, 0.04, 0.055), [string_m], loc=(0, 0, 0.01), seg=14, rings=10)



def build_baguette():
    crust = mat('baguette_crust2', '#ffffff', rough=0.70, vcol=True)
    crumb = mat('baguette_crumb2', '#f6dd9e', rough=0.88)
    lip = mat('baguette_lip', '#a86a28', rough=0.75)

    def vcol(p, th, phi):
        # 라테 vcol_fn은 (th,z,r,x,y)로 호출되지만 ellipsoid 경로와 공유하지 않는다
        return srgb('#e0a556')

    def lathe_vcol(th, z, r, x, y):
        t = abs(z - 0.57) / 0.57
        c = mix(srgb('#e09a44'), srgb('#a86424'), t ** 2.2)
        flour = math.sin(th * 9 + z * 26) * math.sin(z * 44 - th * 3)
        if flour > 0.66:
            c = mix(c, srgb('#f8e8c2'), 0.5)
        return c

    # 양끝 뾰족한 라테 프로파일, 단면은 둥글게(y 0.9)
    profile = [(0.001, 0.0), (0.055, 0.035), (0.098, 0.12), (0.128, 0.27), (0.138, 0.46),
               (0.135, 0.65), (0.120, 0.83), (0.090, 0.97), (0.050, 1.05), (0.001, 1.10)]
    lathe('baguette_body', profile, [crust], seg=30, scale=(1, 0.90, 1), vcol_fn=lathe_vcol)
    # 칼집 5개: 표면 위로 솟은 속살 슬래시 + 구운 입술. 양면 교차 배치.
    for i in range(5):
        z = 0.22 + i * 0.165
        r = 0.132 - abs(z - 0.55) * 0.05
        for sy in (-1, 1):
            zz = z + (0.07 if sy > 0 else 0.0)
            ellipsoid('baguette_score_lip', (0.116, 0.020, 0.054), [lip],
                      loc=(0.012, sy * (r * 0.90 - 0.012), zz), rot=(sy * 0.30, 0, 0.48),
                      seg=16, rings=10)
            ellipsoid('baguette_score', (0.108, 0.028, 0.046), [crumb],
                      loc=(-0.006, sy * (r * 0.90 + 0.004), zz + 0.008), rot=(sy * 0.30, 0, 0.48),
                      seg=16, rings=10)


def build_bowling():
    # 반경 0.31→0.245: 수박보다 작게, 손가락 구멍은 크게 읽히게
    ball_m = mat('bowling_ball2', '#ffffff', rough=0.12, tex='bowling', coat=0.85)
    hole_m = mat('bowling_hole2', '#0a0812', rough=0.7)
    rim_m = mat('bowling_rim', '#3a2c5c', rough=0.35)
    ellipsoid('bowling_body', (0.26, 0.26, 0.26), [ball_m], loc=(0, 0, 0.26),
              seg=38, rings=30, uv_repeat=(2.0, 1.0))
    # 손가락 구멍 3개 삼각 배치: 앞-위 면, 깊은 인셋+림
    for x, y, z, tilt in [(0.09, -0.185, 0.36, 0.5), (-0.08, -0.175, 0.385, -0.45),
                          (0.01, -0.24, 0.25, 0.05)]:
        lathe('bowling_hole', [(0.001, -0.07), (0.046, -0.06), (0.057, -0.01), (0.061, 0.012)],
              [hole_m], seg=26, loc=(x, y, z), rot=(math.pi / 2 + 0.55, tilt, 0))
        torus('bowling_hole_rim', 0.059, 0.010, [rim_m], loc=(x, y - 0.012, z + 0.008),
              rot=(math.pi / 2 - 0.55, tilt, 0), seg=26, ring_seg=8)
    # 로고 점
    ellipsoid('bowling_logo', (0.028, 0.012, 0.028), [mat('bowling_logo_m', '#e8d9f2', rough=0.4)],
              loc=(-0.14, -0.185, 0.20), seg=14, rings=10)


def build_guitar():
    # 그립은 넥, 몸통이 위(+Z), 헤드가 아래. 앞면 -Y.
    wood = mat('guitar_wood2', '#ffffff', rough=0.40, tex='woodv', coat=0.55)
    dark_wood = mat('guitar_dark2', '#3d2412', rough=0.55)
    neck_m = mat('guitar_neck2', '#5d3a1e', rough=0.55)
    black = mat('guitar_black2', '#1c120c', rough=0.65)
    metal = mat('guitar_metal2', '#d8dee6', rough=0.28, metal=0.58)
    cream = mat('guitar_cream2', '#e8d9b8', rough=0.5)
    # 몸통: 큰 하부 바웃-뚜렷한 허리-작은 상부 바웃 (로컬 z 0..1.02)
    half = [(0.0, 0.0), (0.26, 0.015), (0.385, 0.13), (0.40, 0.30), (0.335, 0.47),
            (0.29, 0.57), (0.30, 0.72), (0.30, 0.86), (0.20, 0.97), (0.0, 1.02)]
    outline = catmull(half + [(-x, z) for x, z in reversed(half[1:-1])], 6, closed=True)
    extrude('guitar_body', outline, 0.19, [wood], loc=(0, 0, 0.30), bevel=0.042, uv_scale=1.05)
    # 바인딩 테두리: 몸통 외곽 튜브 (앞면)
    edge = [(x * 0.985, -0.098, z + 0.30) for x, z in outline[::3]]
    tube('guitar_binding', edge + [edge[0]], 0.011, [cream], resolution=2, bevel_res=1)
    # 사운드홀 + 로제트 이중 링
    lathe('guitar_hole', [(0.001, -0.03), (0.092, -0.03), (0.098, 0.005)], [black], seg=36,
          loc=(0, -0.098, 0.98), rot=(-math.pi / 2, 0, 0))
    torus('guitar_rosette', 0.115, 0.017, [cream], loc=(0, -0.102, 0.98),
          rot=(math.pi / 2, 0, 0), seg=36, ring_seg=8)
    torus('guitar_rosette2', 0.132, 0.008, [dark_wood], loc=(0, -0.10, 0.98),
          rot=(math.pi / 2, 0, 0), seg=36, ring_seg=8)
    # 픽가드: 사운드홀 아래 물방울
    guard = catmull([(0.02, 0.02), (0.17, -0.02), (0.21, -0.15), (0.10, -0.26), (0.01, -0.18)],
                    5, closed=True)
    extrude('guitar_pickguard', guard, 0.012, [mat('guitar_guard2', '#6d2418', rough=0.42, coat=0.45)],
            loc=(0, -0.102, 0.92), bevel=0.006)
    # 브리지 + 새들 + 핀
    rounded_box('guitar_bridge', (0.24, 0.04, 0.06), [dark_wood], loc=(0, -0.105, 0.62), bevel=0.014)
    rounded_box('guitar_saddle', (0.17, 0.022, 0.02), [cream], loc=(0, -0.12, 0.645), bevel=0.007)
    for i in range(6):
        ellipsoid('guitar_pin', (0.011, 0.010, 0.011), [cream],
                  loc=(-0.075 + i * 0.03, -0.122, 0.60), seg=10, rings=8)
    # 넥 + 프렛보드 (그립 구간 z -0.02..0.58, 몸통 속으로 이어짐)
    neck_outline = [(-0.058, -0.04), (0.058, -0.04), (0.074, 0.62), (-0.074, 0.62)]
    extrude('guitar_neck', neck_outline, 0.06, [neck_m], loc=(0, 0.014, 0), bevel=0.018)
    extrude('guitar_fretboard', [(-0.056, -0.04), (0.056, -0.04), (0.070, 0.80), (-0.070, 0.80)],
            0.022, [black], loc=(0, -0.042, 0), bevel=0.008)
    for i in range(8):
        z = 0.03 + i * 0.088
        w = 0.116 + z * 0.02
        rounded_box('guitar_fret', (w, 0.013, 0.012), [metal], loc=(0, -0.058, z), bevel=0.004)
    for z in (0.16, 0.34, 0.52):
        ellipsoid('guitar_dot', (0.012, 0.007, 0.012), [cream], loc=(0, -0.058, z), seg=12, rings=8)
    rounded_box('guitar_nut', (0.12, 0.03, 0.025), [cream], loc=(0, -0.045, -0.045), bevel=0.008)
    # 헤드스톡: 크게, 튜너 3+3
    head = catmull([(-0.062, 0.0), (0.062, 0.0), (0.088, -0.16), (0.072, -0.32), (0.0, -0.385),
                    (-0.072, -0.32), (-0.088, -0.16)], 5, closed=True)
    extrude('guitar_head', head, 0.05, [dark_wood], loc=(0, 0.006, -0.05), bevel=0.016)
    for i in range(3):
        for s in (-1, 1):
            z = -0.15 - i * 0.095
            tube('guitar_tuner_post', [(s * 0.035, -0.05, z), (s * 0.035, 0.012, z)], 0.012,
                 [metal], resolution=4, bevel_res=2)
            rounded_box('guitar_tuner_peg', (0.055, 0.018, 0.036), [cream],
                        loc=(s * 0.105, 0.04, z), bevel=0.008)
    # 현 6줄: 브리지→너트→헤드
    for i in range(6):
        x = -0.045 + i * 0.018
        tube('guitar_string', [(x * 1.65, -0.132, 0.645), (x, -0.07, 0.05), (x * 0.85, -0.055, -0.16)],
             0.0042, [metal], resolution=8, bevel_res=1)


def build_broom():
    wood = mat('broom_wood2', '#ffffff', rough=0.60, tex='wood')
    straw = mat('broom_straw2', '#ffffff', rough=0.95, tex='straw2')
    red = mat('broom_band2', '#c23b2e', rough=0.68)
    brown = mat('broom_bind2', '#7a4c1e', rough=0.85)
    strand_a = mat('broom_strand_a', '#e3c06a', rough=0.95)
    strand_b = mat('broom_strand_b', '#c49a3e', rough=0.95)
    # 자루: 굵게, 끝 캡+걸이 고리
    profile = [(0.001, -0.02), (0.040, -0.02), (0.045, 0.02), (0.040, 0.35), (0.038, 0.85),
               (0.044, 1.08), (0.050, 1.14)]
    lathe('broom_handle', profile, [wood], seg=30, uv_repeat=(1.0, 2.2))
    torus('broom_hang_loop', 0.042, 0.010, [brown], loc=(0, 0, -0.055), rot=(0, math.pi / 2, 0),
          seg=24, ring_seg=8)
    torus('broom_grip_ring', 0.043, 0.010, [red], loc=(0, 0, 0.16), seg=30, ring_seg=8)
    # 솔 본체: 넓은 부채꼴, 납작하게(y 0.36)
    bristle_profile = [(0.05, 1.08), (0.09, 1.18), (0.15, 1.34), (0.235, 1.54),
                       (0.315, 1.70), (0.34, 1.78), (0.31, 1.82), (0.001, 1.82)]
    lathe('broom_bristles', bristle_profile, [straw], seg=40, scale=(1, 0.40, 1),
          radial_fn=lambda th, z, r: 1 + 0.035 * math.sin(th * 30), uv_repeat=(3.0, 1.2))
    # 가닥 36개: 부채 끝이 들쭉날쭉하게 벌어진다 (두 층)
    for i in range(30):
        t = i / 29
        x = -0.33 + t * 0.66
        layer = (i % 2) * 2 - 1
        tip_z = 1.90 + (i % 5) * 0.025 - abs(t - 0.5) * 0.12
        tube('broom_strand',
             [(x * 0.42, layer * 0.035, 1.48), (x * 0.86, layer * 0.055, 1.72),
              (x * 1.05 + math.sin(i * 2.7) * 0.025, layer * 0.06, tip_z)],
             0.011, [strand_a if i % 2 else strand_b], resolution=5, bevel_res=1)
    # 묶음 밴드: 납작한 부채 단면에 맞춰
    torus('broom_band1', 0.095, 0.032, [red], loc=(0, 0, 1.13), scale=(1, 0.52, 1), seg=38, ring_seg=10)
    torus('broom_band2', 0.155, 0.026, [brown], loc=(0, 0, 1.27), scale=(1, 0.46, 1), seg=38, ring_seg=10)
    torus('broom_band3', 0.22, 0.020, [brown], loc=(0, 0, 1.50), scale=(1, 0.42, 1), seg=38, ring_seg=8)
    # 목 감개 실
    for i in range(3):
        torus('broom_twine', 0.052, 0.011, [brown], loc=(0, 0, 1.02 + i * 0.035), seg=28, ring_seg=8)

BUILDERS = {
    'pan': build_pan, 'bat': build_bat, 'tuna': build_tuna, 'watermelon': build_watermelon,
    'pumpkin': build_pumpkin, 'eggs': build_eggs, 'egg': build_egg, 'chicken': build_chicken,
    'ice': build_ice, 'gold': build_gold, 'bell': build_bell, 'fireworks': build_fireworks,
    'balloons': build_balloons, 'baguette': build_baguette, 'bowling': build_bowling,
    'guitar': build_guitar, 'broom': build_broom,
}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out_dir = argv[0] if argv else 'skybound/models'
    ids = argv[1].split(',') if len(argv) > 1 else list(BUILDERS)
    os.makedirs(out_dir, exist_ok=True)
    for cid in ids:
        reset_scene()
        BUILDERS[cid]()
        path = os.path.join(out_dir, cid + '.glb')
        bpy.ops.export_scene.gltf(
            filepath=path, export_format='GLB', export_apply=True, export_yup=True,
            export_animations=False, export_skins=False, export_morph=False,
            export_vertex_color='ACTIVE', export_image_format='AUTO',
        )
        tris = sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type == 'MESH')
        print(f'CARGO_GLB {cid} {os.path.getsize(path)} bytes polys={tris}')


if __name__ == '__main__':
    main()
