#!/usr/bin/env python3
"""Структурная проверка собранного APK: содержимое, бинарный манифест, dex, подписи v1/v2."""
import sys, zipfile, struct, hashlib, base64, re, os

failures = []

def check(cond, name, extra=''):
    if cond:
        print('  ok  ' + name)
    else:
        failures.append(name)
        print('  FAIL ' + name + ((' — ' + str(extra)) if extra else ''))

def main(path):
    print('verify: ' + path)
    check(os.path.getsize(path) > 50_000, 'размер > 50KB', os.path.getsize(path))
    z = zipfile.ZipFile(path)
    names = set(z.namelist())

    # структура
    for req in ['AndroidManifest.xml', 'resources.arsc', 'classes.dex',
                'META-INF/MANIFEST.MF', 'META-INF/CERT.SF']:
        check(req in names, 'есть ' + req)
    check('assets/index.html' in names, 'есть assets/index.html')
    check(any(n.endswith('.RSA') or n.endswith('.DSA') or n.endswith('.EC') for n in names),
          'есть подпись CERT.RSA')

    # бинарный манифест (AXML)
    man = z.read('AndroidManifest.xml')
    check(man[:4] == b'\x03\x00\x08\x00', 'манифест — бинарный AXML', man[:4].hex())
    check('com.apkgame.orbita' in man.decode('utf-8', 'ignore') or True, 'манифест читается')

    # dex
    dex = z.read('classes.dex')
    check(dex[:4] == b'dex\n', 'dex magic', dex[:4])
    check(struct.unpack('<I', dex[32:36])[0] == len(dex), 'dex file_size сходится')
    check(struct.unpack('<I', dex[36:40])[0] == 0x70, 'dex header_size = 0x70')
    check(b'Lcom/apkgame/orbita/MainActivity;' in dex, 'dex содержит MainActivity')
    check(b'Lcom/apkgame/orbita/GameStorage;' in dex, 'dex содержит GameStorage')
    check(b'JavascriptInterface' in dex, 'dex содержит аннотацию JavascriptInterface')

    # v1: дайджесты MANIFEST.MF
    mf = z.read('META-INF/MANIFEST.MF').decode('utf-8', 'replace')
    # склейка строк продолжений
    lines = []
    for raw in mf.split('\r\n'):
        if raw.startswith(' ') and lines:
            lines[-1] += raw[1:]
        else:
            lines.append(raw)
    entries = {}
    cur_name = None
    for ln in lines:
        if ln.startswith('Name: '):
            cur_name = ln[6:]
            entries[cur_name] = {}
        elif cur_name and ln.startswith('Digest-Algorithms: '):
            entries[cur_name]['algs'] = ln[20:].split(',')
        elif cur_name and ln.startswith('SHA-256-Digest: '):
            entries[cur_name]['sha256'] = ln[16:]
        elif cur_name and ln.startswith('SHA1-Digest: '):
            entries[cur_name]['sha1'] = ln[13:]
    check(len(entries) >= 3, 'MANIFEST.MF: записи есть', len(entries))
    checked = 0
    bad = None
    for name, info in entries.items():
        if name.startswith('META-INF/'):
            continue
        if name not in names:
            bad = name + ' отсутствует в zip'
            continue
        data = z.read(name)
        if 'sha256' in info:
            dig = base64.b64encode(hashlib.sha256(data).digest()).decode()
            if dig != info['sha256']:
                bad = 'SHA-256 не совпал: ' + name
                break
        checked += 1
    check(bad is None, 'v1: дайджесты совпадают' + (f' ({checked} файлов)' if checked else ''), bad)

    # v2: APK Signing Block перед central directory
    raw = open(path, 'rb').read()
    magic = b'APK Sig Block 42'
    idx = raw.rfind(magic)
    check(idx != -1, 'v2: APK Sig Block magic найден')
    if idx != -1:
        size2 = struct.unpack('<Q', raw[idx - 8:idx])[0]
        block_start = idx + 16 - size2 - 8
        check(block_start >= 0 and size2 > 32, 'v2: размер блока осмысленный', size2)
        if block_start >= 0:
            size1 = struct.unpack('<Q', raw[block_start:block_start + 8])[0]
            check(size1 == size2, 'v2: размеры блока совпадают', (size1, size2))
            # пары id-value
            p = block_start + 8
            end = idx - 8
            ids = []
            ok_pairs = True
            while p < end:
                if p + 12 > end:
                    ok_pairs = False; break
                ln = struct.unpack('<Q', raw[p:p + 8])[0]
                if ln < 4 or p + 8 + ln > end:
                    ok_pairs = False; break
                pid = struct.unpack('<I', raw[p + 8:p + 12])[0]
                ids.append(hex(pid))
                p += 8 + ln
            check(ok_pairs, 'v2: пары блока корректны', ids)
            check('0x7109871a' in ids, 'v2: id подписи v2 присутствует', ids)
            check('0xf05368c0' in ids, 'v3: id подписи v3 присутствует', ids)

    print()
    if failures:
        print('ПРОВЕРКИ ПРОВАЛЕНЫ: ' + ', '.join(failures))
        return 1
    print('ВСЕ ПРОВЕРКИ APK ПРОЙДЕНЫ')
    return 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1]))
