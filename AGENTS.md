# Hướng dẫn cho AI Agents (`react_native_template`)

## 1. Ngữ cảnh & Stack chính

- **Framework**: React Native `0.89.1`, React `19.3.0`, New Architecture (`newArchEnabled=true`) + Hermes V1 mặc định.
- **Ngôn ngữ**: TypeScript `strict: true`, path alias `@/*` -> `./src/*` (đồng bộ `tsconfig.json`, `babel.config.js`, `jest.config.js`).
- **Thư viện cốt lõi**: `@react-navigation/native-stack`, `react-native-screens`, `react-native-safe-area-context`, `zustand`, `@tanstack/react-query`, `zod`, `dotenv`.
- **Identifier cố định**: `applicationId` (Android) và `PRODUCT_BUNDLE_IDENTIFIER` (iOS) bắt buộc là `com.template.reactnative`.

## 2. Kiến trúc Feature-Based Hybrid (`src/`)

- `src/app/`: Khởi tạo `AppProviders` (`SafeAreaProvider`, `QueryClientProvider`, `NavigationContainer`), `RootNavigator`, `App.tsx`.
- `src/config/env.ts`: Validate biến môi trường fail-fast bằng `zod` (`PORT`, `APP_URL`, `API_BASE_URL`). Tuyệt đối không hardcode secret.
- `src/features/<feature>/`: Tổ chức theo module gồm `api/`, `components/`, `schemas/`, `services/`, `types/` và screen mỏng `<Feature>Screen.tsx`.
- Mọi fetch client dùng `@tanstack/react-query`, parse response bằng `zod`, state UI cục bộ dùng `zustand`.

## 3. Quy tắc cấm tuyệt đối

- KHÔNG tắt New Architecture (`newArchEnabled=false`), KHÔNG tắt Hermes V1.
- KHÔNG dùng `StyleSheet.absoluteFillObject` (dùng `StyleSheet.absoluteFill`), KHÔNG dùng Chrome Remote JS Debugger.
- KHÔNG ghi `org.gradle.java.home` vào `android/gradle.properties`; không commit `android/local.properties` hoặc `.env`.
- KHÔNG sửa `PORT=8000` mặc định trong `.env` / `.env.example`; chỉ truyền biến tạm qua child process khi chạy test.
- KHÔNG tạo thêm file `.md` ngoài 4 file quy định: `README.md`, `AGENTS.md`, `CLAUDE.md`, `.github/pull_request_template.md`.

## 4. Quy trình Android, JDK & Emulator

- `npm run dev` chạy `scripts/dev.mjs`: tự bật/tái sử dụng emulator (`launch-emulator.mjs`), mở Metro trên `PORT`, chạy `react-native run-android --no-packager --port <port>` qua `jdk-env.mjs` (ưu tiên JDK `17 -> 21 -> JBR -> 22..27`), và tự dọn dẹp Metro, `adb reverse`, Gradle daemon, cùng emulator do nó khởi chạy khi thoát.
- Dùng `npm run clean` để xóa `adb reverse` và dừng Gradle daemon; dùng `npm run dev:metro` hoặc `npm run start` khi chỉ cần Metro.
- `metro.config.js` đọc động `PORT` từ `.env` / `process.env.PORT`; `jdk-env.mjs` & `launch-emulator.mjs` tự mở rộng `{PORT}`, export `RCT_METRO_PORT` và cấu hình `adb reverse`.
- Trên Windows PowerShell 5.1, luôn dùng `npm.cmd` / `npx.cmd` hoặc `cmd /c "..."`.

## 5. Kiểm tra bắt buộc trước khi kết thúc

- Chạy `npm run type-check`, `npm run lint`, `npm run format:check`, `npm test`, `node scripts/jdk-env.mjs --check`.
- Format code qua `npm run format` và tuân thủ Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
- Chỉ báo cáo phiên bản, đường dẫn và kết quả lệnh đã quan sát trực tiếp sau lần chỉnh sửa cuối cùng.
