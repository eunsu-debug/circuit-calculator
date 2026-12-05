#!/usr/bin/env node
// 내 회로 원본(비공개 JS)을 비밀번호로 암호화해 web/index.html 의 MYENC 자리에 넣어요.
// 사용: MY_PASSWORD='...' node tools/encrypt-my.mjs <비공개 my-circuits.js 경로>
//  (MY_PASSWORD 가 없으면 터미널에서 물어봐요. 비밀번호와 원본은 저장소에 올리지 마세요.)
import { readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as wc } from 'node:crypto';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const src = process.argv[2];
if (!src) { console.error('usage: node tools/encrypt-my.mjs <my-circuits.js>'); process.exit(1); }
const html = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'index.html');
let pw = process.env.MY_PASSWORD;
if (!pw) pw = await new Promise(r => { const rl = createInterface({ input: process.stdin, output: process.stdout }); rl.question('비밀번호: ', a => { rl.close(); r(a); }); });
if (!pw || pw.length < 8) { console.error('비밀번호는 8자 이상'); process.exit(1); }
const it = 600000, s = wc.getRandomValues(new Uint8Array(16)), iv = wc.getRandomValues(new Uint8Array(12));
const km = await wc.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
const key = await wc.subtle.deriveKey({ name: 'PBKDF2', salt: s, iterations: it, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const ct = new Uint8Array(await wc.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(readFileSync(src, 'utf8'))));
const b = u => Buffer.from(u).toString('base64');
const blob = JSON.stringify({ v: 1, it, s: b(s), iv: b(iv), ct: b(ct) });
const page = readFileSync(html, 'utf8'), re = /\/\*MYENC\*\/[\s\S]*?\/\*\/MYENC\*\//;
if (!re.test(page)) { console.error('MYENC marker not found in web/index.html'); process.exit(1); }
writeFileSync(html, page.replace(re, () => `/*MYENC*/${blob}/*/MYENC*/`));
console.log(`encrypted ${src} -> web/index.html (${ct.length} bytes ciphertext)`);
