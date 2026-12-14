# 음악 메모 백업 형식

[繁體中文](song-notes-file.md) · [English](song-notes-file.en.md) · [日本語](song-notes-file.ja.md) · **한국어**

설정의 저장 공간 및 백업에서 메모장의 모멘트 태그, 댓글과 시간 정보를 UTF-8 `.folia-notes.json`으로 내보낼 수 있습니다. 특정 시점의 파일 내보내기와 가져오기이며 실시간 동기화가 아닙니다.

## 파일 구조

[JSON 예제](examples/example.folia-notes.json)는 가상의 음원을 사용합니다. 최상위 `format`은 `folia-song-notes`, 현재 `version`은 정수 `1`입니다. `tags`에는 태그, `songs`에는 곡과 메모를 저장합니다. 댓글의 선택 항목 `at`은 초 단위 재생 위치이며 없으면 일반 댓글입니다. `createdAt`, `editedAt`, `updatedAt`, `exportedAt`은 밀리초 단위입니다. 곡 참조는 [Folia 재생목록](folia-playlist-file.ko.md)과 같은 형식입니다.

가져올 때 내부 곡 키와 댓글 ID를 다시 만듭니다. 제한은 256 MiB와 200,000곡이며 곡당 태그 32개, 댓글 1,000개입니다. 태그는 64자, 댓글은 10,000자까지 허용됩니다.

## 가져오기 및 호환성

형식을 검증하고 미리 보기를 표시한 뒤 사용자가 확인해야 기록합니다. 추가할 태그와 댓글만 보완하고 기존 메모나 곡 정보는 덮어쓰지 않습니다. 같은 곡에서 내용과 재생 위치가 같은 댓글은 중복 추가하지 않습니다. 일치하지 않는 로컬 곡과 외부 플레이어의 곡은 건너뜁니다. 한 트랜잭션으로 기록하므로 실패하면 일부 업데이트만 남지 않습니다.

setobox의 Music Notes 모듈이 내보낸 `music-notes` v1 또는 v2 JSON도 읽습니다. 동일 출처의 `FoliaMusicNotes` 데이터베이스가 있으면 읽을 수 있습니다. 모듈 데이터베이스를 생성, 업그레이드하거나 수정하지 않습니다. 확인 뒤 설정한 음원에서 누락된 곡 정보를 보완할 수 있으며 실패하면 확보한 정보를 유지합니다. 공유하기 전에 댓글, 태그 및 식별할 수 있는 음악 정보를 확인하세요.

구현은 [songNotesFile.ts](../src/components/song-notes/songNotesFile.ts)와 [songNotesService.ts](../src/components/song-notes/songNotesService.ts)를 참고하세요. 이전 형식과 모듈 변환 세부 사항은 [이전 기술 자료](https://github.com/Chancecmh1019/Folia/blob/360aeedd3720ed716789c8d6c0cdaa201e1e0f86/docs/song-notes-file.md)에 남아 있습니다.
