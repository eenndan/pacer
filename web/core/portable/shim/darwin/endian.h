/* musl's libm.h wants <endian.h>; macOS has none. arm64, x86_64 and wasm32 are
 * all little-endian. */
#pragma once
#define __LITTLE_ENDIAN 1234
#define __BIG_ENDIAN 4321
#define __BYTE_ORDER __LITTLE_ENDIAN
