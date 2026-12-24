# BEYOND SIZE — установка и сборка

## Вариант 1 (рекомендуется): готовый APK
Файл: BEYOND-SIZE.apk (подписан отладочным ключом Android, Android 6.0 и новее).
1. Скачайте BEYOND-SIZE.apk на планшет (или перенесите по USB / через облако).
2. Откройте файл. Если Android спросит — разрешите установку из этого источника
   («Настройки → Безопасность → Установка неизвестных приложений»).
3. Нажмите «Установить», затем «Открыть». Игра запускается без браузера, сразу в полноэкранном режиме.
4. Ориентация — альбомная. Способ управления выбирается в «Настройки → Способ управления» (Авто / Сенсор / Клавиатура / Мышь).

## Вариант 2: пересобрать APK из исходников (BEYOND-SIZE-project.zip)
Нужны: Node.js 20+, JDK 21, Android Studio (или Android SDK 35).
1. Распакуйте ZIP, в папке проекта выполните: npm install
2. npm run build  (создаст dist/index.html)
3. Скопируйте dist/index.html в android/app/src/main/assets/public/index.html
4. Откройте папку android в Android Studio → Build → Build APK(s)
   (или в терминале из папки android: gradle assembleDebug).
   Готовый файл: android/app/build/outputs/apk/debug/app-debug.apk

## Вариант 3: браузер
Откройте dist/index.html (полноэкранный режим и все способы управления поддерживаются).
