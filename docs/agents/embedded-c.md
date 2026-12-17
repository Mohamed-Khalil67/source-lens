<!-- ai-skills: managed file. Re-running the installer updates it; put project-specific rules in your own docs. -->
# Embedded C conventions

Read this when writing or reviewing firmware.
- Use fixed-width types (`uint8_t`, `uint32_t`) for registers, buffers and protocols; `size_t` for sizes.
- `volatile` for anything changed by hardware or an ISR (registers, flags shared with ISRs). It gives no atomicity: guard multi-byte shared data.
- ISRs: short, no blocking, no `printf`, no `malloc`, no HAL delay. Set a flag or push to a queue and handle it in the main loop or a task.
- No dynamic allocation after init (`malloc`, `new`, `std::vector` growth). Use static buffers and fixed pools sized at build time.
- Every loop that waits on hardware has a timeout. Check every HAL return value.
- Put generated-code edits only inside CubeMX `USER CODE BEGIN/END` regions.
- Magic numbers become named constants; register bit masks come from the device header.
- Enable warnings (`-Wall -Wextra`) and fix them; keep stack and heap sizes in the linker script reviewed.
