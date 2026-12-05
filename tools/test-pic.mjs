// PIC 에뮬레이터 검사:  node tools/test-pic.mjs   (web/index.html 안의 PICEMU 블록을 꺼내 실행)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { assemble, toHex } from './pic-asm.mjs';
const root = path.dirname(fileURLToPath(import.meta.url));
const srcFile = process.env.PICEMU_SRC || path.join(root, '../web/index.html');
const html = fs.readFileSync(srcFile, 'utf8');
const blk = /\/\*PICEMU-BEGIN[\s\S]*?\/\*PICEMU-END\*\//.exec(html); if (!blk) throw new Error('PICEMU 블록 없음');
const PIC = new Function(blk[0] + ';return PIC16F1')();
const A0 = PIC.create().A;
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('  실패: ' + m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m}: ${a} (기대 ${b} ±${tol})`);
const CFG = { 0x8007: 0x3FE4 & ~0x18, 0x8008: 0x3FFF };   // INTOSC, WDT 끔
const mk = (src, cfg = CFG) => { const { words, labels } = assemble(src, A0); const m = PIC.create({ hex: toHex(words, cfg) }); return { m, labels }; };
const test = (name, fn) => { const f0 = fails; fn(); console.log((fails === f0 ? '통과  ' : '실패  ') + name); };

test('산술 플래그', () => {
  const { m } = mk(`
    movlw 0x20
    movwf 0x70
    movlw 0x10
    subwf 0x70,w      ; 0x20-0x10 = 0x10, C=1
    movwf 0x71
    movf STATUS,w
    movwf 0x72
    movlw 0x30
    subwf 0x70,w      ; 0x20-0x30 = 0xF0, C=0
    movwf 0x73
    movf STATUS,w
    movwf 0x74
    movlw 0xF8
    addlw 0x08        ; 0 → Z=1 C=1 DC=1
    movf STATUS,w
    movwf 0x75
    movlw 5
    sublw 5           ; Z=1, C=1
    movf STATUS,w
    movwf 0x76
    movlw 0x81
    movwf 0x77
    bcf STATUS,0
    rlf 0x77,f        ; 0x02, C=1
    rlf 0x77,f        ; 0x05
    asrf 0x70,w       ; 0x10
    movwf 0x78
    movlw 0xFF
    movwf 0x79
    bsf STATUS,0
    movlw 0
    addwfc 0x79,f     ; 0xFF+0+1 = 0, C=1
    movf STATUS,w
    movwf 0x7A
  h: goto h`);
  m.run(0.01);
  ok(m.data[0x71] === 0x10 && (m.data[0x72] & 1) === 1, 'SUBWF 빌림 없음');
  ok(m.data[0x73] === 0xF0 && (m.data[0x74] & 1) === 0, 'SUBWF 빌림');
  ok((m.data[0x75] & 7) === 7, 'ADDLW Z/DC/C');
  ok((m.data[0x76] & 5) === 5, 'SUBLW Z/C');
  ok(m.data[0x77] === 0x05, 'RLF: ' + m.data[0x77]);
  ok(m.data[0x78] === 0x10, 'ASRF');
  ok(m.data[0x79] === 0 && (m.data[0x7A] & 5) === 5, 'ADDWFC');
});

test('LED 깜빡이: 지연 루프 주기', () => {
  // 안쪽 루프 3사이클*250 근처, 바깥 200회 → 한 번 토글 주기를 사이클 수로 정확히 비교
  const { m } = mk(`
    banksel OSCCON
    movlw 0x6A
    movwf OSCCON        ; 4 MHz → 1 사이클 = 1 us
    banksel ANSELC
    clrf ANSELC
    banksel TRISC
    bcf TRISC,0
    banksel LATC
  loop: movlw 1
    xorwf LATC,f
    call delay
    goto loop
  delay: movlw 200
    movwf 0x71
  d1: movlw 250
    movwf 0x70
  d2: decfsz 0x70,f
    goto d2
    decfsz 0x71,f
    goto d1
    return`);
  const ev = []; m.onPin = (p, d, t) => { if (p === 'RC0' && d.mode === 'out') ev.push([t, d.level]); };
  m.run(1);
  // 안쪽: 249*(1+2)+2 = 749, +movlw/movwf 2 → 바깥 한 바퀴 751+3(decfsz+goto) 마지막은 2
  const outer = 199 * (2 + 749 + 3) + (2 + 749 + 2);
  const period = 2 + outer + 2 /*return*/ + 2 /*call*/ + 2 /*goto*/ + 2 /*movlw, xorwf*/;
  ok(ev.length > 5, '토글 횟수 ' + ev.length);
  near((ev[3][0] - ev[2][0]) * 1e6, period, 0.01, '토글 간격(us)');
  ok(ev[1][1] === 1 && ev[2][1] === 0, '레벨 번갈아');
});

test('IOC 인터럽트 + 섀도 복원 + 풀업', () => {
  const { m } = mk(`
    goto main
    nop
    nop
    nop
  isr: banksel IOCAF          ; org 4
    btfss IOCAF,2
    retfie
    bcf IOCAF,2
    banksel LATC
    bsf LATC,1
    movlw 0x99                ; ISR이 W를 망가뜨려도 RETFIE가 되돌림
    retfie
  main: banksel ANSELA
    clrf ANSELA
    clrf ANSELC
    banksel TRISC
    movlw 0xF0
    movwf TRISC
    banksel WPUC
    movlw 0x20
    movwf WPUC
    banksel OPTION_REG
    bcf OPTION_REG,7
    banksel IOCAP
    bsf IOCAP,2
    bsf INTCON,3
    bsf INTCON,7
    movlw 0x42
  spin: banksel PORTC
    btfsc PORTC,5             ; RC5: 떠 있고 풀업 → 1
    bsf 0x70,0
    btfss PORTC,6             ; RC6: 떠 있고 풀업 꺼짐 → 0
    bsf 0x70,1
    movwf 0x71
    goto spin`);
  m.setPin('RA2', 0); m.run(0.01);
  ok(m.pin('RC1').level === 0, '인터럽트 전 RC1 LOW');
  ok(m.data[0x70] === 3, '풀업 읽기 ' + m.data[0x70]);
  m.setPin('RA2', 1); m.run(0.02);
  ok(m.pin('RC1').level === 1, 'IOC 뒤 RC1 HIGH'); ok(m.irqCount === 1, 'ISR 1회: ' + m.irqCount);
  ok(m.data[0x71] === 0x42, 'W 섀도 복원: ' + m.data[0x71]);
  m.setPin('RA2', 0); m.setPin('RA2', 1); m.run(0.03); ok(m.irqCount === 2, '두 번째 상승 엣지');
});

test('타이머0 / 타이머2 인터럽트 주기', () => {
  const { m } = mk(`
    goto main
    nop
    nop
    nop
  isr: btfss INTCON,2
    goto t2
    bcf INTCON,2
    incf 0x70,f
  t2: banksel PIR1
    btfss PIR1,1
    retfie
    bcf PIR1,1
    incf 0x71,f
    retfie
  main: banksel OSCCON
    movlw 0x6A
    movwf OSCCON
    movlw 0xD1              ; TMR0 내부 클럭, 프리스케일 1:4 → 1024 us마다 넘침
    movwf OPTION_REG
    banksel PR2
    movlw 249
    movwf PR2
    movlw 0x4D              ; 켬, 프리 1:4, 포스트 1:10 → 250*4*10 = 10 ms
    movwf T2CON
    banksel PIE1
    bsf PIE1,1
    movlw 0xE0
    movwf INTCON
  h: goto h`);
  m.run(1.0);
  near(m.data[0x70], Math.floor(1e6 / 1024) & 255, 1, 'TMR0 넘침 횟수(하위 8비트)');
  near(m.data[0x71], 100, 1, 'TMR2 인터럽트 횟수');
});

test('플래시 지우기/쓰기/읽기 + 리셋 뒤 유지', () => {
  const { m } = mk(`
    banksel PMADRL
    movlw 0xE0
    movwf PMADRL
    movlw 0x0F
    movwf PMADRH
    movlw 0x14
    movwf PMCON1          ; FREE, WREN
    call unlock
    movlw 0x24
    movwf PMCON1          ; LWLO, WREN
    movlw 0xA5
    movwf PMDATL
    movlw 0x3F
    movwf PMDATH
    call unlock
    incf PMADRL,f
    movlw 0x5A
    movwf PMDATL
    bcf PMCON1,5
    call unlock
    bcf PMCON1,2
    movlw 0xE1
    movwf PMADRL
    bcf PMCON1,6
    bsf PMCON1,0
    nop
    nop
    movf PMDATL,w
    movwf 0x70
    movf PMDATH,w
    movwf 0x71
  h: goto h
  unlock: movlw 0x55
    movwf PMCON2
    movlw 0xAA
    movwf PMCON2
    bsf PMCON1,1
    nop
    nop
    return
    org 0xFE0
    dw 0x1234`);
  ok(m.prog[0xFE0] === 0x1234, '처음 값');
  m.run(0.05);
  ok(m.prog[0xFE0] === 0x3FA5 && m.prog[0xFE1] === 0x3F5A && m.prog[0xFE2] === 0x3FFF, '기록 값 ' + m.prog[0xFE0].toString(16) + ' ' + m.prog[0xFE1].toString(16));
  ok(m.data[0x70] === 0x5A && m.data[0x71] === 0x3F, '다시 읽기');
  ok(m.flashLog.length === 2, '기록 로그 ' + m.flashLog.length); ok(m.warn.size === 0, '경고 없음: ' + [...m.warn.values()].map(w => w.m));
  m.reset('mclr'); ok(m.prog[0xFE0] === 0x3FA5, '리셋 뒤 유지'); m.reload(); ok(m.prog[0xFE0] === 0x1234, 'reload로 원래대로');
});

test('간접 주소 (선형 RAM, 프로그램 메모리, MOVIW/MOVWI)', () => {
  const { m, labels } = mk(`
    movlw 0x20
    movwf FSR0H
    movlw 85                ; 선형 0x2055 → 뱅크1 0xA5
    movwf FSR0L
    movlw 0x77
    movwi FSR0++
    movlw 0x78
    movwi 0[FSR0]
    moviw --FSR0
    movwf 0x70
    movlw 0x80              ; 프로그램 메모리 tbl
    movwf FSR1H
    movlw tbl
    movwf FSR1L
    moviw 1[FSR1]
    movwf 0x71
    movlw 2
    call tblrd
    movwf 0x72
  h: goto h
  tblrd: brw
    retlw 11
    retlw 22
    retlw 33
  tbl: dw 0x3412
    dw 0x34AB`);
  m.run(0.01);
  ok(m.data[0xA5] === 0x77 && m.data[0xA6] === 0x78, '선형 쓰기'); ok(m.data[0x70] === 0x77, 'MOVIW --');
  ok(m.data[0x71] === 0xAB, '프로그램 메모리 읽기 ' + m.data[0x71]); ok(m.data[0x72] === 33, 'BRW 표');
});

test('스택 넘침 리셋 (STVREN) / ADC / EUSART 송신', () => {
  const a = mk(`
  f: call f`);
  a.m.run(0.01); ok(a.m.resets > 1 && a.m.warn.has('stko'), '스택 넘침 감지');
  const { m } = mk(`
    banksel ADCON1
    movlw 0xA0
    movwf ADCON1            ; 오른쪽 정렬, Fosc/32
    movlw 0x11              ; AN4 (RC0), 켬
    movwf ADCON0
    bsf ADCON0,1
  w: btfsc ADCON0,1
    goto w
    movf ADRESH,w
    movwf 0x70
    movf ADRESL,w
    movwf 0x71
    banksel TX1STA
    bsf RC1STA,7
    bsf TX1STA,5
    movlw 0x4F
    movwf TX1REG
    movlw 0x4B
    movwf TX1REG
  h: goto h`);
  m.setPinVoltage('RC0', 2.5); m.run(0.05);
  near((m.data[0x70] << 8) | m.data[0x71], 512, 1, 'ADC 2.5 V');
  ok(m.serial.map(s => String.fromCharCode(s.b)).join('') === 'OK', 'UART 출력');
});

test('SLEEP: 워치독 깨움, IOC 깨움, 표시가 이미 서 있으면 잠들지 않음', () => {
  const { m } = mk(`
    banksel ANSELC
    clrf ANSELC
    banksel IOCCP
    movlw 0x10
    movwf IOCCP
    movwf IOCCN
    bsf INTCON,3              ; IOCIE (GIE는 0: 깨어나기만 하고 ISR로 가지 않음)
  loop: sleep
    nop
    incf 0x70,f               ; 깨어난 횟수
    banksel IOCCF
    movf IOCCF,w
    iorwf 0x71,f              ; 어떤 핀이 깨웠는지
    clrf IOCCF
    clrwdt
    goto loop`, { 0x8007: 0x3FFC, 0x8008: 0x3FFF });   // WDTE = ON (약 2초)
  m.setPin('RC4', 0); m.run(5);
  ok(m.data[0x70] === 2 && m.resets === 1, '워치독은 2초마다 깨우기만 함: ' + m.data[0x70] + ' / 리셋 ' + m.resets);
  near(m.sleepT, 5, 0.01, 'SLEEP 시간(s)'); ok(m.sleeping, '다시 잠듦');
  m.setPin('RC4', 1); m.run(5.001);
  ok(m.data[0x70] === 3 && m.data[0x71] === 0x10, 'RC4 상승으로 깨어남');
  m.run(5.5); m.setPin('RC4', 0); m.run(5.5001); ok(m.data[0x70] === 4, '하강으로도 깨어남');
});

test('HEX 읽기 오류 처리', () => {
  let e = null; try { PIC.parseHex(':020000040000FA\n:0400000001020304F1\n:00000001FF'); } catch (x) { e = x; } ok(e && /체크섬/.test(e.message), '체크섬 오류 감지');
  e = null; try { PIC.parseHex('hello'); } catch (x) { e = x; } ok(e, 'HEX 아님 감지');
});

for (const f of process.argv.slice(2)) {   // 추가: 실제 HEX 파일을 주면 2초 돌려 봄
  const m = PIC.create({ hex: fs.readFileSync(f, 'utf8') }); m.run(2); console.log(f, m.config(), 'PC=0x' + m.pc.toString(16), [...m.warn.values()].map(w => w.m));
}
console.log(fails ? `\n${fails}개 실패` : '\n모두 통과'); process.exit(fails ? 1 : 0);
