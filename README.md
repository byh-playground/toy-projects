# Toy Projects

루트의 [index.html](./index.html)을 브라우저에서 열면 장난감을 고를 수 있습니다. 내려받은 폴더에서 별도 설치 없이 실행됩니다.

| 폴더 | 장난감 | 조작 |
| --- | --- | --- |
| [twist-paint](./twist-paint/) | 물감 원정대 | 금색 손잡이를 원으로 돌리고 놓기. 자동 회전과 작업대 강화도 지원합니다. |

새 장난감은 루트 바로 아래에 전용 폴더를 만들고 그 안에 실행용 index.html과 필요한 파일을 둡니다. 루트 index.html에서 상대 경로로 연결합니다.

## 공통 도구

[BLOOM Reference 작업 규칙](https://github.com/byh-playground/bloom-reference/blob/main/AGENTS.md)과 [GameKit](https://github.com/byh-playground/bloom-gamekit)을 기준으로 작업합니다. 새 토이는 자체 스크립트보다 먼저 `../shared/gamekit.js`를 불러옵니다. 물감 원정대는 손잡이의 각도 변화에 input을, 비틀림 복원에 motion을 사용합니다.

- `node tools/gamekit.mjs --check`로 오프라인 번들과 gamekit.lock.json의 일치 여부를 확인합니다.
- 재생성하려면 잠금 파일의 태그로 체크아웃한 GameKit에서 `npm ci`를 실행한 뒤 이 저장소에서 `node tools/gamekit.mjs ../bloom-gamekit`을 실행합니다.
- 로컬 파일 실행용 구성입니다. 별도로 웹에 배포할 때에는 GameKit 브라우저 빌드·로더와 배포 산출물 검사를 사용합니다.

물감 원정대는 WebGL 2가 필요합니다. 전장 위를 가로로 밀면 시점을 돌릴 수 있습니다. 각 병사는 체력이 다할 때까지 싸우며, 아군이 11마리면 물감으로 부상병을 회복시킵니다. 입체 장면에는 Three.js 0.186.1을 사용합니다. [라이선스](./twist-paint/THREE-LICENSE.txt)
## 물감 원정대 전투

노즐 아래 청록색 결정이 코어입니다. 적의 일반 공격은 4, 보스의 공격은 12만큼 코어 체력을 깎습니다. 체력이 100에서 0으로 떨어지면 패배합니다. 재도전하면 골드와 세 가지 강화 단계가 남고 전장, 처치 수, 코어 체력은 초기화됩니다. 페이지를 새로 고치면 처음부터 시작합니다.

GameKit geometry로 전장 경계와 코어를 설정하고 contact-solver로 유닛 간 접촉과 분리를 처리합니다. XZ는 지면, Y는 높이입니다. 거리에 따라 화면에서 종이 인형이 서로 가려질 수 있습니다.

Playwright와 Chromium이 설치된 개발 환경에서는 `node tools/check-twist.cjs`로 생산, 밀집 전투, 패배와 재도전을 확인할 수 있습니다.
