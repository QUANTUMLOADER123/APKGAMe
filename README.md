# ОРБИТА — гравитационная аркада (APK)

Затягивающая одно-пальцевая аркада про прыжки между небесными телами:
оторвись от орбиты, попади в зону захвата следующей планеты, собери искры,
лови комбо и не суйся в луч пульсара.

## Игра

- **Тап** — оторваться от орбиты (линия прицела показывает, куда уведёт).
- **Удержание в полёте** — фокус: время замедляется, пока хватает шкалы.
- Опасности: чёрные дыры (слинксот-мани и горизонт), лучи пульсаров,
  раздувающиеся красные гиганты, дрейфующие астероиды, разрыв связи (трос).
- Искры × комбо, усилители: щит, магнит, варп. Рекорд, суммарный счёт
  и открытые корабли-скины сохраняются через SharedPreferences.
- Весь звук процедурный (WebAudio): эмбиент, щелчки, захваты, взрывы.

Технически: HTML5-канвас + чистая JS-симуляция (детерминированный PRNG),
обёрнутая в нативный APK (WebView, полноэкранный, портретный).

## Репозиторий

```
game/        исходники игры (index.html, sim.js — ядро, game.js — вид/звук/UI)
apk/         Android-проект: AndroidManifest.xml, res/, smali-обёртка
scripts/     build_apk.sh, verify_apk.py (структура+подписи), check_refs.py (ссылки dex)
tests/       sim_test.js (физика/генерация/ИИ-проходимость), dom_smoke.js (UI-цикл)
tools/       тулчейн (см. ниже), sign_apk.mjs, driver/BuildDex.java
keystore/    ключ подписи релиза (self-signed, пароль orbita123)
```

## Сборка APK без Android SDK

Тулчейн ставится один раз (нужен доступ к npm и PyPI):

```bash
python3 -m venv tools/venv && tools/venv/bin/pip install jdk4py      # Java (jre + keytool)
cd tools && npm install aaptjs3 apktool-jar apk_sign_ts && cd ..     # aapt2, smali, подпись
git clone --filter=blob:none --sparse https://github.com/Sable/android-platforms tools/android-platforms
cd tools/android-platforms && git sparse-checkout set android-33 && cd ../..
JH=$(tools/venv/bin/python -c "import jdk4py; print(jdk4py.JAVA_HOME)")
"$JH/bin/java" -cp tools/tools.jar com.sun.tools.javac.Main \        # javac из tools.jar (npm dataslope-tools-jar)
  -bootclasspath tools/android-platforms/android-33/android.jar \
  -d tools/driver tools/driver/BuildDex.java
# framework для apktool (один раз):
"$JH/bin/java" -cp tools/node_modules/apktool-jar/bin/apktool_2.4.1.jar \
  brut.apktool.Main if tools/android-platforms/android-28/android.jar
```

Сборка и проверки:

```bash
bash scripts/build_apk.sh        # -> build/orbita-1.0.0.apk
node tests/sim_test.js           # физика и проходимость (20 тестов)
node tests/dom_smoke.js          # жизненный цикл UI
```

Пайплайн: `smali → dex` (SmaliBuilder из apktool), `aapt2 link` с android.jar
(манифест+ресурсы+ассеты), подпись `v1+v2+v3` (apk_sign_ts), затем
`verify_apk.py` (структура, дайджесты, signing block) и `check_refs.py`
(все методы/поля dex сверяются с android.jar — защита от NoSuchMethodError).

## Релиз

Релиз: https://github.com/QUANTUMLOADER123/APKGAMe/releases/tag/orbita-v1.0.0

APK лежит в `dist/orbita-1.0.0.apk` (сборочному окружению недоступен хост
`uploads.github.com`, поэтому ассет релиза — ссылка на файл в репозитории).
При обновлении версии:

```bash
VERSION_NAME=1.0.1 bash scripts/build_apk.sh
cp build/orbita-1.0.1.apk dist/ && git add dist && git commit -m "dist: 1.0.1"
git push origin arena/65e41947-apkgame
gh release create orbita-v1.0.1 --target arena/65e41947-apkgame --title "ОРБИТА v1.0.1" --notes "..."
```

Установка: открыть APK на Android (minSdk 23 / Android 6+), разрешить установку
из неизвестных источников. В Play не публикуется — только sideload.
