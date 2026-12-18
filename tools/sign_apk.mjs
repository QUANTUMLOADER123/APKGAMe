// Подпись APK: v1 (JAR) + v2 + v3 через apk_sign_ts.
// Запуск из корня: node tools/sign_apk.mjs <unsigned.apk> <signed.apk>
import { readFileSync, writeFileSync } from 'node:fs';
import { ApkSigner, SigningKey, convertToPEM } from 'apk_sign_ts';

const [inApk, outApk] = process.argv.slice(2);
if (!inApk || !outApk) {
  console.error('usage: node tools/sign_apk.mjs <unsigned.apk> <signed.apk>');
  process.exit(2);
}

const apk = new Uint8Array(readFileSync(inApk));
const ks = new Uint8Array(readFileSync(new URL('../keystore/game.jks', import.meta.url)));
const { privateKey, certificate } = await convertToPEM(ks, 'orbita123', 'jks');
const signer = new ApkSigner({ signingKey: SigningKey.fromPEM(privateKey, certificate) });
const { signedApk } = await signer.sign(apk);
writeFileSync(outApk, signedApk);
console.log('signed: ' + outApk + ' (' + signedApk.length + ' bytes)');
