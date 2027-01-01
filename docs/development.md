# 개발과 검증

## 공통 도구

[BLOOM Reference 작업 규칙](https://github.com/byh-playground/bloom-reference/blob/main/AGENTS.md)과 [GameKit](https://github.com/byh-playground/bloom-gamekit)을 기준으로 작업합니다. 새 토이는 자체 스크립트보다 먼저 `../shared/gamekit.js`를 불러옵니다. 물감 원정대는 손잡이의 각도 변화에 input을, 비틀림 복원에 motion을 사용합니다.

- `node tools/gamekit.mjs --check`로 오프라인 번들과 gamekit.lock.json의 일치 여부를 확인합니다.
- 재생성하려면 잠금 파일의 태그로 체크아웃한 GameKit에서 `npm ci`를 실행한 뒤 이 저장소에서 `node tools/gamekit.mjs ../bloom-gamekit`을 실행합니다.
- Pages 배포는 .github/workflows/pages.yml에서 GameKit 0.87.6의 브라우저 빌드와 로더를 사용합니다. 빌드 결과를 검사하고 모바일 화면에서 게임 진입과 강화를 확인한 뒤 _site 폴더만 게시합니다.

물감 원정대는 WebGL 2가 필요합니다. 전장 위를 가로로 밀면 시점을 돌릴 수 있습니다. 물감을 한 번 짜낼 때마다 노즐별로 병사가 생깁니다. 병사 수에 상한은 없으며 체력이 다하면 전장에서 사라집니다. 입체 장면에는 Three.js 0.186.1을 사용합니다. [라이선스](../twist-paint/THREE-LICENSE.txt)

## 물감 원정대 전투

노즐 아래 청록색 결정이 코어입니다. 적의 일반 공격은 4, 보스의 공격은 12만큼 코어 체력을 깎습니다. 체력이 100에서 0으로 떨어지면 패배합니다. 재도전하면 골드와 세 가지 강화 단계가 남고 현재 단계 안에서 지형을 다시 생성하고 처치 수와 코어 체력은 초기화됩니다. 페이지를 새로 고치면 처음부터 시작합니다.

[전장과 난이도](stages.md)는 물감 원정대의 설정 파일에서 조정합니다. 첫 부대는 7열로 언덕에 배치됩니다. 후속 부대는 언덕 너머에서 출발해 같은 경사로를 따라 내려옵니다. Pages에서는 GameKit simulation-host가 Worker에서 생산과 전투를 계산합니다. 로컬 파일로 직접 열 때는 인라인 실행으로 전환하며 콘솔에 실행 방식을 기록합니다.

GameKit geometry로 전장 경계와 코어를 설정하고 contact-solver로 유닛 간 접촉과 분리를 처리합니다. XZ는 지면, Y는 높이입니다. 거리에 따라 화면에서 종이 인형이 서로 가려질 수 있습니다.

Playwright와 Chromium이 설치된 개발 환경에서는 `node tools/check-twist.cjs`로 생산, 밀집 전투, 패배와 재도전을 확인할 수 있습니다.
