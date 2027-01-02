# 개발과 검증

## 공통 도구

[BLOOM Reference 작업 규칙](https://github.com/byh-playground/bloom-reference/blob/main/AGENTS.md)과 [GameKit](https://github.com/byh-playground/bloom-gamekit)을 기준으로 작업합니다. 새 토이는 자체 스크립트보다 먼저 `../shared/gamekit.js`를 불러옵니다. 물감 원정대는 손잡이의 각도 변화에 input을, 비틀림 복원에 motion을 사용합니다.

- `node tools/gamekit.mjs --check`로 오프라인 번들과 gamekit.lock.json의 일치 여부를 확인합니다.
- 재생성하려면 잠금 파일의 태그로 체크아웃한 GameKit에서 `npm ci`를 실행한 뒤 이 저장소에서 `node tools/gamekit.mjs ../bloom-gamekit`을 실행합니다.
- Pages 배포는 .github/workflows/pages.yml에서 GameKit 0.87.6의 브라우저 빌드와 로더를 사용합니다. 빌드 결과를 검사하고 모바일 화면에서 물감 원정대 진입과 강화, PC 화면에서 바람결 점프와 재도전을 확인한 뒤 _site 폴더만 게시합니다.

물감 원정대는 WebGL 2가 필요합니다. 전장 위를 가로로 밀면 시점을 돌릴 수 있습니다. 물감을 한 번 짜낼 때마다 노즐별로 병사가 생깁니다. 병사 수에 상한은 없으며 체력이 다하면 전장에서 사라집니다. 입체 장면에는 Three.js 0.186.1을 사용합니다. [라이선스](../twist-paint/THREE-LICENSE.txt)

## 물감 원정대 전투

노즐 아래 청록색 결정이 코어입니다. 적의 일반 공격은 4, 보스의 공격은 12만큼 코어 체력을 깎습니다. 체력이 100에서 0으로 떨어지면 패배합니다. 재도전하면 골드와 세 가지 강화 단계가 남고 현재 단계 안에서 지형을 다시 생성하고 처치 수와 코어 체력은 초기화됩니다. 페이지를 새로 고치면 처음부터 시작합니다.

[전장과 난이도](stages.md)는 물감 원정대의 설정 파일에서 조정합니다. 첫 부대는 7열로 언덕에 배치됩니다. 후속 부대는 언덕 너머에서 출발해 같은 경사로를 따라 내려옵니다. Pages에서는 GameKit simulation-host가 Worker에서 생산과 전투를 계산합니다. 로컬 파일로 직접 열 때는 인라인 실행으로 전환하며 콘솔에 실행 방식을 기록합니다.

GameKit geometry로 전장 경계와 코어를 설정하고 contact-solver로 유닛 간 접촉과 분리를 처리합니다. XZ는 지면, Y는 높이입니다. 거리에 따라 화면에서 종이 인형이 서로 가려질 수 있습니다.

Playwright와 Chromium이 설치된 개발 환경에서는 `node tools/check-twist.cjs`로 생산, 밀집 전투, 패배와 재도전을 확인할 수 있습니다.

## 바람결

Node 22.12 이상에서 저장소 루트에 `npm install --no-save three@0.180.0 esbuild@0.28.2 playwright-core@1.56.1`을 실행합니다. `node tools/skybound-local.mjs`는 브라우저에서 직접 열 수 있는 단일 파일 `_site/Skybound.html`을 만듭니다. 개발 중에는 `python -m http.server 8187 --bind 127.0.0.1`로 [로컬 플레이](http://127.0.0.1:8187/skybound/)를 열어도 됩니다. [Three.js 라이선스](../skybound/THREE-LICENSE.txt)

### 지형과 렌더링

- 펄어비스가 [실제 지형을 지역의 모티브로 쓴 사례](https://www.pearlabyss.com/ko-kr/Board/Detail?_boardNo=13197)와 [검은사막 리마스터에서 공개한 렌더링 항목](https://blackdesert.pearlabyss.com/GlobalLab/en-US/News/Notice/Detail?_boardNo=6598)을 참고했습니다. 이 게임에서는 빙하가 깎은 계곡과 물에 잠긴 산기슭을 출발지의 기준으로 정했습니다.
- `landform.js`는 출발지에서 서로 다른 방향으로 뻗은 산줄기와 물길을 정의합니다. 바깥에서는 좌표에 따라 해안과 산지를 결정하고 여러 파장의 [지형 노이즈](https://www.redblobgames.com/maps/terrain-from-noise/)를 섞습니다. `world.js`는 [다중 해상도 격자](https://developer.nvidia.com/gpugems/gpugems2/part-i-geometric-complexity/chapter-2-terrain-rendering-using-gpu-based-geometry) 여덟 개를 이동시키며 1~128m 간격으로 표본을 뽑고 겹치는 높이 데이터를 재사용합니다. 인접한 격자의 경계 높이를 맞춥니다.
- `surface.js`는 경사와 고도에 따라 초지, 돌무더기, 절벽과 눈을 섞고 암벽은 세 축에 투영합니다. `flora.js`와 `spruce.js`는 근거리 침엽수의 입체 가지와 먼 숲의 평면 나무를 따로 그립니다. 지면·다리와 수면을 구분하고 나무와 바위는 장식으로 둡니다.
- `atmosphere.js`는 하늘과 산을 수면 아래 시점에서 다시 그려 반사합니다. 반사에는 수목과 캐릭터를 제외합니다. `finish.js`는 그림자 지도와 깊이 버퍼를 이용해 [화면 공간 주변광 차폐](https://learnopengl.com/Advanced-Lighting/SSAO), 물안개와 광선을 계산합니다. 밝은 부분은 축소한 버퍼에서 [블룸](https://learnopengl.com/Advanced-Lighting/Bloom)을 적용하고 색조를 조정해 출력합니다.
- 재질과 하늘은 Poly Haven의 [CC0](https://polyhaven.com/license) 자료입니다. [Sparse Grass](https://polyhaven.com/a/sparse_grass), [Rock Face 03](https://polyhaven.com/a/rock_face_03), [Rocky Terrain](https://polyhaven.com/a/rocky_terrain)은 1K 색상과 OpenGL 노멀 맵을 사용합니다. [Kloofendal 48d Partly Cloudy](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky)는 하늘 사진을 4096×2048로 줄여 썼습니다.

### 마을과 물길

[청마의 섬 지형 생성 영상](https://www.youtube.com/shorts/fV1gYl0tpko)에서 물길을 파고 단차를 폭포로 잇는 과정을 참고했습니다. [지형 스플라인](https://dev.epicgames.com/documentation/en-us/unreal-engine/landscape-splines-in-unreal-engine)처럼 경로를 따라 지면을 바꾸며, 출발 계곡의 두 마을은 기본 점프 착지 지점과 물길을 기준으로 배치했습니다. 외곽의 지형과 마을은 아래 규칙으로 새로 만듭니다.

- `valley.js`에서 하류 방향 거리 s는 월드 좌표 -z입니다. 강 중심과 폭, 수면 높이로 강바닥을 깎고 수면과 다리 높이를 계산합니다. `river.js`에서 낙차에 따라 물결과 물보라를 그립니다.
- `houses.js`와 `villages.js`가 건물과 다리, 시장을 만듭니다. 길과 밭, 집터는 같은 배치도에서 지면 재질과 나무가 자랄 수 있는 곳을 정합니다. 벽은 접근을 막고 지붕에는 착지할 수 있습니다. 시장 가판대, 울타리와 나무는 장식입니다.

### 외곽의 하천과 마을

- `regions.js`에서 1,536m 구역 좌표별로 물길과 마을의 난수열을 따로 만듭니다. 구역을 처음 방문하는 순서에 관계없이 같은 배치를 얻습니다. 최근 48개 구역의 배치만 보관합니다.
- `watershed.js`는 [유역을 만드는 방법](https://www.redblobgames.com/x/1723-procedural-river-growing/)을 참고해 높이 표본마다 가파른 내리막 이웃을 찾습니다. 바다 또는 구역 안쪽의 낮은 웅덩이에 도착하는 경로만 사용합니다. 물길을 다듬고 높이가 역전된 구간을 평탄화한 뒤 급한 낙차를 찾아 물보라를 배치합니다. 구역을 가로질러 하나의 큰 강으로 합류하지는 않습니다.
- `settlement.js`는 [지형에 맞춰 마을을 만드는 연구](https://perso.liris.cnrs.fr/egalin/Articles/2012-villages.pdf)를 참고해 평탄한 강변과 내륙을 평가합니다. 등고선을 따라 길을 뻗은 뒤 경사와 물가, 이웃 집과의 거리를 통과한 필지에만 건물을 둡니다. 작은 취락, 굽은 길, 갈림길, 광장형 배치에 지붕 색과 경작지를 조합합니다.
- `districts.js`는 플레이어가 접근한 구역의 강과 집을 그리고, 멀어진 구역의 메시를 해제합니다. 지면 높이와 지붕·벽 충돌, 수목 배제는 같은 배치도를 사용합니다. 멀리 보이는 마을은 지붕과 외벽 위주로 그리며 가까워지면 창문과 굴뚝을 추가합니다.
- `node tools/check-regions.mjs`로 원점 주변 13×13 구역의 경계, 물길 높이, 건물 간격, 충돌, 구역을 비웠다가 다시 불러왔을 때의 배치를 검사합니다.

### 마을 간 이동

- `route.js`에서 바람고개와 마을의 대표 지점을 정합니다. 출발 지점부터 정사각형 구역을 한 겹씩 넓혀 탐색합니다. 아직 검사하지 않은 구역이 현재 후보보다 멀면 탐색을 끝냅니다. 방문한 마을과 출발지는 제외합니다.
- 구간 체력은 `max(50, 20 + 5 × ceil(수평거리(m) / 75))`입니다. 거리와 체력은 출발할 때 정하고, 플레이 중에는 화면에 현재 위치에서 목적지까지의 남은 수평거리를 표시합니다. 고도는 예산에 영향을 주지 않습니다.
- `journey.js`가 이동 비용과 판정을 담당합니다. 차지 0·25·50·75·100%의 비용은 3·5·9·14·20이며 그 사이는 선형으로 계산합니다. 걷기 5m당 1, 발차기 10, 줄 연결 5를 씁니다. 충돌은 지면에 수직인 속도와 벽에 부딪힌 속도에 따라 최대 45를 차감합니다. 적은 없습니다.
- 목표 마을의 도로·건물 근처에 발이 닿으면 성공합니다. 지붕에 착지해도 인정합니다. 체력이 0인 채 목표 밖에서 지면에 닿으면 같은 출발지와 체력으로 재도전합니다. R은 즉시 재도전하고 새로고침은 방문 기록을 지웁니다. `node tools/check-journey.mjs`로 이동 비용, 80구간 목적지와 재도전을 검사합니다.

### 도착 연출과 공중 조작

- 방문 판정으로 구간이 바뀔 때만 `flyover.js`에서 카메라가 다음 마을을 왕복합니다. 미리보기 동안 출발지 격자는 고정합니다. 560m보다 먼 구간은 이전 구간에서 다음 목적지의 상공용 격자를 나눠 준비합니다. 숲 텍스처와 수면 재질은 두 뷰가 공유합니다. 자동 이동 도중 캐릭터의 물리와 체력 계산은 멈춥니다. 복귀 및 Space·왼쪽 클릭으로 건너뛸 때 실제 착지점에서 다음 마을 중심을 향하도록 시점, 캐릭터, 점프 방향을 정렬합니다. Esc로 일시 정지합니다.
- WASD의 공중 보정은 카메라의 수평 방향을 따릅니다. 보정 속도는 최대 22m/s이며 키를 놓으면 점차 줄어듭니다. 점프·발차기에서 얻은 추진력과 따로 계산합니다.
- `node tools/check-flight-view.mjs`에서 80개 경로의 카메라 높이와 복귀, 공중 입력의 방향·속도·체력 소모를 검사합니다.

### 움직임과 검증

`flight.js`는 초당 120회 GameKit 0.87.6 motion의 drift와 gravity를 실행합니다. 기본 시점에서 정지한 채 0.88초 이상 충전하면 평지 기준 수평 300m, 최고점은 출발점 위 150m입니다. 짧게 충전해도 높이와 거리 비율은 유지됩니다. 시점을 기울이거나 달려서 뛰면 이동 거리가 달라집니다. 클릭 순간의 카메라 광선과 지형이 처음 만나는 곳이나 허공의 사거리 끝이 고정점입니다. 새가 약 0.12초 후 줄을 잡으면서 당깁니다. 몸이 접근하면 즉시 줄을 거두고 회전 반경과 접선 방향을 함께 갱신합니다. [감쇠 스프링](https://box2d.org/documentation3d/group__distance__joint.html)의 원리를 적용해 장력에 의한 신장량을 평상시 길이의 1.5%와 1.1m 중 작은 값으로 제한했습니다. 손과 몸의 중심 사이 거리는 별도로 관절이 결정합니다.

`body.js`는 [위치 기반 물리](https://matthias-research.github.io/pages/publications/posBasedDyn.pdf)를 응용해 이동하는 골반에 관절과 목도리 마디를 연결합니다. 발차기와 줄의 충격은 속도 변화로 전달됩니다. 공중 발차기는 좌우 다리를 번갈아 접고 뻗습니다. 체력 소진으로 실패하면 골반 고정과 자세 제어를 풀고 관절과 목도리가 바닥에 닿게 합니다. 재시작하면 자세와 관성을 초기화합니다.

`node tools/check-skybound.mjs`로 점프 강도, 드래그 방향, 다섯 각도의 장력, 이탈 직후 속도, 착지와 고속 이동을 확인합니다. Pages는 워크플로에 고정한 GameKit 로더를 사용합니다. 비어 있는 출력 폴더에서 `node tools/pages.mjs`로 묶고 `node tools/check-pages.cjs`로 두 게임을 확인합니다.

### 물 접촉

`solidAtPoint`는 강바닥과 다리·지붕 등 고체 표면, `waterAt`은 물 높이, `floorAt`은 카메라가 피할 높이입니다. 다리 위에 착지하거나 수면 위를 날아가면 안전합니다. 물에 빠지면 마을 도착 판정보다 먼저 실패하며 캐릭터가 가라앉은 뒤 같은 구간으로 복귀합니다. `node tools/check-water.mjs`와 `node tools/check-ragdoll.mjs`로 확인합니다.
