/* Spike shim: musl's libm.h wants <endian.h>; the Mac has none. arm64/x86_64/wasm32 are little. */
#pragma once
#define __LITTLE_ENDIAN 1234
#define __BIG_ENDIAN 4321
#define __BYTE_ORDER __LITTLE_ENDIAN
