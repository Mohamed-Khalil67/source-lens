---
name: embedded-c-safety
description: Reviews and writes safe embedded C for microcontrollers. Use when the user says volatile, interrupt, ISR, race condition, shared variable, critical section, malloc on MCU, stack overflow, watchdog, hard fault, DMA buffer, or asks to make firmware robust or review embedded code.
---

# Embedded C safety

## Shared data and `volatile`
- Mark hardware registers and variables written by an ISR and read elsewhere as `volatile`. It stops the compiler caching the value; it does not make access atomic.
- Data wider than the CPU word (a `uint64_t`, a struct, a buffer index pair) needs protection: briefly disable the interrupt, use a critical section, or use a single-writer ring buffer.
- Read-modify-write (`flags |= x`) in both ISR and main is a race. Use one writer per variable, or atomics, or a critical section.
- DMA buffers: `volatile` or cache maintenance on cached cores (Cortex-M7), aligned, and not on the stack.

## Interrupt handlers
- Keep them short: clear the flag, copy data, set a flag or push to a queue. No `printf`, `malloc`, blocking HAL calls or long loops.
- Only call functions marked ISR-safe by your RTOS (`...FromISR`).
- Priorities: lower number is higher priority on Cortex-M; with an RTOS keep ISRs that call the RTOS at or below the configured max syscall priority.

## Memory
- No `malloc`/`free`/`new` after initialisation; use static buffers and fixed pools. If the project needs a heap, say where it is sized and checked.
- Know the stack size (linker script) and the worst call depth; avoid recursion and big local arrays. Enable stack-overflow checks in the RTOS.
- Check array bounds before indexing with input from UART, SPI or CAN.

## Failure handling
- Check every return code; every wait on hardware has a timeout.
- Use the watchdog (IWDG) and feed it from one place that proves the main loop is healthy.
- Implement `HardFault_Handler` to save registers (PC, LR) so a crash can be diagnosed; do not leave the default infinite loop without a way to see it.

## Review output
When reviewing, list Blocking / Should fix / Nice to have with file and line, and state what could not be checked without the board.
