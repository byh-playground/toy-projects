# 토이 프로젝트 작업 규칙

- 작업 전에 [BLOOM Reference](https://github.com/byh-playground/bloom-reference/blob/main/AGENTS.md)의 공통 코어와 작업 유형별 규칙을 읽고 적용한다. 게임은 기획·조작·연출·검증 규칙을 함께 확인한다.
- 모든 토이는 [BLOOM GameKit](https://github.com/byh-playground/bloom-gamekit)을 기본으로 사용한다. 필요한 기능은 기존 모듈부터 확인하고, 사용한 버전과 재현 방법을 저장소에 남긴다.
- 루트 index.html은 토이 목록으로 유지한다. 각 토이는 루트 바로 아래 전용 폴더에 두고 목록에서 연결한다.

## 새 토이 프로젝트 추가 시 필수 작업

- 새 토이를 추가할 때마다 루트 index.html에 해당 토이의 이름, 소개, 대표 이미지와 플레이 링크를 추가한다. 기존 토이 목록은 유지한다.
- 루트 README.md에도 새 토이를 추가한다. [BLOOM 공통 README 작성 가이드](https://github.com/byh-playground/bloom-reference/blob/main/rules/readme-writing.md)의 게임 규격을 따른다.
- 각 토이의 README 항목에는 이름, 짧은 소개, GitHub Pages 바로 플레이 링크, 실제 플레이 GIF, 주요 특징과 기본 조작법을 포함한다.
- 플레이 링크는 https://byh-playground.github.io/toy-projects/<토이 폴더명>/ 형식을 사용한다.
- 실제 플레이 GIF는 공통 가이드의 촬영·변환·용량 규격을 따른다. 토이별 GIF는 docs/media/<토이 폴더명>/gameplay.gif에 저장하고 README에서 상대 경로로 참조한다. 기존 토이의 GIF를 덮어쓰지 않는다.
- 배포 후 루트 목록과 README 양쪽에서 새 토이로 진입할 수 있는지, 실제 플레이가 가능한지, GIF가 정상 표시되는지 확인한다. 이 검증까지 완료해야 새 토이 추가 작업이 끝난 것으로 본다.

- 변경 전후를 같은 기기와 화면 방향에서 비교하고, 실제 조작으로 핵심 동작을 검증한다.
