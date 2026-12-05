// 공개 예제 HEX 만들기:  node tools/make-demo-hex.mjs  → web/index.html의 HXDEMO에 붙여 넣는 문자열을 출력
// 동작: RC1은 타이머0 인터럽트로 약 0.26초마다 깜빡이고, 버튼(RB4, 내부 풀업, 누르면 LOW)을 20 ms 이상 누르면 RC0이 뒤집혀요.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { assemble, toHex } from './pic-asm.mjs';
const root = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(root, '../web/index.html'), 'utf8');
const PIC = new Function(/\/\*PICEMU-BEGIN[\s\S]*?\/\*PICEMU-END\*\//.exec(html)[0] + ';return PIC16F1')();
export const DEMO_SRC = `
    goto main
    nop
    nop
    nop
isr: bcf INTCON,2            ; 타이머0 넘침 (65.5 ms마다)
    incf 0x70,f
    btfss 0x70,2             ; 4번 모이면
    retfie
    clrf 0x70
    banksel LATC
    movlw 2
    xorwf LATC,f             ; RC1 뒤집기
    retfie
main: banksel OSCCON
    movlw 0x6A
    movwf OSCCON             ; 내부 4 MHz
    movlw 0x57               ; 풀업 사용, 타이머0 내부 클럭, 프리스케일 1:256
    movwf OPTION_REG
    banksel ANSELB
    clrf ANSELB
    clrf ANSELC
    banksel LATC
    clrf LATC
    banksel WPUB
    movlw 0x10
    movwf WPUB               ; RB4 풀업
    banksel TRISC
    movlw 0xFC
    movwf TRISC              ; RC0, RC1 출력
    clrf 0x70
    movlw 0xA0
    movwf INTCON             ; GIE, TMR0IE
loop: banksel PORTB
    btfsc PORTB,4
    goto loop                ; 안 눌림
    call d20ms
    banksel PORTB
    btfsc PORTB,4
    goto loop                ; 바운스였음
    banksel LATC
    movlw 1
    xorwf LATC,f             ; RC0 뒤집기
rel: banksel PORTB
    btfss PORTB,4
    goto rel                 ; 뗄 때까지 기다림
    call d20ms
    goto loop
d20ms: movlw 26
    movwf 0x72
d1: clrf 0x71
d2: decfsz 0x71,f
    goto d2
    decfsz 0x72,f
    goto d1
    return`;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { words } = assemble(DEMO_SRC, PIC.create().A);
  // CONFIG1: INTOSC, WDT 끔, MCLR 켬 / CONFIG2: 기본
  process.stdout.write(toHex(words, { 0x8007: 0x3FE4, 0x8008: 0x3FFF }));
}
