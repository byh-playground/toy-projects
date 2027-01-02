# 바람결 거인 보스 파츠 Blender 모델링
# 실행: blender -b --factory-startup -noaudio --python tools/blender/giant_models.py -- [출력디렉터리]
# 좌표: Blender Z 위, 앞면 -Y. glTF(Y-up)에서 three +Y 위 / +Z 앞.
# 파츠 원점은 기존 threats.js 빌더와 같다: 몸통=골반, 머리=중심, 손=손목(손가락 +Z),
# 발=발목(발가락 +Z). 눈/턱은 이름(eyeWhiteL/R, pupilL/R, jaw)으로 애니메이션한다.
# 형태 문법: 블룸 태권도(둥근 머리 세로 0.92, 튀어나온 큰 흰자+먹 동공, 납작한 귀,
# roughness 0.83) + 거인 비율(큰 배, 긴 팔, 작은 머리). 타원 블롭 조합이 아니라
# 타원 단면 프로파일 링, 정점 변형, 커브 튜브(손가락·머리카락), 압출(스카프 꼬리)로 설계.
import bpy
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cargo_models as C

random.seed(20270103)
mat, ellipsoid, tube, torus, rounded_box, extrude, catmull = (
    C.mat, C.ellipsoid, C.tube, C.torus, C.rounded_box, C.extrude, C.catmull)

SKIN = lambda: mat('giant_skin', '#f2b183', rough=0.62)
SKIN_D = lambda: mat('giant_skin_d', '#d99a68', rough=0.66)
CLOTH = lambda: mat('giant_cloth', '#5d7048', rough=0.94)
CLOTH_D = lambda: mat('giant_cloth_d', '#4c5e3a', rough=0.95)
TROUS = lambda: mat('giant_trousers', '#6b5636', rough=0.95)
HAIR = lambda: mat('giant_hair', '#3d2a1c', rough=0.95)
RED = lambda: mat('giant_red', '#c9332b', rough=0.7)
LEATHER = lambda: mat('giant_leather', '#6b4a2c', rough=0.8)
BRASS = lambda: mat('giant_brass', '#c9a24e', rough=0.34, metal=0.85)
BURLAP = lambda: mat('giant_burlap', '#c9a86a', rough=0.97)
WHITE = lambda: mat('giant_eye_white', '#fffaf0', rough=0.35)
INK = lambda: mat('giant_ink', '#11182e', rough=0.4)
MOUTH = lambda: mat('giant_mouth', '#5e2430', rough=0.7)
TONGUE = lambda: mat('giant_tongue', '#c95a6a', rough=0.55)
TEETH = lambda: mat('giant_teeth', '#fff6e0', rough=0.45)


def ring_mesh(name, profile, mats, seg=44, theta0=0.0, theta1=math.pi * 2,
              cap_start=True, cap_end=True):
    """타원 단면 프로파일 링. profile: (z, rx, ry, cy) 아래→위. 앞은 -Y."""
    verts, uvs, faces = [], [], []
    partial = theta1 - theta0 < math.pi * 2 - 1e-6
    cols = seg + 1
    for pi, (z, rx, ry, cy) in enumerate(profile):
        for si in range(cols):
            th = theta0 + (theta1 - theta0) * si / seg
            verts.append((math.cos(th) * rx, cy + math.sin(th) * ry, z))
            uvs.append((si / seg * 4, pi * 0.35))
    for pi in range(len(profile) - 1):
        for si in range(seg):
            a = pi * cols + si
            faces.append((a, a + 1, a + cols + 1, a + cols))
    if not partial:
        if cap_start:
            z, rx, ry, cy = profile[0]
            ci = len(verts)
            verts.append((0, cy, z - 0.01)); uvs.append((0.5, 0))
            for si in range(seg):
                faces.append((ci, si + 1, si))
        if cap_end:
            z, rx, ry, cy = profile[-1]
            ci = len(verts)
            verts.append((0, cy, z + 0.01)); uvs.append((0.5, 1))
            base = (len(profile) - 1) * cols
            for si in range(seg):
                faces.append((ci, base + si, base + si + 1))
    return C.make_obj(name, verts, faces, mats, None, uvs, None)


def build_torso():
    skin, cloth, cloth_d, trous = SKIN(), CLOTH(), CLOTH_D(), TROUS()
    # 바지 골반: 허리에서 허벅지 갈림까지 좁아지는 프로파일
    ring_mesh('pelvis', [
        (-2.75, 1.55, 1.30, 0.05), (-2.35, 2.05, 1.72, 0.02),
        (-1.75, 2.30, 1.95, 0.0), (-1.05, 2.42, 2.05, -0.05),
        (-0.55, 2.38, 2.02, -0.08)], [trous])
    # 배+가슴: 배가 앞으로 크게 부풀고 가슴에서 좁아져 목으로 모인다
    ring_mesh('belly_chest', [
        (-0.85, 2.30, 1.95, -0.05), (-0.25, 2.72, 2.32, -0.28),
        (0.55, 2.98, 2.58, -0.42), (1.45, 2.95, 2.55, -0.40),
        (2.35, 2.70, 2.30, -0.30), (3.20, 2.38, 2.02, -0.18),
        (3.95, 2.05, 1.78, -0.08), (4.55, 1.62, 1.42, 0.02),
        (4.95, 1.05, 0.95, 0.08), (5.20, 0.62, 0.58, 0.10)], [skin])
    # 가슴 근육 볼륨 + 배꼽
    ellipsoid('navel', (0.20, 0.13, 0.24), [SKIN_D()], loc=(0, -2.92, 0.55), seg=16, rings=10)
    # 조끼: 앞이 열린 부분 링(등·옆구리만), 어깨에서 좁아진다. 앞 가장자리 트림 튜브.
    # theta: 앞(-Y)은 -pi/2. 앞 100도를 비운다.
    a0, a1 = -math.pi / 2 + 0.92, -math.pi / 2 - 0.92 + math.pi * 2
    ring_mesh('vest', [
        (0.55, 3.06, 2.66, -0.38), (1.45, 3.04, 2.64, -0.36),
        (2.40, 2.80, 2.40, -0.26), (3.30, 2.50, 2.14, -0.14),
        (4.10, 2.20, 1.92, -0.04), (4.70, 1.78, 1.56, 0.04),
        (5.02, 1.25, 1.12, 0.08)], [cloth], theta0=a0, theta1=a1)
    for s in (-1, 1):
        pts = []
        for z, rx, ry, cy in [(0.55, 3.06, 2.66, -0.38), (1.8, 2.95, 2.55, -0.32),
                               (3.1, 2.55, 2.18, -0.16), (4.2, 2.12, 1.86, -0.02),
                               (5.0, 1.28, 1.14, 0.08)]:
            th = -math.pi / 2 + s * 0.92
            pts.append((math.cos(th) * rx, cy + math.sin(th) * ry, z))
        tube('vest_trim', pts, 0.14, [cloth_d], resolution=10)
        # 기운 패치
        rounded_box('vest_patch', (0.85, 0.10, 0.70), [mat('giant_patch', '#8a9a68', rough=0.95)],
                    loc=(s * 2.85, 0.55, 1.9), rot=(0, s * 0.5, s * 0.12), bevel=0.04)
    # 벨트 + 버클 + 고리
    ring_mesh('belt', [(-1.02, 2.52, 2.14, -0.06), (-0.72, 2.60, 2.20, -0.08),
                       (-0.40, 2.52, 2.14, -0.08)], [LEATHER()])
    rounded_box('buckle', (1.05, 0.22, 0.72), [BRASS()], loc=(0, -2.28, -0.71), bevel=0.07)
    rounded_box('buckle_hole', (0.72, 0.10, 0.42), [LEATHER()], loc=(0, -2.40, -0.71), bevel=0.05)
    # 자루(오른쪽 허리) + 목 묶음 + 로프
    C.lathe('sack', [(0.001, -0.95), (0.55, -0.88), (0.82, -0.45), (0.85, 0.05),
                     (0.62, 0.48), (0.34, 0.72), (0.40, 0.95), (0.001, 1.02)],
            [BURLAP()], seg=28, loc=(2.55, -1.05, -1.55), rot=(0.12, 0, -0.18))
    torus('sack_rope', 0.38, 0.07, [LEATHER()], loc=(2.42, -1.12, -0.82), rot=(0.12, 0, -0.18))
    # 붉은 스카프: 목 링 + 매듭 + 꼬리 압출 (유저 표식)
    torus('scarf_ring', 1.28, 0.42, [RED()], loc=(0, 0.02, 4.92), scale=(1.12, 0.98, 0.78),
          seg=40, ring_seg=16)
    ellipsoid('scarf_knot', (0.52, 0.48, 0.50), [RED()], loc=(0.68, -1.28, 4.62), seg=24, rings=16)
    tail = catmull([(-0.34, 0), (0.30, 0.05), (0.42, -0.85), (0.18, -1.75),
                    (-0.28, -1.55), (-0.40, -0.7)], 5, closed=True)
    extrude('scarf_tail', tail, 0.16, [RED()], loc=(0.72, -1.95, 4.55), rot=(-0.18, 0, 0.10),
            bevel=0.05)


def build_head():
    skin, hair = SKIN(), HAIR()
    # 두개골: 뒤통수 납작, 턱 쪽 좁아지는 변형
    def skull_deform(p, th, phi):
        q = p.copy()
        if q.y > 0.9:
            q.y = 0.9 + (q.y - 0.9) * 0.72
        if q.z < -0.7:
            t = (-q.z - 0.7) / 0.8
            q.x *= 1 - 0.20 * t
            q.y += 0.22 * t
        return q
    ellipsoid('skull', (1.62, 1.58, 1.49), [skin], seg=44, rings=30, deform=skull_deform)
    # 볼 + 코 + 눈썹뼈
    for s in (-1, 1):
        ellipsoid('cheek', (0.50, 0.44, 0.48), [skin], loc=(s * 0.98, -1.02, -0.52),
                  seg=28, rings=18)
        tube('brow', [(s * 0.14, -1.44, 0.92), (s * 0.62, -1.52, 0.84), (s * 1.12, -1.30, 0.62)],
             0.17, [hair], radii=[0.85, 1.1, 0.7], resolution=8)
        # 납작한 귀 + 귓바퀴 안쪽
        ellipsoid('ear', (0.24, 0.40, 0.46), [skin], loc=(s * 1.58, 0.10, -0.10),
                  rot=(0, s * 0.25, s * -0.12), seg=24, rings=16)
        ellipsoid('ear_inner', (0.10, 0.24, 0.28), [SKIN_D()], loc=(s * 1.74, 0.08, -0.08),
                  seg=18, rings=12)
    ellipsoid('nose_bridge', (0.30, 0.42, 0.52), [skin], loc=(0, -1.48, 0.08), seg=24, rings=16)
    ellipsoid('nose_tip', (0.40, 0.36, 0.34), [skin], loc=(0, -1.72, -0.30), seg=24, rings=16)
    for s in (-1, 1):
        ellipsoid('nostril', (0.11, 0.10, 0.09), [SKIN_D()], loc=(s * 0.20, -1.86, -0.48),
                  seg=14, rings=10)
    # 눈: 태권도 문법 — 표면 밖으로 튀어나온 큰 흰자 + 먹 동공 + 하이라이트
    for s, tag in [(-1, 'L'), (1, 'R')]:
        ellipsoid('eyeWhite' + tag, (0.64, 0.64, 0.68), [WHITE()],
                  loc=(s * 0.63, -1.30, 0.10), seg=32, rings=22)
        ellipsoid('pupil' + tag, (0.185, 0.185, 0.20), [INK()],
                  loc=(s * 0.63, -1.86, 0.10), seg=22, rings=16)
        ellipsoid('glint' + tag, (0.055, 0.04, 0.055), [WHITE()],
                  loc=(s * 0.56, -2.02, 0.22), seg=12, rings=8)
    # 입안 + 윗니
    ellipsoid('mouth_cavity', (0.66, 0.48, 0.40), [MOUTH()], loc=(0, -1.14, -0.92),
              seg=28, rings=18)
    for i, x in enumerate([-0.48, -0.16, 0.16, 0.48]):
        rounded_box('upper_tooth', (0.22, 0.14, 0.24 - abs(x) * 0.08), [TEETH()],
                    loc=(x, -1.40, -0.96), rot=(0.15, 0, 0), bevel=0.04)
    # 턱: jaw 빈 노드 아래 자식 (회전 애니메이션)
    jaw = bpy.data.objects.new('jaw', None)
    bpy.context.collection.objects.link(jaw)
    jaw.location = (0, -0.50, -0.78)
    jaw_parts = []
    jaw_parts.append(ellipsoid('jaw_bone', (1.08, 0.98, 0.64), [skin],
                               loc=(0, -0.68, -1.36), seg=36, rings=24))
    jaw_parts.append(ellipsoid('tongue', (0.58, 0.68, 0.24), [TONGUE()],
                               loc=(0, -0.95, -1.12), seg=28, rings=18))
    for x in [-0.34, 0.0, 0.34]:
        jaw_parts.append(rounded_box('lower_tooth', (0.20, 0.13, 0.20), [TEETH()],
                                     loc=(x, -1.34, -1.10), bevel=0.04))
    bpy.context.view_layer.update()
    for o in jaw_parts:
        o.parent = jaw
        o.matrix_parent_inverse = jaw.matrix_world.inverted()
    # 머리카락: 뒤·위 캡(부분 타원 변형) + 가닥 튜브 + 상투 + 붉은 밴드
    def hair_deform(p, th, phi):
        q = p.copy()
        q.y += 0.30
        if q.z < 0.25 and q.y < -0.4:
            q.z = 0.25 + (q.z - 0.25) * 0.25
            q.y *= 0.82
        return q
    ellipsoid('hair_cap', (1.70, 1.66, 1.56), [hair], loc=(0, 0.12, 0.22),
              seg=44, rings=30, deform=hair_deform)
    rng = random.Random(7)
    for i in range(11):
        a = (i / 10 - 0.5) * math.pi * 1.15
        x0, y0 = math.sin(a) * 1.45, math.cos(a) * 1.35 + 0.15
        tube('hair_strand',
             [(x0 * 0.72, y0 * 0.72, 1.30), (x0, y0, 0.75),
              (x0 * 1.06 + rng.uniform(-0.1, 0.1), y0 * 1.02, 0.05 - rng.random() * 0.35)],
             0.20, [hair], radii=[0.8, 1.15, 0.45], resolution=8)
    ellipsoid('topknot', (0.56, 0.56, 0.52), [hair], loc=(0, 0.38, 1.86), seg=28, rings=18)
    torus('hair_band', 0.50, 0.17, [RED()], loc=(0, 0.38, 1.52), seg=32, ring_seg=12)


def build_hand(side):
    skin = SKIN()
    # 손바닥: 앞(-Y)이 손가락 방향. 납작하고 손등이 부푼 변형
    def palm_deform(p, th, phi):
        q = p.copy()
        if q.y < -0.7:
            q.x *= 1 - 0.16 * (-q.y - 0.7)
        if q.z < 0:
            q.z *= 0.72
        return q
    ellipsoid('palm', (1.02, 1.30, 0.72), [skin], loc=(0, -0.85, 0),
              seg=36, rings=24, deform=palm_deform)
    ellipsoid('thenar', (0.48, 0.85, 0.52), [skin], loc=(side * 0.78, -0.75, -0.18),
              rot=(0, 0, side * 0.5), seg=28, rings=18)
    # 손가락 4개: 마디 굵기가 변하는 커브 튜브, 끝으로 갈수록 아래로 굽는다
    fingers = [(-0.72, 1.55, 0.30), (-0.25, 1.85, 0.33), (0.24, 1.75, 0.32), (0.70, 1.35, 0.27)]
    for fx, flen, fr in fingers:
        x = fx * (1 if side > 0 else -1)
        tube('finger',
             [(x, -1.85, 0.05), (x * 1.04, -1.85 - flen * 0.42, -0.02),
              (x * 1.07, -1.85 - flen * 0.78, -0.28), (x * 1.08, -1.85 - flen, -0.62)],
             fr, [skin], radii=[1.0, 0.92, 0.80, 0.62], resolution=10)
        ellipsoid('nail', (fr * 0.62, fr * 0.85, 0.07), [mat('giant_nail', '#f6d9c0', rough=0.4)],
                  loc=(x * 1.08, -1.80 - flen, -0.42), rot=(-0.7, 0, 0), seg=16, rings=10)
    # 엄지
    tube('thumb',
         [(side * 0.92, -0.85, -0.15), (side * 1.42, -1.55, -0.22),
          (side * 1.58, -2.30, -0.48)],
         0.36, [skin], radii=[1.05, 0.9, 0.68], resolution=10)


def build_foot():
    skin = SKIN()
    # 발등+뒤꿈치: 앞(-Y)이 발가락, 바닥이 납작한 변형
    def foot_deform(p, th, phi):
        q = p.copy()
        if q.z < -0.45:
            q.z = -0.45 + (q.z + 0.45) * 0.35
        if q.y < -1.1:
            q.x *= 1 - 0.22 * (-q.y - 1.1) / 0.9
            q.z -= 0.18 * (-q.y - 1.1) / 0.9
        return q
    ellipsoid('foot_body', (0.98, 1.85, 0.72), [skin], loc=(0, -0.72, -0.42),
              seg=40, rings=26, deform=foot_deform)
    ellipsoid('ankle', (0.78, 0.82, 0.85), [skin], loc=(0, 0.55, 0.28), seg=32, rings=22)
    # 발가락 5개: 엄지부터 작아지는 튜브+끝 볼
    toes = [(-0.68, 0.95, 0.34), (-0.28, 0.80, 0.27), (0.08, 0.72, 0.25),
            (0.42, 0.62, 0.23), (0.72, 0.48, 0.20)]
    for tx, tlen, tr in toes:
        tube('toe', [(tx, -2.15, -0.62), (tx * 1.03, -2.15 - tlen * 0.6, -0.72),
                     (tx * 1.05, -2.15 - tlen, -0.78)],
             tr, [skin], radii=[1.0, 0.9, 0.72], resolution=8)
        ellipsoid('toenail', (tr * 0.6, tr * 0.8, 0.06),
                  [mat('giant_nail', '#f6d9c0', rough=0.4)],
                  loc=(tx * 1.05, -2.10 - tlen, -0.55), rot=(-0.5, 0, 0), seg=14, rings=10)


BUILDERS = {
    'giant-torso': build_torso,
    'giant-head': build_head,
    'giant-hand-l': lambda: build_hand(-1),
    'giant-hand-r': lambda: build_hand(1),
    'giant-foot': build_foot,
}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out_dir = argv[0] if argv else 'skybound/models'
    ids = argv[1].split(',') if len(argv) > 1 else list(BUILDERS)
    os.makedirs(out_dir, exist_ok=True)
    for cid in ids:
        C.reset_scene()
        BUILDERS[cid]()
        path = os.path.join(out_dir, cid + '.glb')
        bpy.ops.export_scene.gltf(
            filepath=path, export_format='GLB', export_apply=True, export_yup=True,
            export_animations=False, export_skins=False, export_morph=False,
            export_vertex_color='ACTIVE', export_image_format='AUTO',
        )
        polys = sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type == 'MESH')
        print(f'GIANT_GLB {cid} {os.path.getsize(path)} bytes polys={polys}')


if __name__ == '__main__':
    main()
