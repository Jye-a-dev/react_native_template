# React Native Template (`com.template.reactnative`)

Template ứng dụng di động React Native chuẩn sản xuất (New Architecture + Hermes V1 mặc định), cấu trúc Feature-Based Hybrid và bộ script tự động cấu hình JDK / Android Emulator đa nền tảng.

## 1. Tổng quan & Phiên bản

| Thành phần            | Phiên bản thực tế                                                                 | Ghi chú                                                                               |
| --------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| React Native          | `0.89.1`                                                                          | New Architecture (`newArchEnabled=true`) + Hermes V1 mặc định                         |
| React                 | `19.3.0`                                                                          | Functional components + hooks                                                         |
| React Native CLI      | `21.1.2`                                                                          | `@react-native-community/cli`                                                         |
| TypeScript            | `^6.0.3`                                                                          | `strict: true`, alias `@/*` -> `./src/*`                                              |
| Gradle / AGP / Kotlin | `9.4.1` / `9.2.1` / `2.3.21`                                                      | `minSdk 24`, `compileSdk 37`, `targetSdk 37`, `ndk 28.2.13676358`                     |
| Navigation            | `@react-navigation/native` `^7.5.5`, `@react-navigation/native-stack` `^7.22.0`   | Kết hợp `react-native-screens` `^4.31.0` & `react-native-safe-area-context` `^5.11.1` |
| State & Data          | `zustand` `^5.1.1`, `@tanstack/react-query` `^5.108.9`, `zod` `^4.6.7`            | Validation fail-fast cho env và API                                                   |
| Quality & Git Hooks   | ESLint `^9.39.5` (Flat), Prettier `^3.10.3`, Husky `^9.1.7`, Commitlint `^21.3.0` | Node `>= 22.11.0` (`.nvmrc`: `26`)                                                    |

## 2. Cấu trúc thư mục

```text
├── src/
│   ├── app/                  # AppProviders, RootNavigator, App root
│   ├── config/env.ts         # Validate biến môi trường fail-fast với Zod
│   └── features/
│       └── example/
│           ├── api/          # Fetch client & TanStack Query hooks
│           ├── components/   # Presentational UI components
│           ├── schemas/      # Zod schemas
│           ├── services/     # Zustand store
│           ├── types/        # Domain TypeScript types
│           └── ExampleScreen.tsx
├── scripts/
│   ├── env-utils.mjs         # Đọc .env, dò Android SDK & PORT dùng chung
│   ├── dev.mjs               # Bật emulator + Metro + run-android + tự cleanup khi thoát
│   ├── jdk-env.mjs           # Tự chọn JDK tương thích Gradle (17 -> 21 -> JBR -> 22..27)
│   ├── launch-emulator.mjs   # Tự khởi động/tái sử dụng AVD & adb reverse tcp:<PORT>
│   └── verify-bundle.mjs     # Kiểm tra Metro production bundle vào thư mục tạm
├── android/                  # Project Android (`com.template.reactnative`)
└── ios/                      # Project iOS (`com.template.reactnative`)
```

## 3. Yêu cầu môi trường & Biến `.env`

Sao chép `.env.example` sang `.env` (mặc định đã tạo sẵn):

```env
PORT=8000
APP_URL=http://localhost:8000
API_BASE_URL=http://localhost:3000/api
ANDROID_JDK_DIR=
ANDROID_AVD=
EMULATOR_HEADLESS=0
```

- `PORT`: Cổng Metro dev server và `adb reverse` (mặc định `8000`, được đọc động từ `metro.config.js` và `RCT_METRO_PORT`).
- `API_BASE_URL`: Base URL API được `babel.config.js` inject an toàn cho biến public và kiểm định bởi `src/config/env.ts` qua `zod`.
- `ANDROID_JDK_DIR` / `ANDROID_AVD`: Ghi đè thủ công JDK hoặc tên AVD nếu cần.
- `EMULATOR_HEADLESS=1`: Khởi chạy emulator không giao diện (`-no-window -no-audio -no-boot-anim`) cho CI/headless.

## 4. Cài đặt & Khởi chạy

```bash
npm install
npm run jdk:check      # Kiểm tra Gradle, JDK tương thích và Android SDK
npm run dev            # Bật/tái sử dụng emulator + Metro + run-android trên PORT + tự dọn dẹp khi thoát
npm run dev:metro      # Chỉ khởi động Metro trên PORT trong .env (mặc định 8000)
npm run start          # Chạy react-native start trực tiếp
npm run clean          # Dọn dẹp adb reverse và dừng Gradle daemon
npm run android        # Chạy Android qua jdk-env + launch-emulator
npm run ios            # Chạy iOS (chỉ hỗ trợ trên macOS)
```

> Lưu ý: Không ghi cứng `org.gradle.java.home` vào `android/gradle.properties`; luôn chạy Android qua `scripts/jdk-env.mjs` hoặc `npm run android`.

## 5. Scripts & Kiểm tra chất lượng

- `npm run type-check`: Kiểm tra TypeScript strict (`tsc --noEmit`).
- `npm run lint`: Chạy ESLint Flat Config (`eslint .`).
- `npm run format` / `npm run format:check`: Định dạng và kiểm tra Prettier.
- `npm test`: Chạy Jest unit/render tests.
- `npm run build`: Chạy `type-check` và kiểm tra đóng gói Android JS bundle (`scripts/verify-bundle.mjs`).
- `npm run emulator`: Chạy trực tiếp script `scripts/launch-emulator.mjs` (`--check`, `--headless`, `--kill-spawned`).

## 6. Quy chuẩn Commit & Pull Request

- Husky kích hoạt `pre-commit` (`npx lint-staged`) và `commit-msg` (`npx --no -- commitlint --edit "$1"`).
- Tuân thủ Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
- Mọi PR cần điền đầy đủ checklist trong `.github/pull_request_template.md`.
