# Folium 홈 탭 개발

[繁體中文](home-tabs.md) · [English](home-tabs.en.md) · [日本語](home-tabs.ja.md) · **한국어**

## 등록 및 열기

`folium.registries.homeTabs`로 전체 페이지를 등록합니다. Grid와 Bravais에서는 기본 탭 뒤에 항목이 표시됩니다. TUI에는 항목이 없지만 `folium.ui.openHomeTab`으로 열 수 있습니다. 모드가 등록 중인 로컬 ID를 사용하면 호스트가 네임스페이스를 붙입니다. 기본 `order`는 500이며 동률은 ID 순으로 정렬합니다. 기본 탭 순서는 바뀌지 않습니다. 아래 개발 예제는 활성화 즉시 열리며, 배포용 모드는 명령이나 사용자 동작에서 열도록 할 수 있습니다.

```js
export default function activate(folium) {
  const page = folium.registries.homeTabs.register({
    id: 'notes',
    label: { 'zh-TW': '筆記', en: 'Notes', ja: 'メモ', ko: '메모' },
    order: 200,
    mount(container) {
      const field = document.createElement('textarea');
      field.setAttribute('aria-label', 'Notes');
      container.append(field);
      return () => field.remove();
    },
  });
  folium.ui.openHomeTab('notes');
  return () => page.unregister();
}
```

## 컨테이너와 탐색

페이지는 별도 ShadowRoot에 렌더링됩니다. 호스트가 제공한 크기에 맞춰 내부 스크롤을 설정하고 필요하면 `min-width: 0`과 `min-height: 0`을 지정하세요. `--folium-*` 테마 변수 또는 `ctx.getTheme()`과 `ctx.onChange()`를 사용할 수 있습니다. 언어를 바꾸면 새 `ctx.locale`로 다시 마운트됩니다. 호스트는 제목 표시줄을 끌 수 있도록 32px를 남깁니다.

페이지가 열려 있는 동안 기본 홈은 마운트된 상태로 남지만 조작할 수 없습니다. 페이지는 홈의 컬렉션과 카탈로그보다 위에, 로그인 창보다 아래에 표시됩니다. 컬렉션을 직접 열면 닫히지만 기록 복원으로는 닫히지 않습니다. 사용할 수 없는 기본 탭을 선택해도 페이지는 유지됩니다. 계정이나 음원 상태에 따른 등록 및 해제는 모드가 관리합니다.

## 키보드 및 포커스

열면 머리글의 해당 탭으로 포커스가 이동하고 Tab으로 내용에 진입합니다. 설정이나 명령 팔레트가 포커스를 갖고 있으면 기다립니다. 마지막 컨트롤에서 Tab을 누르면 돌아가기 버튼으로 이동하고, 그 버튼에서 Shift+Tab을 누르면 마지막 컨트롤로 돌아갑니다. 열린 ShadowRoot와 slot은 탐색하지만 닫힌 ShadowRoot와 iframe 내부는 접근하지 않습니다. 닫을 때 포커스가 페이지에 있거나 사라졌다면 열었던 요소로 복원합니다.

Grid의 Tab은 페이지가 열려 있으면 홈 탭을 전환하지 않습니다. Bravais의 F6 및 Shift+F6은 사용 가능한 기본 탭과 모드 탭을 순환하지만, 모드 입력란에서는 가로채지 않습니다. Shift나 Alt 없는 Ctrl+K(macOS는 Cmd+K)는 호스트 명령 팔레트를 엽니다. 호스트는 모드에서 `preventDefault()`를 호출한 Tab과 F6을 처리하지 않습니다.

## 마운트 해제 및 확인

페이지를 떠나면 `mount`가 반환한 정리 함수가 실행됩니다. 재생 화면처럼 홈이 숨겨져도 마운트가 해제되며, 복귀 시 페이지가 열린 상태라면 다시 마운트됩니다. 현재 항목 등록을 해제하거나 모드를 끄면 기본 홈으로 돌아갑니다. 이전 핸들은 같은 ID로 새로 등록한 항목을 해제하지 못합니다. 내보내기 창에서는 등록되지 않으며 열기를 호출하면 `ui-unavailable-in-export-context` 오류가 발생합니다.

[오프라인 홈 예제](../../dev/folium/sample-home-tab/README.md)로 포커스와 정리, 항목 제거를 확인할 수 있습니다. [재생 제어 예제](../../dev/folium/sample-playback-console/README.md)에서는 볼륨, 반복, 재생 대기열을 다룹니다. 서명되지 않은 두 예제는 기본 모드 폴더에서 자동으로 불러오지 않습니다.
