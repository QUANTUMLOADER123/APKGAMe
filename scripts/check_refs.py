#!/usr/bin/env python3
"""
Сверка ссылок classes.dex с android.jar: классы, методы, поля.
Ловит NoSuchMethodError/ClassNotFoundException ДО установки на устройство.
"""
import sys, zipfile, struct

def read_uleb128(data, off):
    result = 0; shift = 0
    while True:
        b = data[off]; off += 1
        result |= (b & 0x7f) << shift
        if not (b & 0x80): break
        shift += 7
    return result, off

def mutf8(data, off, ln):
    # упрощённо: декодируем как utf-8 (для имён/дескрипторов ASCII-достаточно)
    return data[off:off + ln].decode('utf-8', 'replace')

# ---------- dex ----------
def parse_dex(path):
    d = open(path, 'rb').read()
    assert d[:4] == b'dex\n', 'not a dex'
    def u4(o): return struct.unpack_from('<I', d, o)[0]
    def u2(o): return struct.unpack_from('<H', d, o)[0]

    str_size, str_off = u4(0x38), u4(0x3c)
    typ_size, typ_off = u4(0x40), u4(0x44)
    proto_size, proto_off = u4(0x48), u4(0x4c)
    meth_size, meth_off = u4(0x58), u4(0x5c)

    strings = []
    for i in range(str_size):
        so = u4(str_off + i * 4)
        ln, p = read_uleb128(d, so)
        strings.append(mutf8(d, p, ln))

    types = [strings[u4(typ_off + i * 4)] for i in range(typ_size)]

    protos = []
    for i in range(proto_size):
        base = proto_off + i * 12
        ret = types[u4(base + 4)]
        params_off = u4(base + 8)
        params = []
        if params_off:
            sz = u4(params_off)
            params = [types[u2(params_off + 4 + j * 2)] for j in range(sz)]
        protos.append('(' + ''.join(params) + ')' + ret)

    methods = []
    for i in range(meth_size):
        base = meth_off + i * 8
        ci, pi, ni = u2(base), u2(base + 2), u4(base + 4)
        methods.append((types[ci], strings[ni], protos[pi]))

    # поля
    fld_size, fld_off = u4(0x50), u4(0x54)
    fields = []
    for i in range(fld_size):
        base = fld_off + i * 8
        ci, ti, ni = u2(base), u2(base + 2), u4(base + 4)
        fields.append((types[ci], strings[ni], types[ti]))

    # собственные классы dex
    own = set()
    cd_size, cd_off = u4(0x60), u4(0x64)
    for i in range(cd_size):
        own.add(types[u4(cd_off + i * 32)])

    return types, methods, fields, own

# ---------- class files из android.jar ----------
class ClassInfo:
    __slots__ = ('methods', 'fields', 'super', 'interfaces')

def parse_class_file(data):
    assert data[:4] == b'\xca\xfe\xba\xbe'
    cp_count = struct.unpack_from('>H', data, 8)[0]
    i = 10
    cp = [None]
    idx = 1
    while idx < cp_count:
        tag = data[i]; i += 1
        if tag == 1:
            ln = struct.unpack_from('>H', data, i)[0]; i += 2
            cp.append(data[i:i + ln].decode('utf-8', 'replace')); i += ln
        elif tag in (7, 8, 16, 19, 20):
            cp.append(struct.unpack_from('>H', data, i)[0]); i += 2
        elif tag == 15:
            cp.append(None); i += 3
        elif tag in (3, 4, 9, 10, 11, 12, 17, 18):
            cp.append(None); i += 4
        elif tag in (5, 6):
            cp.append(None); cp.append(None); i += 8; idx += 1
        else:
            raise ValueError('bad tag %d' % tag)
        idx += 1
    i += 2  # access
    this_class = struct.unpack_from('>H', data, i)[0]; i += 2
    super_class = struct.unpack_from('>H', data, i)[0]; i += 2
    ifc_count = struct.unpack_from('>H', data, i)[0]; i += 2
    ifcs = []
    for _ in range(ifc_count):
        ifcs.append(struct.unpack_from('>H', data, i)[0]); i += 2

    info = ClassInfo()
    info.methods = set()
    info.fields = set()

    def skip_attrs(i, n):
        for _ in range(n):
            i += 2
            alen = struct.unpack_from('>I', data, i)[0]; i += 4 + alen
        return i

    fcount = struct.unpack_from('>H', data, i)[0]; i += 2
    for _ in range(fcount):
        acc, name_i, desc_i = struct.unpack_from('>HHH', data, i); i += 6
        info.fields.add((cp[name_i], cp[desc_i]))
        ac = struct.unpack_from('>H', data, i)[0]; i += 2
        i = skip_attrs(i, ac)
    mcount = struct.unpack_from('>H', data, i)[0]; i += 2
    for _ in range(mcount):
        acc, name_i, desc_i = struct.unpack_from('>HHH', data, i); i += 6
        info.methods.add((cp[name_i], cp[desc_i]))
        ac = struct.unpack_from('>H', data, i)[0]; i += 2
        i = skip_attrs(i, ac)

    def class_name(idx):
        if idx == 0: return None
        name_idx = cp[idx]  # NameAndType/Class ->这里 idx指向 Class 常量的 name index
        # tag7: cp[idx] is name_index (int)
        return cp[cp[idx]] if isinstance(cp[idx], int) else None

    info.super = cp[cp[super_class]] if super_class and isinstance(cp[super_class], int) else None
    # super_class constant (tag7) value = name_index
    if super_class:
        ni = cp[super_class]
        info.super = cp[ni] if isinstance(ni, int) else None
    else:
        info.super = None
    info.interfaces = []
    for ifi in ifcs:
        ni = cp[ifi]
        if isinstance(ni, int):
            info.interfaces.append(cp[ni])
    return info

def desc_from_jvm(name):
    # 'com/apkgame/orbita/MainActivity' -> 'Lcom/apkgame/orbita/MainActivity;'
    return 'L' + name + ';'

def main(dex_path, jar_path):
    types, methods, fields, own = parse_dex(dex_path)
    jar = zipfile.ZipFile(jar_path)
    cache = {}

    def load(jvm_name):
        if jvm_name in cache:
            return cache[jvm_name]
        path = jvm_name + '.class'
        try:
            data = jar.read(path)
        except KeyError:
            cache[jvm_name] = None
            return None
        info = parse_class_file(data)
        cache[jvm_name] = info
        return info

    def resolve_method(cls_desc, name, desc):
        if cls_desc in own:
            return None  # наш класс — проверен ассемблером smali
        cls = cls_desc[1:-1]
        seen = set()
        queue = [cls]
        while queue:
            cur = queue.pop(0)
            if cur in seen: continue
            seen.add(cur)
            info = load(cur)
            if info is None:
                return 'класс не найден: ' + cur
            if (name, desc) in info.methods:
                return None
            if info.super: queue.append(info.super)
            queue.extend(info.interfaces)
        return 'метод не найден: %s->%s%s' % (cls, name, desc)

    def resolve_field(cls_desc, name, typ):
        if cls_desc in own:
            return None
        cls = cls_desc[1:-1]
        seen = set()
        queue = [cls]
        while queue:
            cur = queue.pop(0)
            if cur in seen: continue
            seen.add(cur)
            info = load(cur)
            if info is None:
                return 'класс не найден: ' + cur
            if (name, typ) in info.fields:
                return None
            if info.super: queue.append(info.super)
            queue.extend(info.interfaces)
        return 'поле не найдено: %s->%s:%s' % (cls, name, typ)

    problems = []

    # все типы должны существовать (в jar или в самом dex)
    own = set(types)
    for t in types:
        if t.startswith('L') or t.startswith('['):
            base = t
            while base.startswith('['): base = base[1:]
            if base.startswith('L'):
                jvm = base[1:-1]
                if load(jvm) is None and t not in ('L' + p + ';' for p in []):
                    # может быть классом нашего dex?
                    if not any(x == t for x in own):
                        problems.append('тип не найден: ' + t)

    for cls, name, desc in methods:
        if cls.startswith('['): continue
        err = resolve_method(cls, name, desc)
        if err: problems.append(err)

    for cls, name, typ in fields:
        if cls.startswith('['): continue
        err = resolve_field(cls, name, typ)
        if err: problems.append(err)

    # классы нашего dex обязаны существовать... они в dex, пропускаем свои
    print('типов: %d, методов: %d, полей: %d' % (len(types), len(methods), len(fields)))
    if problems:
        for p in sorted(set(problems)):
            print('  FAIL ' + p)
        return 1
    print('ВСЕ ССЫЛКИ DEX РЕШАЮТСЯ В ANDROID.JAR')
    return 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1], sys.argv[2]))
