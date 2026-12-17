---
name: stm32-build-flash-debug
description: Builds, flashes and debugs STM32 firmware from the command line. Use when the user says build the firmware, flash, program the board, ST-Link, OpenOCD, STM32CubeProgrammer, gdb, debug, breakpoint, SWO, UART log, arm-none-eabi, CMake or Makefile for STM32, or the board does not run.
---

# STM32 build, flash, debug

## Find the real commands
Read `CMakeLists.txt`/`CMakePresets.json`, `Makefile` or the CubeIDE config, and the README. Use the project's commands; do not invent a new build system. Check `arm-none-eabi-gcc --version` and tool versions first (see preflight).

## Build
- CMake: `cmake --preset <name>` then `cmake --build --preset <name>`; Make: `make -j`.
- Read warnings; the build must be clean. Report the size line (`arm-none-eabi-size`): flash and RAM use against the MCU limits.

## Flash (only the device the user named)
- ST-Link with OpenOCD: `openocd -f interface/stlink.cfg -f target/<family>.cfg -c "program build/<app>.elf verify reset exit"`.
- STM32CubeProgrammer CLI: `STM32_Programmer_CLI -c port=SWD -w build/<app>.elf -v -rst`.
- Ask before mass erase, option-byte or read-out-protection changes: they can brick or lock the chip.

## Debug
- `openocd` in one terminal, then `arm-none-eabi-gdb build/<app>.elf` with `target extended-remote :3333`, `monitor reset halt`, `load`, `break main`, `continue`.
- After a crash: `info registers`, `bt`, and the saved fault registers (CFSR, HFSR, BFAR).
- Logs: UART (`printf` retarget, baud from the `.ioc`) or SWO/ITM. Do not log inside ISRs.

## Report
Say which steps you ran and their output. If no board is connected, say the firmware was built but not flashed or tested.
