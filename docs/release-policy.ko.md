# Folia 릴리스 및 배포 정책

[繁體中文](release-policy.zh-TW.md) · [English](release-policy.en.md) · [日本語](release-policy.ja.md) · **한국어**

이 정책은 [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia) 독립 배포판에 적용됩니다. 원본 프로젝트의 공식 정책을 대신하지 않으며, 아직 검증되지 않은 설치 파일이 준비되었다고 주장하지 않습니다.

## 6개 플랫폼 동시 릴리스

안정 버전과 시험 버전 모두 **Web, Windows, macOS, Linux, Android, iOS**의 검증된 배포물을 함께 제공합니다. 6개 플랫폼에 동일한 고정 소스 SHA와 공개 버전 `X.Y.Z`를 사용합니다. 시험 버전은 GitHub Prerelease 플래그로 구분하며 플랫폼별 빌드 번호는 별도로 관리합니다. 하나라도 검증되지 않으면 공개하지 않지만 검증을 통과한 변경 사항의 병합 및 내부 CI 산출물 생성은 계속할 수 있습니다. 디버그 APK, 서명되지 않은 시뮬레이터 앱, PWA는 네이티브 배포 검증을 대신하지 않습니다.

Web은 프로덕션 빌드와 데스크톱·모바일 브라우저 동작을 검증합니다. Windows, macOS, Linux는 배포 패키지에서 설치, 실행, 재생, 업데이트와 데이터 분리를 확인하고 필요한 서명을 검증합니다. Android와 iOS는 네이티브 오디오, 수명 주기, 기기 호환성과 적절한 서명 배포 경로를 확인합니다.

공개 전에 `node project/verify-coordinated-release.cjs <manifest.json> <candidate-directory>`로 플랫폼 목록과 배포 파일의 체크섬을 확인하고, 연결된 승인 및 배포 증거도 별도로 확인합니다.

## 다운로드 파일 이름

외부 다운로드 이름에는 통일된 `Folia` 브랜드, 버전, OS, 아키텍처 및 형식을 사용합니다. 예시:

- `Folia-0.8.5-windows-x64-setup.exe`
- `Folia-0.8.5-macos-arm64.dmg`
- `Folia-0.8.5-macos-x64.zip`
- `Folia-0.8.5-linux-x64.deb`
- `Folia-0.8.5-android-arm64.apk`
- `Folia-0.8.5-ios-arm64.ipa`
- `Folia-0.8.5-web.tar.gz`

위의 이름은 **규칙을 설명하는 예시**이며 실제 파일이 존재한다는 뜻이 아닙니다. 원본 Folia와의 안전한 공존을 위해 내부 앱 ID, 사용자 데이터 경로, 실행 파일 식별자와 업데이트 제공자를 임의로 바꾸지 않습니다. OS별 내부 패키지 이름과 `latest.yml` 등 업데이트 메타데이터는 해당 도구의 요구 사항을 따릅니다.

## 버전과 변경 기록

`package.json`, 잠금 파일, 네이티브 Manifest, 태그, 설치 파일 및 앱 내부 버전 표시는 동일한 빌드를 나타내야 합니다. 새 버전에서 기존 `v0.8.4` 변경 기록을 재사용하지 않도록 각 언어의 앱 내부 릴리스 노트와 시작 화면을 함께 업데이트해야 합니다. GitHub Release에는 변경 사항, 알려진 제한, 지원 플랫폼, 소스 SHA, SHA-256, CI 검증 링크 및 영어 공개 설명(앱 내부 업데이트 정보는 현지화 유지)을 제공해야 합니다.

## 안전한 업데이트

현재 독립 배포판은 `foliaDistributionUpdatesEnabled: false`를 유지합니다. 독립 업데이트 경로, 필요한 서명, 설치／복구 및 원본 데이터 분리 검증이 완료되기 전까지 활성화하지 않습니다. 원본 프로젝트의 Releases를 본 배포판의 업데이트 원본으로 사용해서는 안 됩니다. 설치 파일 공개와 자동 설치 활성화는 별도로 승인합니다.

## 브랜치 통합 및 일정 조정

개발 감시와 릴리스 관리가 같은 브랜치에 동시에 변경을 기록해서는 안 됩니다. 공유된 배타적 제어와 고정된 커밋 SHA를 사용합니다. GitHub Actions concurrency 설정만으로 외부 개발 세션의 충돌을 방지할 수 없습니다. PR, CI, 네이티브 검증 및 파일 해시 확인 후에 게시합니다. 조건에 미달하면 구체적인 차단 이유를 기록하고 불필요한 릴리스를 만들지 않습니다.

## 원본과 라이선스

Folia는 [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major)를 기반으로 합니다. 원본 저작자, 기여자, Git 기록, AGPL-3.0 및 제3자 라이선스 고지를 유지합니다. 독립 배포는 원본 개발자의 공식 승인을 뜻하지 않습니다.
