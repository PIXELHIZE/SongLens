# SongLens

[한국어](README.md) · [English](README.en.md) · [日本語](README.ja.md) · [Français](README.fr.md)

Windows와 macOS에서 지금 재생 중인 노래를 단축키로 찾는 앱입니다. 브라우저나 게임을 켜 둔 채 빠른 패널을 열면 곡 제목과 아티스트를 확인할 수 있습니다.

## 시작하기

### Windows 10·11 x64

1. [최신 릴리스](https://github.com/PIXELHIZE/SongLens/releases/latest)에서 Windows x64 실행 파일을 내려받습니다.
2. 파일을 계속 사용할 폴더에 두고 한 번 실행합니다.
3. 음악을 재생하고 `Ctrl+Shift+Space`를 누릅니다. 검색 결과에서 곡 정보를 복사하거나 곡 페이지를 열 수 있습니다.

다음 Windows 로그인부터 SongLens가 시스템 트레이에서 시작합니다. 자동 시작은 기본 창의 **설정 → Windows 로그인 시 자동 시작**에서 끌 수 있습니다. 실행 파일을 옮겼다면 새 위치에서 한 번 실행하세요.

### macOS 15 이상

1. [최신 릴리스](https://github.com/PIXELHIZE/SongLens/releases/latest)에서 Apple Silicon은 `macOS-arm64.zip`, Intel Mac은 `macOS-x64.zip`으로 끝나는 파일을 선택합니다. 칩 종류는 Apple 메뉴의 **이 Mac에 관하여**에서 확인할 수 있습니다.
2. 압축을 풀고 **SongLens.app**을 **응용 프로그램** 폴더로 옮겨 실행합니다. 현재 Mac 배포본은 Apple 공증을 받지 않았습니다. 처음 실행할 때 macOS가 차단하면 시스템 설정의 **개인정보 보호 및 보안**에서 해당 앱의 열기를 승인할 수 있습니다.
3. 음악을 재생하고 `Control+Shift+Space`를 누릅니다. 처음 검색할 때 SongLens의 **시스템 오디오 녹음**을 허용합니다. 권한 변경 후에도 소리가 잡히지 않으면 메뉴 막대에서 앱을 종료한 뒤 다시 엽니다.

## 단축키

| 기본 단축키 | 동작 |
| --- | --- |
| `Alt+Space` | 빠른 패널 열기 또는 숨기기 |
| `Ctrl+Shift+Space` | 빠른 패널을 열고 바로 검색 |
| `Enter` | 검색 화면에서 검색 시작 또는 취소 |
| `Esc` | 빠른 패널 닫기 또는 설정에서 돌아가기 |

빠른 패널은 상단을 드래그해 옮길 수 있습니다. 두 전역 단축키는 기본 창의 설정에서 바꿀 수 있습니다.

Mac에서는 `Alt`가 `Option`, `Ctrl`이 `Control`입니다.

## 곡을 찾는 방식

먼저 재생음의 오디오 지문을 Shazam에서 조회합니다. 짧은 구간으로 곡을 찾지 못하면 다음 구간까지 듣습니다. 공연이나 커버처럼 원곡과 소리가 다른 경우에는 다국어 Whisper가 가사를 받아쓰고, Apple Music에서 찾은 후보를 LRCLIB의 가사와 대조합니다. 여기서도 일치하는 곡이 없으면 새 구간을 한 번 더 듣습니다.

일본어는 일본 카탈로그를 먼저 검색하고 한자와 가나의 발음도 비교합니다. 가사만으로 여러 가수의 버전을 구분하기 어려울 때는 곡명만 표시합니다.

## 가사 모델과 데이터

가사 검색을 처음 사용할 때 약 574 MB의 Whisper 모델을 자동으로 내려받아 PC에 저장합니다. 설정에서 **가사로 다시 찾기**를 끄거나 **가사 인식 언어**를 직접 지정할 수 있습니다.

오디오는 검색 중에만 캡처하고, 가사 받아쓰기도 PC에서 처리합니다. Shazam에는 오디오 지문을, Apple에는 짧은 가사 구절을, LRCLIB에는 후보 곡의 제목과 아티스트를 보냅니다. 받아쓰기 임시 파일은 처리 후 삭제합니다.

## 소스에서 실행하기

Node.js 22.12 이상과 인터넷 연결이 필요합니다. Windows 가사 인식 엔진에는 Microsoft Visual C++ x64 런타임이 필요합니다. Mac에서는 Xcode Command Line Tools와 CMake로 첫 실행 때 가사 인식 엔진을 빌드합니다. [Windows 런타임 다운로드](https://learn.microsoft.com/ko-kr/cpp/windows/latest-supported-vc-redist)

```powershell
npm.cmd ci
npm.cmd start
```

Mac 터미널에서는 `npm ci`와 `npm start`를 실행합니다. 테스트는 `npm test`, 빌드는 각 운영체제에서 `npm run package:win` 또는 `npm run package:mac`으로 진행합니다. 빌드 결과는 `dist/`에 생성됩니다.

## 라이선스

SongLens 소스 코드는 MIT 라이선스로 배포합니다. 사용한 라이브러리와 글꼴에는 각각의 라이선스가 적용됩니다. [MIT 라이선스](LICENSE) · [GSAP](https://gsap.com/standard-license/) · [Pretendard](assets/fonts/Pretendard-LICENSE.txt)
