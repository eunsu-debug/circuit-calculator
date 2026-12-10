# 회로 계산기

회로 설계 입문용 계산기 (옴의 법칙, 전압 분배, LED 저항, RC 필터, 내 회로, 부품 선정, 가상 MCU, 회로 편집기, 신호 경로, 하네스 선정, PIC HEX 실행).

계산기 본체는 `web/index.html` 한 파일이에요. 이것만 고치면 아래 두 가지가 자동으로 만들어져요.

| 폴더 | 결과물 | Releases 이름 | 용도 |
|---|---|---|---|
| `android/` | APK | `circuit-calculator-apk-v0.2.…` | 안드로이드 폰에 설치 |
| `pc-html/` | HTML 한 파일 | `circuit-calculator-pc-v0.2.…` | 오프라인 PC에서 더블클릭 |

- `web/` — 계산기 소스 (공통)
- `fonts/` — 내장 폰트 (IBM Plex Sans KR, IBM Plex Mono, 공통)
- `tools/encrypt-my.mjs` — 내 회로 암호화 도구
- `main`에 push하면 GitHub Actions가 바뀐 쪽을 빌드해 Releases에 올려요.

## PIC HEX 실행

MPLAB X / XC8이 만든 `.hex`를 열면 PIC16F1708(1704·1705·1709 포함)의 명령어를 하나씩 실행해서 핀 타이밍도를 보여 줘요.
에뮬레이터는 `web/index.html`의 `PICEMU-BEGIN` ~ `PICEMU-END` 블록(`PIC16F1`)이고, 탭 화면은 `HEXTAB-BEGIN` ~ `HEXTAB-END`예요.
HEX 파일은 브라우저 안에서만 읽고(원하면 localStorage에 기억), 저장소에는 올리지 않아요.

```
node tools/test-pic.mjs            # 에뮬레이터 검사 (명령어, 인터럽트, 타이머, 플래시 쓰기 등)
node tools/test-pic.mjs my.hex     # 내 HEX를 2초 돌려 보기
node tools/make-demo-hex.mjs       # 탭의 공개 예제 HEX 다시 만들기 (tools/pic-asm.mjs 어셈블러 사용)
```

## 내 회로 (비밀번호 잠금)

내 회로 탭의 코드는 이 저장소에 **암호문으로만** 들어 있어요 (`web/index.html`의 `MYENC`).
비밀번호에서 PBKDF2-SHA256(600,000회)으로 키를 만들고 AES-256-GCM으로 암호화해요. 앱/페이지에서 비밀번호를 넣으면 브라우저의 WebCrypto로 풀어서 탭을 채워요.
비밀번호와 원본(`my-circuits.js`)은 저장소에 올리지 않아요.

내 회로를 고친 뒤 다시 암호화:

```
MY_PASSWORD='…' node tools/encrypt-my.mjs /비공개/경로/my-circuits.js
```

## APK 서명 키 (Repository secrets)

같은 키로 서명해야 폰에 덮어 설치(업데이트)할 수 있어요. Settings → Secrets and variables → Actions:
`KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`.
versionCode는 `100 + 실행 번호`라서 예전 빌드(0.1.x)보다 항상 커요.

## 로컬 빌드

```
# APK
sudo apt-get install -y android-sdk-platform-23 aapt dalvik-exchange zipalign apksigner
KEYSTORE=path/to.keystore KEYSTORE_PASSWORD=... KEY_ALIAS=... KEY_PASSWORD=... android/build.sh
# PC용 HTML
python3 pc-html/make-offline.py
```

## 회로 편집기

`회로 편집기` 탭에서 부품을 놓고 배선으로 이으면 바로 시뮬레이션해서 마디 전압과 부품 전류를 회로도 위에 보여 줘요.
코드는 `web/index.html` 안의 `회로 편집기` 주석 구간(`ED`)에 있어요. 그린 회로는 브라우저 localStorage(`cc_ed`, `cc_ed_saves`)에만 저장돼요.
Falstad(circuitjs)의 텍스트 내보내기를 붙여 넣어 가져올 수 있어요 (화면과 코드는 따로 만든 것이고, 글자 형식만 읽어요).
