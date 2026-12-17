---
name: stm32-hal-registers
description: Writes STM32 peripheral code with HAL, LL or direct registers and keeps CubeMX-generated code safe. Use when the user says STM32, HAL, LL, CubeMX, CubeIDE, .ioc, GPIO, UART, SPI, I2C, timer, PWM, ADC, DMA, clock config, or register access.
---

# STM32 HAL, LL and registers

## Pick the layer the project already uses
Read the `.ioc`, `Core/Inc/main.h` and the includes (`stm32xxxx_hal.h`, `stm32xxxx_ll_*.h`). Do not mix layers for one peripheral without a reason. HAL for setup and slow paths, LL or registers for tight timing, small code size or ISR work.

## CubeMX generated code
- Edit only between `/* USER CODE BEGIN x */` and `/* USER CODE END x */`; everything else is overwritten on regeneration.
- Change pins, clocks and peripheral modes in the `.ioc`, then regenerate; do not hand-edit `MX_*_Init` or `SystemClock_Config`.
- Do not claim the clock tree or a pin mapping is right without reading the `.ioc` and the datasheet table.

## Writing peripheral code
- Check every `HAL_StatusTypeDef`; use timeouts, never `HAL_MAX_DELAY` in code that must stay responsive.
- Enable the peripheral clock before touching its registers (`__HAL_RCC_xxx_CLK_ENABLE()`).
- Prefer interrupt or DMA transfers over polling for anything long; start them with `HAL_xxx_IT` / `_DMA` and finish in the callback, which only sets a flag or queues data.
- Direct registers: use the device header names (`USART1->CR1 |= USART_CR1_UE`), read-modify-write only when no ISR touches the same register, and quote the reference-manual section in a comment.
- Timers and PWM: compute PSC and ARR from the real timer clock (APB timer clocks can be doubled); write the formula in a comment.

## Before saying it works
Say what you compiled and what you could not test without hardware. See `stm32-build-flash-debug` for the build and flash steps and `embedded-c-safety` for ISR and volatile rules.
